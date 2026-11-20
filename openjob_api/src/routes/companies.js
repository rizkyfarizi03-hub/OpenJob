const router = require("express").Router();
const Joi = require("joi");
const { randomUUID } = require("crypto");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles, verified } = require("../middlewares/access");
const cachedResponse = require("../cachedResponse");
const scope = require("../cacheScope");
const multer = require("multer");
const verification = require("../verificationRequests");
const perusahaan = require("../ai/periksaPerusahaan");
const LOGO_BYTES = 512 * 1024;
const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LOGO_BYTES, files: 1 },
}).single("logo");
// Jenis gambar ditentukan dari isi berkas, bukan dari nama atau tipe kiriman browser.
function imageType(bytes) {
  if (bytes.length < 12) return null;
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return "image/jpeg";
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  )
    return "image/webp";
  return null;
}
const employer = [verify, identity, roles("employer", "admin")];
const schema = Joi.object({
  name: Joi.string().trim().max(255).required(),
  location: Joi.string().trim().max(255).required(),
  description: Joi.string().max(10000).allow(""),
  website: Joi.string()
    .trim()
    .max(255)
    .uri({ scheme: ["http", "https"] })
    .allow("", null),
  email: Joi.string()
    .trim()
    .lowercase()
    .max(255)
    .email({ tlds: { allow: false } })
    .allow("", null),
});
const PUBLIC =
  "id,name,location,description,logo_updated_at,website,email,email_verified_at,risk_level,risk_reasons,risk_source";
const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
router.get("/mine", ...employer, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM companies WHERE owner_id=$1 ORDER BY created_at DESC",
      [req.userId],
    );
    res.json({ status: "success", data: { companies: rows } });
  } catch (e) {
    next(e);
  }
});
router.get("/", async (req, res, next) => {
  try {
    const { error, value: q } = Joi.object({
      name: Joi.string().allow("").max(255),
      location: Joi.string().allow("").max(255),
      page: Joi.number().integer().min(1).max(100000).default(1),
      limit: Joi.number()
        .integer()
        .min(1)
        .max(200)
        .default(
          req.query.name || req.query.location || req.query.page ? 12 : 200,
        ),
    }).validate(req.query);
    if (error) return fail(res, 400, "Filter perusahaan tidak valid");
    const where = [],
      values = [];
    const add = (sql, v) => {
      values.push(v);
      where.push(sql.replace("?", `$${values.length}`));
    };
    if (q.name) add("name ILIKE ?", `%${q.name}%`);
    if (q.location) add("location ILIKE ?", `%${q.location}%`);
    const clause = where.length ? " WHERE " + where.join(" AND ") : "";
    const count = await pool.query(
      `SELECT COUNT(*)::int AS total FROM companies${clause}`,
      values,
    );
    const { rows } = await pool.query(
      `SELECT ${PUBLIC} FROM companies${clause} ORDER BY name LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, q.limit, (q.page - 1) * q.limit],
    );
    res.json({
      status: "success",
      data: {
        companies: rows,
        pagination: {
          page: q.page,
          limit: q.limit,
          total: count.rows[0].total,
          pages: Math.ceil(count.rows[0].total / q.limit) || 1,
        },
      },
    });
  } catch (e) {
    next(e);
  }
});
router.get("/:id", async (req, res, next) => {
  try {
    const key =
      req.params.id.length <= 50
        ? await scope.key(scope.company(req.params.id), "detail")
        : null;
    await cachedResponse(
      res,
      key,
      async () => {
        const { rows } = await pool.query(
          "SELECT " + PUBLIC + " FROM companies WHERE id=$1",
          [req.params.id],
        );
        return rows.length ? { status: "success", data: rows[0] } : null;
      },
      "Perusahaan tidak ditemukan",
    );
  } catch (e) {
    next(e);
  }
});
router.post("/", ...employer, async (req, res, next) => {
  try {
    const { error, value } = schema.validate(req.body);
    if (error) return fail(res, 400, error.details[0].message);
    const id = randomUUID();
    await pool.query(
      "INSERT INTO companies(id,name,location,description,website,email,owner_id) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        id,
        value.name,
        value.location,
        value.description || "",
        value.website || null,
        value.email || null,
        req.userId,
      ],
    );
    perusahaan.schedule(id);
    res.status(201).json({ status: "success", data: { id } });
  } catch (e) {
    // Satu akun perekrut hanya mengelola satu perusahaan.
    if (e.code === "23505")
      return fail(
        res,
        409,
        "Akun ini sudah memiliki profil perusahaan. Ubah profil yang ada.",
      );
    next(e);
  }
});
router.put("/:id", ...employer, async (req, res, next) => {
  try {
    const { error, value } = schema
      .fork(["name", "location"], (f) => f.optional())
      .min(1)
      .validate(req.body);
    if (error) return fail(res, 400, error.details[0].message);
    // Website dan email boleh dikosongkan, jadi dibedakan antara "tidak dikirim" dan "kosong".
    const has = (key) => Object.prototype.hasOwnProperty.call(value, key);
    const result = await pool.query(
      `UPDATE companies SET name=COALESCE($1,name),location=COALESCE($2,location),
         description=COALESCE($3,description),
         website=CASE WHEN $6 THEN $7 ELSE website END,
         email_verified_at=CASE WHEN $8 AND email IS DISTINCT FROM $9 THEN NULL ELSE email_verified_at END,
         email=CASE WHEN $8 THEN $9 ELSE email END
       WHERE id=$4 AND owner_id=$5 RETURNING id`,
      [
        value.name ?? null,
        value.location ?? null,
        value.description ?? null,
        req.params.id,
        req.userId,
        has("website"),
        value.website || null,
        has("email"),
        value.email || null,
      ],
    );
    if (!result.rowCount)
      return fail(res, 404, "Perusahaan tidak ditemukan atau bukan milik Anda");
    await scope.companyChanged(req.params.id, req.userId);
    perusahaan.schedule(req.params.id);
    res.json({ status: "success", message: "Perusahaan diperbarui" });
  } catch (e) {
    next(e);
  }
});
// Kirim tautan verifikasi ke email resmi perusahaan.
const COMPANY_MAIL_PER_DAY = 5;
router.post(
  "/:id/email-verification",
  ...employer,
  verified,
  async (req, res, next) => {
    let db;
    try {
      db = await pool.connect();
      await db.query("BEGIN");
      const abort = async (code, message) => {
        await db.query("ROLLBACK");
        return fail(res, code, message);
      };
      const { rows } = await db.query(
        "SELECT id,email,email_verified_at FROM companies WHERE id=$1 AND owner_id=$2 FOR UPDATE",
        [req.params.id, req.userId],
      );
      const company = rows[0];
      if (!company)
        return await abort(
          404,
          "Perusahaan tidak ditemukan atau bukan milik Anda",
        );
      if (!company.email)
        return await abort(400, "Isi email resmi perusahaan terlebih dahulu.");
      if (company.email_verified_at) {
        await db.query("COMMIT");
        return res.json({
          status: "success",
          message: "Email resmi perusahaan sudah terverifikasi.",
        });
      }
      if (verification.isFreeMail(company.email))
        return await abort(
          400,
          "Email gratisan (Gmail, Yahoo, dan sejenisnya) tidak bisa diverifikasi sebagai email resmi. Gunakan email dengan domain perusahaan.",
        );
      if (
        !verification.configured() ||
        (process.env.OPENJOB_DEMO === "1" &&
          process.env.OPENJOB_DEMO_MAIL !== "1")
      )
        return await abort(
          503,
          "Pengiriman email verifikasi belum tersedia. Silakan coba lagi nanti.",
        );
      const recent = await db.query(
        "SELECT id FROM email_verification_requests WHERE company_id=$1 AND email=$2 AND created_at>NOW()-INTERVAL '1 minute' LIMIT 1",
        [company.id, company.email],
      );
      if (!recent.rowCount) {
        // Batas harian per akun, supaya situs tidak bisa dipakai mengirim email massal.
        const today = await db.query(
          "SELECT COUNT(*)::int AS n FROM email_verification_requests WHERE user_id=$1 AND company_id IS NOT NULL AND created_at>NOW()-INTERVAL '24 hours'",
          [req.userId],
        );
        if (today.rows[0].n >= COMPANY_MAIL_PER_DAY)
          return await abort(
            429,
            "Batas pengiriman email verifikasi hari ini sudah tercapai. Coba lagi besok.",
          );
        await verification.enqueueCompany(db, company, req.userId);
      }
      await db.query("COMMIT");
      res.status(202).json({
        status: "success",
        message:
          "Tautan verifikasi dikirim ke " +
          company.email +
          ". Buka email itu dan klik tautannya. Tautan berlaku 24 jam.",
      });
    } catch (e) {
      if (db) await db.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      db?.release();
    }
  },
);
router.delete("/:id", ...employer, async (req, res, next) => {
  try {
    const jobs = await pool.query(
      "SELECT id FROM jobs WHERE company_id=$1 LIMIT 1",
      [req.params.id],
    );
    if (jobs.rowCount)
      return fail(res, 409, "Perusahaan masih memiliki lowongan");
    const result = await pool.query(
      "DELETE FROM companies WHERE id=$1 AND owner_id=$2 RETURNING id",
      [req.params.id, req.userId],
    );
    if (!result.rowCount)
      return fail(res, 404, "Perusahaan tidak ditemukan atau bukan milik Anda");
    await scope.invalidate(scope.company(req.params.id));
    res.json({ status: "success", message: "Perusahaan dihapus" });
  } catch (e) {
    if (["23503", "23001"].includes(e.code))
      return fail(res, 409, "Data masih digunakan dan tidak dapat dihapus");
    next(e);
  }
});
router.get("/:id/logo", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT mime_type,data FROM company_logos WHERE company_id=$1",
      [req.params.id],
    );
    if (!rows.length) return fail(res, 404, "Logo tidak ditemukan");
    res.set({
      "Content-Type": rows[0].mime_type,
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'",
      // Alamat logo memuat versi, jadi salinan berversi aman disimpan lama.
      "Cache-Control": req.query.v
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    res.send(Buffer.from(rows[0].data));
  } catch (e) {
    next(e);
  }
});
router.put(
  "/:id/logo",
  ...employer,
  (req, res, next) =>
    logoUpload(req, res, (error) => {
      if (error)
        return fail(
          res,
          400,
          error.code === "LIMIT_FILE_SIZE"
            ? "Ukuran logo maksimal 512 KB"
            : "Unggah satu berkas gambar",
        );
      next();
    }),
  async (req, res, next) => {
    let db;
    try {
      if (!req.file) return fail(res, 400, "Pilih berkas gambar");
      const type = imageType(req.file.buffer);
      if (!type)
        return fail(res, 400, "Logo harus berupa gambar PNG, JPG, atau WebP");
      db = await pool.connect();
      await db.query("BEGIN");
      const owned = await db.query(
        "UPDATE companies SET logo_updated_at=NOW() WHERE id=$1 AND owner_id=$2 RETURNING logo_updated_at",
        [req.params.id, req.userId],
      );
      if (!owned.rowCount) {
        await db.query("ROLLBACK");
        return fail(
          res,
          404,
          "Perusahaan tidak ditemukan atau bukan milik Anda",
        );
      }
      await db.query(
        "INSERT INTO company_logos(company_id,mime_type,data) VALUES($1,$2,$3) ON CONFLICT (company_id) DO UPDATE SET mime_type=EXCLUDED.mime_type,data=EXCLUDED.data",
        [req.params.id, type, req.file.buffer],
      );
      await db.query("COMMIT");
      db.release();
      db = undefined;
      await scope.companyChanged(req.params.id, req.userId);
      res.json({
        status: "success",
        data: { logo_updated_at: owned.rows[0].logo_updated_at },
        message: "Logo disimpan",
      });
    } catch (e) {
      if (db) await db.query("ROLLBACK").catch(() => {});
      next(e);
    } finally {
      db?.release();
    }
  },
);
router.delete("/:id/logo", ...employer, async (req, res, next) => {
  try {
    const owned = await pool.query(
      "UPDATE companies SET logo_updated_at=NULL WHERE id=$1 AND owner_id=$2 RETURNING id",
      [req.params.id, req.userId],
    );
    if (!owned.rowCount)
      return fail(res, 404, "Perusahaan tidak ditemukan atau bukan milik Anda");
    await pool.query("DELETE FROM company_logos WHERE company_id=$1", [
      req.params.id,
    ]);
    await scope.companyChanged(req.params.id, req.userId);
    res.json({ status: "success", message: "Logo dihapus" });
  } catch (e) {
    next(e);
  }
});
module.exports = router;
