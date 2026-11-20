const router = require("express").Router();
const { randomUUID } = require("crypto");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles } = require("../middlewares/access");
const upload = require("../middlewares/uploadDocument");
const store = require("../documentStore");
const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
router.use(verify, identity);
// Batas CV per akun dan unggahan per jam, supaya satu akun tidak bisa memenuhi
// disk server atau menyibukkan pemeriksa PDF. Dicek sebelum file diterima.
const MAX_DOCUMENTS = 10,
  UPLOADS_PER_HOUR = 20;
const uploads = new Map();
async function uploadAllowed(req, res, next) {
  try {
    const now = Date.now();
    for (const [k, v] of uploads) if (v.until <= now) uploads.delete(k);
    const entry = uploads.get(req.userId) || { count: 0, until: now + 3600000 };
    if (entry.count >= UPLOADS_PER_HOUR) {
      res.set("Retry-After", String(Math.ceil((entry.until - now) / 1000)));
      return fail(
        res,
        429,
        "Terlalu banyak unggahan CV dalam satu jam. Coba lagi nanti.",
      );
    }
    const { rows } = await pool.query(
      "SELECT COUNT(*)::int AS n FROM documents WHERE user_id=$1",
      [req.userId],
    );
    if (rows[0].n >= MAX_DOCUMENTS)
      return fail(
        res,
        409,
        "Anda sudah menyimpan " +
          MAX_DOCUMENTS +
          " CV. Hapus CV lama yang tidak dipakai sebelum mengunggah yang baru.",
      );
    entry.count++;
    uploads.set(req.userId, entry);
    next();
  } catch (e) {
    next(e);
  }
}
router.post(
  "/",
  roles("user"),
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
