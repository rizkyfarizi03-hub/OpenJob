const router = require("express").Router();
const Joi = require("joi");
const { randomUUID } = require("crypto");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles, verified } = require("../middlewares/access");
const scope = require("../cacheScope");
const jobRisk = require("../ai/periksaLowongan");
const { noLinks } = require("../noLinks");
const { readProfile } = require("../applicantProfile");
const { scoreJob } = require("../recommend");
const { higher } = require("../ai/tingkat");
const employer = [verify, identity, roles("employer", "admin")];
const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
const fields = `j.id,j.owner_id,j.company_id,j.category_id,j.title,j.description,j.job_type,
 j.experience_level,j.location_type,j.location_city,j.is_salary_visible,j.status,j.created_at,
 j.risk_level,j.risk_reasons,j.risk_source,j.openings,j.moderated_at,j.moderation_note,
 CASE WHEN j.is_salary_visible THEN j.salary_min ELSE NULL END AS salary_min,
 CASE WHEN j.is_salary_visible THEN j.salary_max ELSE NULL END AS salary_max,
 c.name AS company_name,c.description AS company_description,c.logo_updated_at AS company_logo_updated_at,
 c.website AS company_website,c.email AS company_email,c.email_verified_at AS company_email_verified_at,c.risk_level AS company_risk_level,cat.name AS category_name`;
const from =
  "FROM jobs j JOIN companies c ON c.id=j.company_id JOIN categories cat ON cat.id=j.category_id";
const schema = Joi.object({
  // Opsional: lowongan otomatis memakai perusahaan milik akun perekrut.
  company_id: Joi.string(),
  category_id: Joi.string().required(),
  title: noLinks("Judul lowongan").required(),
  description: Joi.string().max(20000).required(),
  job_type: Joi.string()
    .valid("full-time", "part-time", "contract", "internship", "freelance")
    .required(),
  experience_level: Joi.string()
    .valid("entry", "junior", "mid", "senior", "lead")
    .required(),
  location_type: Joi.string().valid("remote", "hybrid", "on-site").required(),
  location_city: Joi.string().max(255).allow(""),
  salary_min: Joi.number().integer().min(0).max(2147483647).allow(null),
  salary_max: Joi.number().integer().min(0).max(2147483647).allow(null),
  is_salary_visible: Joi.boolean(),
  openings: Joi.number().integer().min(1).max(9999).allow(null),
  status: Joi.string().valid("open", "close"),
});
const update = schema
  .fork(
    [
      "category_id",
      "title",
      "description",
      "job_type",
      "experience_level",
      "location_type",
    ],
    (f) => f.optional(),
  )
  .min(1);
router.get("/mine", ...employer, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${fields},j.salary_min,j.salary_max,
 (SELECT COUNT(*)::int FROM applications a WHERE a.job_id=j.id) AS applicant_count ${from}
 WHERE j.owner_id=$1 ORDER BY j.created_at DESC`,
      [req.userId],
    );
    res.json({ status: "success", data: { jobs: rows } });
  } catch (e) {
    next(e);
  }
});
async function list(req, res, next) {
  try {
    const { error, value: q } = Joi.object({
      title: Joi.string().allow("").max(255),
      "company-name": Joi.string().allow("").max(255),
      location: Joi.string().allow("").max(255),
      category: Joi.string().allow(""),
      job_type: Joi.string().allow(""),
      location_type: Joi.string().allow(""),
      experience_level: Joi.string().allow(""),
      status: Joi.string().valid("open", "close", "all").default("open"),
      // Lowongan yang dipublikasikan dalam N hari terakhir.
      posted: Joi.string().valid("1", "7", "30").allow(""),
      min_salary: Joi.number().integer().min(0).max(2147483647),
      // Hanya lowongan berlabel "Tidak ada tanda bahaya".
      hide_flagged: Joi.string().valid("1").allow(""),
      sort: Joi.string().valid("newest", "salary").default("newest"),
      page: Joi.number().integer().min(1).max(100000).default(1),
      limit: Joi.number().integer().min(1).max(50).default(12),
    }).validate(req.query);
    if (error) return fail(res, 400, "Filter pencarian tidak valid");
    const where = [],
      values = [];
    const add = (sql, v) => {
      values.push(v);
      where.push(sql.replace("?", `$${values.length}`));
    };
    if (q.title) add("j.title ILIKE ?", `%${q.title}%`);
    if (q["company-name"]) add("c.name ILIKE ?", `%${q["company-name"]}%`);
    if (q.location) add("j.location_city ILIKE ?", `%${q.location}%`);
    if (q.status !== "all") add("j.status = ?", q.status);
    if (q.hide_flagged) where.push("j.risk_level = 'rendah'");
    // Gaji tersembunyi tidak ikut cocok, supaya nominalnya tidak bisa ditebak lewat filter.
    if (q.min_salary)
      add(
        "j.is_salary_visible AND COALESCE(j.salary_max,j.salary_min) >= ?",
        q.min_salary,
      );
    if (q.posted)
      add(
        "j.created_at >= NOW() - (?::int * INTERVAL '1 day')",
        Number(q.posted),
      );
    for (const key of ["job_type", "location_type", "experience_level"])
      if (q[key]) add(`j.${key} = ?`, q[key]);
    if (q.category) add("j.category_id = ?", q.category);
    if (req.params.companyId) add("j.company_id = ?", req.params.companyId);
    const clause = where.length ? " WHERE " + where.join(" AND ") : "";
    const count = await pool.query(
      `SELECT COUNT(*)::int AS total ${from}${clause}`,
      values,
    );
    const order =
      q.sort === "salary"
        ? "(CASE WHEN j.is_salary_visible THEN COALESCE(j.salary_max,j.salary_min) END) DESC NULLS LAST,"
        : "";
    const result = await pool.query(
      `SELECT ${fields} ${from}${clause} ORDER BY ${order}j.created_at DESC,j.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, q.limit, (q.page - 1) * q.limit],
    );
    res.json({
      status: "success",
      data: {
        jobs: result.rows,
        pagination: {
          page: q.page,
          limit: q.limit,
          total: count.rows[0].total,
          pages: Math.ceil(count.rows[0].total / q.limit),
        },
      },
    });
  } catch (e) {
    next(e);
  }
}
// Laporan lowongan dari pengguna, untuk ditinjau admin.
const REPORT_REASONS = [
  "minta_bayaran",
  "data_pribadi",
  "perusahaan_palsu",
  "pekerjaan_ilegal",
  "tidak_sesuai",
  "lainnya",
];
router.get(
  "/reports",
  verify,
  identity,
  roles("admin"),
  async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT r.id, r.reason, r.note, r.created_at, r.job_id, j.title AS job_title,
           j.status AS job_status, j.risk_level, j.moderated_at, c.id AS company_id, c.name AS company_name,
           u.name AS reporter_name,
           (SELECT COUNT(*)::int FROM job_reports x WHERE x.job_id=r.job_id AND x.dismissed_at IS NULL) AS job_report_count
         FROM job_reports r JOIN jobs j ON j.id=r.job_id JOIN companies c ON c.id=j.company_id
         JOIN users u ON u.id=r.user_id WHERE r.dismissed_at IS NULL
         ORDER BY r.created_at DESC LIMIT 200`,
      );
      res.set("Cache-Control", "no-store");
      res.json({ status: "success", data: { reports: rows } });
    } catch (e) {
      next(e);
    }
  },
);
// Admin menolak semua laporan aktif satu lowongan (misalnya laporan asal-asalan
// untuk menjatuhkan pesaing). Lowongan dan perusahaannya lalu dinilai ulang.
router.post(
  "/:id/reports/dismiss",
  verify,
  identity,
  roles("admin"),
  async (req, res, next) => {
    try {
      const { rowCount } = await pool.query(
        `UPDATE job_reports SET dismissed_at=NOW(), dismissed_by=$2
         WHERE job_id=$1 AND dismissed_at IS NULL`,
        [req.params.id, req.userId],
      );
      if (rowCount) jobRisk.schedule(req.params.id);
      res.json({
        status: "success",
        message: rowCount ? "Laporan ditolak" : "Tidak ada laporan aktif",
        data: { dismissed: rowCount },
      });
    } catch (e) {
      next(e);
    }
  },
);
// Antrean admin: lowongan tayang yang ditandai otomatis (Bahaya atau Perlu diperjelas),
// belum diturunkan, dan belum ditinjau sejak pemeriksaan terakhir. Bahaya selalu di atas.
const inQueue = `j.status='open' AND j.moderated_at IS NULL AND j.risk_level IN ('tinggi','sedang')
  AND (j.risk_reviewed_at IS NULL OR j.risk_reviewed_at < j.risk_checked_at)`;
router.get(
  "/flagged",
  verify,
  identity,
  roles("admin"),
  async (req, res, next) => {
    try {
      const { rows } = await pool.query(
        `SELECT j.id, j.title, j.risk_level, j.risk_reasons, j.risk_source, j.risk_checked_at,
           j.created_at, c.id AS company_id, c.name AS company_name,
           (SELECT COUNT(*)::int FROM job_reports r WHERE r.job_id=j.id AND r.dismissed_at IS NULL) AS report_count,
           (SELECT COUNT(*)::int FROM applications a
             WHERE a.job_id=j.id AND a.status<>'withdrawn') AS applicant_count
         FROM jobs j JOIN companies c ON c.id=j.company_id
         WHERE ${inQueue}
         ORDER BY (j.risk_level='tinggi') DESC, j.risk_checked_at DESC LIMIT 200`,
      );
      res.set("Cache-Control", "no-store");
      res.json({ status: "success", data: { jobs: rows } });
    } catch (e) {
      next(e);
    }
  },
);
// Admin menandai lowongan sudah ditinjau. Labelnya tetap; yang berubah hanya antrean.
router.put(
  "/:id/risk-review",
  verify,
  identity,
  roles("admin"),
  async (req, res, next) => {
    try {
      const found = await pool.query(
        `SELECT (${inQueue}) AS queued FROM jobs j WHERE j.id=$1`,
        [req.params.id],
      );
      if (!found.rowCount) return fail(res, 404, "Lowongan tidak ditemukan");
      if (!found.rows[0].queued)
        return fail(res, 409, "Lowongan ini tidak sedang menunggu tinjauan");
      await pool.query(
        "UPDATE jobs SET risk_reviewed_at=NOW(), risk_reviewed_by=$2 WHERE id=$1",
        [req.params.id, req.userId],
      );
      res.json({
        status: "success",
        message:
          "Ditandai sudah ditinjau. Labelnya tetap tampil untuk pelamar.",
      });
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  "/:id/reports",
  verify,
  identity,
  verified,
  async (req, res, next) => {
    try {
      const { error, value } = Joi.object({
        reason: Joi.string()
          .valid(...REPORT_REASONS)
          .required(),
        note: Joi.string().trim().max(1000).allow("").default(""),
      }).validate(req.body);
      if (error) return fail(res, 400, "Pilih alasan laporan yang tersedia");
      const job = await pool.query("SELECT owner_id FROM jobs WHERE id=$1", [
        req.params.id,
      ]);
      if (!job.rowCount) return fail(res, 404, "Lowongan tidak ditemukan");
      if (job.rows[0].owner_id === req.userId)
        return fail(res, 400, "Anda tidak bisa melaporkan lowongan sendiri");
      await pool.query(
        "INSERT INTO job_reports(id,job_id,user_id,reason,note) VALUES($1,$2,$3,$4,$5)",
        [randomUUID(), req.params.id, req.userId, value.reason, value.note],
      );
      // Laporan ikut dihitung saat lowongan diperiksa ulang.
      jobRisk.schedule(req.params.id);
      res.status(201).json({
        status: "success",
        message: "Terima kasih. Laporan Anda akan ditinjau.",
      });
    } catch (e) {
      if (e.code === "23505")
        return fail(res, 409, "Anda sudah melaporkan lowongan ini");
      next(e);
    }
  },
);
router.get("/", list);
router.get("/company/:companyId", list);
// Pratinjau label untuk perekrut saat menulis lowongan, sebelum terbit. Memakai
// aturan yang sama dengan pemeriksaan setelah terbit, tanpa Gemini supaya cepat
// dan tidak menghabiskan kuota. Lowongan tetap boleh diterbitkan apa pun hasilnya.
router.post(
  "/risk-preview",
  verify,
  identity,
  roles("employer"),
  async (req, res) => {
    const { error, value } = Joi.object({
      title: Joi.string().max(255).allow("").default(""),
      description: Joi.string().max(20000).allow("").default(""),
      experience_level: Joi.string().max(20).allow(""),
      salary_max: Joi.number().integer().min(0).max(2147483647).allow(null),
    })
      .unknown(true)
      .validate(req.body);
    if (error)
      return fail(res, 400, "Isi lowongan terlalu panjang untuk diperiksa");
    const text = jobRisk.rules(value.title + "\n" + value.description);
    const fields = jobRisk.fieldRules(value);
    res.json({
      status: "success",
      data: {
        level: higher(text.level, fields.level),
        reasons: [...text.reasons, ...fields.reasons],
        matches: text.matches,
      },
    });
  },
);

// Rekomendasi untuk pelamar. Hanya lowongan tayang yang sudah diperiksa tanpa
// tanda bahaya, dari perusahaan tanpa tanda bahaya, dan belum dilamar.
// Lowongan Perlu diperjelas tidak direkomendasikan, tapi tetap bisa dicari.
const RECOMMEND_LIMIT = 10;
const RECOMMEND_POOL = 500;
router.get(
  "/recommended",
  verify,
  identity,
  roles("user"),
  async (req, res, next) => {
    try {
      const profile = await readProfile(pool, req.userId);
      if (!profile.skills.length)
        return res.json({
          status: "success",
          data: { jobs: [], missing: ["minimal satu keahlian"] },
        });
      const { rows } = await pool.query(
        `SELECT ${fields} ${from}
         WHERE j.status='open' AND j.moderated_at IS NULL AND j.risk_level='rendah'
           AND (c.risk_level IS NULL OR c.risk_level='rendah')
           AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id=j.id AND a.user_id=$1)
         ORDER BY j.created_at DESC, j.id LIMIT $2`,
        [req.userId, RECOMMEND_POOL],
      );
      // fields sudah mengosongkan gaji yang disembunyikan, jadi skor tidak
      // pernah melihatnya.
      const jobs = rows
        .map((job) => ({ job, match: scoreJob(profile, job) }))
        .filter((x) => x.match.eligible)
        .sort((a, b) => b.match.score - a.match.score)
        .slice(0, RECOMMEND_LIMIT)
        .map(({ job, match }) => ({
          ...job,
          match: { score: match.score, reasons: match.reasons },
        }));
      res.json({ status: "success", data: { jobs, missing: [] } });
    } catch (e) {
      next(e);
    }
  },
);
router.get("/:id", async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${fields},
       (SELECT COUNT(*)::int FROM applications a
         WHERE a.job_id=j.id AND a.status<>'withdrawn') AS applicant_count
       ${from} WHERE j.id=$1`,
      [req.params.id],
    );
    if (!rows.length) return fail(res, 404, "Lowongan tidak ditemukan");
    res.json({ status: "success", data: rows[0] });
  } catch (e) {
    next(e);
  }
});
async function save(req, res, next) {
  let db;
  try {
    const editing = Boolean(req.params.id);
    const { error, value } = (editing ? update : schema).validate(req.body);
    if (error) return fail(res, 400, error.details[0].message);
    db = await pool.connect();
    await db.query("BEGIN");
    const account = await db.query(
      "SELECT email_verified_at FROM users WHERE id=$1 FOR SHARE",
      [req.userId],
    );
    const abort = async (code, message) => {
      await db.query("ROLLBACK");
      return fail(res, code, message);
    };
    let current = {};
    if (editing) {
      const { rows } = await db.query(
        "SELECT * FROM jobs WHERE id=$1 AND owner_id=$2 FOR UPDATE",
        [req.params.id, req.userId],
      );
      if (!rows.length)
        return await abort(
          404,
          "Lowongan tidak ditemukan atau bukan milik Anda",
        );
      current = rows[0];
    }
    if (!editing && !value.company_id) {
      const own = await db.query("SELECT id FROM companies WHERE owner_id=$1", [
        req.userId,
      ]);
      if (!own.rowCount)
        return await abort(
          400,
          "Lengkapi profil perusahaan sebelum memasang lowongan.",
        );
      value.company_id = own.rows[0].id;
    }
    const merged = { ...current, ...value };
    const publishing =
      (!editing && (merged.status || "open") === "open") ||
      (editing && current.status !== "open" && merged.status === "open");
    if (publishing && current.moderated_at)
      return await abort(
        403,
        "Lowongan ini diturunkan admin dan tidak bisa dibuka kembali. Hubungi admin OpenJob bila menurut Anda ini keliru.",
      );
    if (publishing && !account.rows[0]?.email_verified_at) {
      await db.query("ROLLBACK");
      return res.status(403).json({
        status: "failed",
        code: "EMAIL_VERIFICATION_REQUIRED",
        message: "Verifikasi email Anda sebelum menerbitkan lowongan.",
      });
    }
    if (
      merged.salary_min != null &&
      merged.salary_max != null &&
      merged.salary_min > merged.salary_max
    )
      return await abort(
        400,
        "Gaji maksimum harus lebih besar dari atau sama dengan minimum",
      );
    const company = await db.query(
      "SELECT id FROM companies WHERE id=$1 AND owner_id=$2",
      [merged.company_id, req.userId],
    );
    if (!company.rowCount)
      return await abort(403, "Pilih perusahaan milik Anda");
    if (editing) {
      const keys = Object.keys(value);
      await db.query(
        "UPDATE jobs SET " +
          keys.map((k, i) => k + "=$" + (i + 1)).join(",") +
          " WHERE id=$" +
          (keys.length + 1) +
          " AND owner_id=$" +
          (keys.length + 2),
        [...Object.values(value), req.params.id, req.userId],
      );
      await db.query("COMMIT");
      db.release();
      db = undefined;
      await scope.jobChanged(req.params.id, req.userId);
      // Isi berubah: label aturan diperbarui sebelum respons dikirim, supaya label
      // selalu mengikuti isi terbaru. Gemini menilai di belakang layar, dan hanya
      // bila judul atau deskripsi berubah (gaji dan pengalaman cukup dengan aturan).
      if (
        ["title", "description", "experience_level", "salary_max"].some(
          (k) => k in value,
        )
      ) {
        await jobRisk.check(req.params.id, { useAi: false });
        if ("title" in value || "description" in value)
          jobRisk.schedule(req.params.id);
      }
      res.json({ status: "success", message: "Lowongan diperbarui" });
    } else {
      const id = randomUUID(),
        data = { id, owner_id: req.userId, ...value },
        keys = Object.keys(data);
      await db.query(
        "INSERT INTO jobs (" +
          keys.join(",") +
          ") VALUES (" +
          keys.map((_, i) => "$" + (i + 1)).join(",") +
          ")",
        Object.values(data),
      );
      await db.query("COMMIT");
      db.release();
      db = undefined;
      await jobRisk.check(id, { useAi: false });
      jobRisk.schedule(id);
      res.status(201).json({ status: "success", data: { id } });
    }
  } catch (e) {
    if (db) await db.query("ROLLBACK").catch(() => {});
    if (e.code === "23503")
      return fail(res, 400, "Perusahaan atau kategori tidak valid");
    next(e);
  } finally {
    db?.release();
  }
}

// Admin menurunkan lowongan (ditutup dan dikunci) atau memulihkannya.
router.put(
  "/:id/moderation",
  verify,
  identity,
  roles("admin"),
  async (req, res, next) => {
    const { error, value } = Joi.object({
      action: Joi.string().valid("close", "restore").required(),
      note: Joi.string().trim().max(500).allow("").default(""),
    }).validate(req.body);
    if (error) return fail(res, 400, error.details[0].message);
    try {
      const { rows } =
        value.action === "close"
          ? await pool.query(
              `UPDATE jobs SET status='close', moderated_at=NOW(), moderated_by=$2,
                 moderation_note=$3 WHERE id=$1 RETURNING owner_id, company_id`,
              [req.params.id, req.userId, value.note],
            )
          : await pool.query(
              `UPDATE jobs SET moderated_at=NULL, moderated_by=NULL, moderation_note=''
                 WHERE id=$1 RETURNING owner_id, company_id`,
              [req.params.id],
            );
      if (!rows.length) return fail(res, 404, "Lowongan tidak ditemukan");
      await scope.jobChanged(req.params.id, rows[0].owner_id);
      await scope.companyChanged(rows[0].company_id, rows[0].owner_id);
      res.json({
        status: "success",
        message:
          value.action === "close"
            ? "Lowongan diturunkan"
            : "Lowongan dipulihkan. Pemilik bisa membukanya kembali.",
      });
    } catch (e) {
      next(e);
    }
  },
);

router.post("/", ...employer, save);
router.put("/:id", ...employer, save);
router.delete("/:id", ...employer, async (req, res, next) => {
  try {
    const applications = await pool.query(
      "SELECT id FROM applications WHERE job_id=$1 LIMIT 1",
      [req.params.id],
    );
    if (applications.rowCount)
      return fail(
        res,
        409,
        "Lowongan memiliki lamaran. Tutup lowongan untuk menyimpan riwayat.",
      );
    // Lowongan berlabel Bahaya atau yang sudah dilaporkan disimpan sebagai bukti,
    // supaya menghapusnya tidak menurunkan penilaian perusahaan.
    const flagged = await pool.query(
      `SELECT id FROM jobs j WHERE id=$1 AND owner_id=$2 AND (risk_level='tinggi'
         OR EXISTS (SELECT 1 FROM job_reports r WHERE r.job_id=j.id))`,
      [req.params.id, req.userId],
    );
    if (flagged.rowCount)
      return fail(
        res,
        409,
        "Lowongan ini berlabel Bahaya atau sudah dilaporkan, jadi riwayatnya disimpan. Tutup lowongan untuk berhenti menerima lamaran.",
      );
    // Bookmark ikut terhapus bersama lowongan, jadi catat pemiliknya sebelum DELETE.
    const saved = await scope.accountsRelatedTo("job", req.params.id);
    const result = await pool.query(
      "DELETE FROM jobs WHERE id=$1 AND owner_id=$2 RETURNING id,company_id",
      [req.params.id, req.userId],
    );
    if (!result.rowCount)
      return fail(res, 404, "Lowongan tidak ditemukan atau bukan milik Anda");
    await scope.invalidateAccounts(...saved);
    // Lowongan yang dihapus tidak lagi ikut dihitung dalam penilaian perusahaan.
    require("../ai/periksaPerusahaan").schedule(result.rows[0].company_id);
    res.json({ status: "success", message: "Lowongan dihapus" });
  } catch (e) {
    if (["23503", "23001"].includes(e.code))
      return fail(res, 409, "Data masih digunakan dan tidak dapat dihapus");
    next(e);
  }
});
module.exports = router;
