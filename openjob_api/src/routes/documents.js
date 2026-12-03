const router = require("express").Router();
const { randomUUID } = require("crypto");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles, verified } = require("../middlewares/access");
const { createLimiter } = require("../rateLimiter");
const upload = require("../middlewares/uploadDocument");
const store = require("../documentStore");
const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
router.use(verify, identity);
// Batas CV per akun, unggahan per jam, dan total penyimpanan CV seluruh situs,
// supaya akun mana pun tidak bisa memenuhi disk server atau menyibukkan pemeriksa PDF.
// Batas dicek sebelum file diterima (supaya cepat menolak) dan dicek ulang di dalam
// transaksi penyimpanan (supaya unggahan serentak tidak bisa lolos bersamaan).
const MAX_DOCUMENTS = 10,
  UPLOADS_PER_HOUR = 20,
  HOUR = 3600000;
const totalLimit = () =>
  Number(process.env.OPENJOB_DOCUMENT_TOTAL_LIMIT_BYTES) || 5 * 1024 ** 3;
const uploads = createLimiter();
const tooMany = (res) =>
  fail(
    res,
    409,
    "Anda sudah menyimpan " +
      MAX_DOCUMENTS +
      " CV. Hapus CV lama yang tidak dipakai sebelum mengunggah yang baru.",
  );
const storageFull = (res) =>
  fail(
    res,
    507,
    "Penyimpanan CV situs sedang penuh. Coba lagi nanti atau hubungi pengelola.",
  );
async function uploadAllowed(req, res, next) {
  try {
    const key = "user:" + req.userId;
    if (uploads.count(key) >= UPLOADS_PER_HOUR) {
      res.set("Retry-After", String(uploads.retryAfter(key)));
      return fail(
        res,
        429,
        "Terlalu banyak unggahan CV dalam satu jam. Coba lagi nanti.",
      );
    }
    // Dipesan sebelum menunggu database, supaya unggahan serentak ikut terhitung.
    const slot = uploads.reserve(key, HOUR);
    const { rows } = await pool.query(
      `SELECT (SELECT COUNT(*) FROM documents WHERE user_id=$1)::int AS mine,
              (SELECT COALESCE(SUM(size),0) FROM documents)::bigint AS total`,
      [req.userId],
    );
    // Ditolak sebelum file dibaca: tidak memakai jatah unggahan per jam.
    if (rows[0].mine >= MAX_DOCUMENTS) return (slot.release(), tooMany(res));
    if (Number(rows[0].total) >= totalLimit())
      return (slot.release(), storageFull(res));
    next();
  } catch (e) {
    next(e);
  }
}
router.post(
  "/",
  roles("user"),
  verified,
  uploadAllowed,
  upload,
  async (req, res, next) => {
    const file = req.file,
      id = randomUUID();
    store.prepare(file);
    let db;
    try {
      const valid = await require("../validatePdf")(await store.read(file));
      if (!valid) {
        await store.discard(file);
        return fail(
          res,
          400,
          "PDF tidak valid, rusak, kosong, atau terkunci. Unggah PDF tanpa password.",
        );
      }
      db = await pool.connect();
      await db.query("BEGIN");
      // Satu penyimpanan CV dalam satu waktu: hitungan di bawah selalu melihat
      // CV yang disimpan unggahan lain, jadi batasnya tidak bisa dilewati serentak.
      await db.query(
        "SELECT pg_advisory_xact_lock(hashtext('openjob.documents'))",
      );
      const { rows: used } = await db.query(
        `SELECT (SELECT COUNT(*) FROM documents WHERE user_id=$1)::int AS mine,
                (SELECT COALESCE(SUM(size),0) FROM documents)::bigint AS total`,
        [req.userId],
      );
      const over =
        used[0].mine >= MAX_DOCUMENTS
          ? tooMany
          : Number(used[0].total) + file.size > totalLimit()
            ? storageFull
            : null;
      if (over) {
        await db.query("ROLLBACK");
        await store.discard(file);
        return over(res);
      }
      await db.query(
        "INSERT INTO documents(id,user_id,filename,original_name,mime_type,size) VALUES($1,$2,$3,$4,$5,$6)",
        [
          id,
          req.userId,
          file.filename,
          file.originalname,
          file.mimetype,
          file.size,
        ],
      );
      await store.save(db, file);
      await db.query("COMMIT");
      res.status(201).json({
        status: "success",
        data: {
          documentId: id,
          filename: file.filename,
          originalName: file.originalname,
          size: file.size,
        },
      });
    } catch (e) {
      if (db) await db.query("ROLLBACK").catch(() => {});
      await store.discard(file).catch(() => {});
      if (e.code === "PDF_VALIDATION_TIMEOUT") {
        res.set("Retry-After", "5");
        return fail(
          res,
          503,
          "Pemeriksaan PDF belum selesai. Server mungkin sedang sibuk atau dokumen terlalu rumit. Coba unggah kembali.",
        );
      }
      next(e);
    } finally {
      db?.release();
    }
  },
);
router.get("/", roles("user"), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.id,d.original_name AS "originalName",d.size,d.created_at AS "createdAt",
 EXISTS(SELECT 1 FROM applications a WHERE a.document_id=d.id) AS "inUse"
 FROM documents d WHERE d.user_id=$1 ORDER BY d.created_at DESC`,
      [req.userId],
    );
    res.json({ status: "success", data: { documents: rows } });
  } catch (e) {
    next(e);
  }
});
router.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT d.filename, d.original_name FROM documents d WHERE d.id=$1 AND
 (d.user_id=$2 OR EXISTS(SELECT 1 FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.document_id=d.id AND j.owner_id=$2 AND a.status<>'withdrawn'))`,
      [req.params.id, req.userId],
    );
    if (!rows.length)
      return fail(res, 404, "Dokumen tidak ditemukan atau akses ditolak");
    const rawName = rows[0].original_name || "cv.pdf";
    const safeName = rawName.replace(/["\r\n\\/]/g, "").trim() || "cv.pdf";
    // res.attachment menulis filename* (UTF-8) sehingga nama non-ASCII tidak membuat header rusak.
    res.attachment(safeName);
    res.set({
      "Content-Type": "application/pdf",
      "Access-Control-Expose-Headers": "Content-Disposition",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    await store.send(res, rows[0].filename, () =>
      fail(res, 404, "Berkas dokumen tidak ditemukan"),
    );
  } catch (e) {
    next(e);
  }
});
router.delete("/:id", roles("user"), async (req, res, next) => {
  try {
    // FK RESTRICT keeps submitted CVs stable and protects concurrent application creation.
    const { rows } = await pool.query(
      "DELETE FROM documents WHERE id=$1 AND user_id=$2 RETURNING filename",
      [req.params.id, req.userId],
    );
    if (!rows.length)
      return fail(res, 404, "Dokumen tidak ditemukan atau bukan milik Anda");
    await require("../documentCleanup")
      .cleanup()
      .catch((e) =>
        console.error("Pembersihan dokumen akan diulang:", e.code || e.name),
      );
    res.json({ status: "success", message: "Dokumen dihapus" });
  } catch (e) {
    if (["23503", "23001"].includes(e.code))
      return fail(
        res,
        409,
        "CV sudah digunakan dalam lamaran dan harus disimpan sebagai riwayat",
      );
    next(e);
  }
});
module.exports = router;
