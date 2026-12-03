// Pencarian kandidat untuk perusahaan: hanya pelamar Open to Work, hanya untuk
// perusahaan dengan email resmi terverifikasi dan tanpa tanda bahaya.
// Perusahaan tidak pernah melihat ID akun, email, nama lengkap, CV, gaji, atau
// preferensi pelamar; kandidat dirujuk lewat candidate_id acak.
const router = require("express").Router();
const Joi = require("joi");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles } = require("../middlewares/access");
const { candidateCard, EXPERIENCE } = require("../applicantProfile");
const { randomUUID } = require("crypto");
const { scoreJob } = require("../recommend");
const jobRisk = require("../ai/periksaLowongan");

const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
const SEARCH_LIMIT = 50;
const INVITES_PER_DAY = 20;

// Mengisi req.company dengan perusahaan milik perekrut bila memenuhi syarat.
async function companyAccess(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, email_verified_at, risk_level FROM companies
       WHERE owner_id=$1 ORDER BY created_at LIMIT 1`,
      [req.userId],
    );
    const company = rows[0];
    if (!company)
      return fail(
        res,
        403,
        "Buat profil perusahaan dulu untuk mencari kandidat.",
      );
    if (!company.email_verified_at)
      return fail(
        res,
        403,
        "Pencarian kandidat hanya untuk perusahaan dengan email resmi terverifikasi.",
      );
    if (company.risk_level && company.risk_level !== "rendah")
      return fail(
        res,
        403,
        "Pencarian kandidat hanya untuk perusahaan tanpa tanda bahaya. Perbaiki hal yang disebut di Profil perusahaan.",
      );
    req.company = company;
    next();
  } catch (e) {
    next(e);
  }
}
const recruiter = [verify, identity, roles("employer"), companyAccess];

// Skor kandidat terhadap lowongan hanya dari data yang memang terlihat oleh
// perusahaan. Kota preferensi, tipe kerja, dan gaji harapan sengaja tidak
// dipakai: urutan yang dipengaruhinya akan membocorkan data itu.
const publicProfile = (card) => ({
  skills: card.skills,
  experience_level: card.experience_level,
  city: card.city,
});

async function ownJob(companyId, jobId) {
  const { rows } = await pool.query(
    `SELECT id,title,description,job_type,experience_level,location_type,location_city,
       is_salary_visible,salary_min,salary_max,status,risk_level,moderated_at
     FROM jobs WHERE id=$1 AND company_id=$2`,
    [jobId, companyId],
  );
  return rows[0];
}

const searchSchema = Joi.object({
  skill: Joi.string().trim().max(40).allow(""),
  city: Joi.string().trim().max(100).allow(""),
  level: Joi.string()
    .valid(...EXPERIENCE)
    .allow(""),
  job_id: Joi.string().max(50).allow(""),
});

router.get("/", ...recruiter, async (req, res, next) => {
  try {
    const { error, value: q } = searchSchema.validate(req.query);
    if (error) return fail(res, 400, "Filter pencarian tidak valid");
    const where = ["u.role='user'", "p.open_to_work_until > NOW()"];
    const values = [];
    const add = (clause, v) => {
      values.push(v);
      where.push(clause.replace("?", "$" + values.length));
    };
    if (q.skill)
      add(
        "EXISTS (SELECT 1 FROM jsonb_array_elements_text(p.skills) s WHERE lower(s)=lower(?))",
        q.skill,
      );
    if (q.city) add("p.city ILIKE '%' || ? || '%'", q.city);
    if (q.level) add("p.experience_level = ?", q.level);
    let job = null;
    if (q.job_id) {
      job = await ownJob(req.company.id, q.job_id);
      if (!job) return fail(res, 404, "Lowongan tidak ditemukan");
    }
    const { rows } = await pool.query(
      `SELECT p.user_id, p.candidate_id FROM applicant_profiles p
       JOIN users u ON u.id=p.user_id
       WHERE ${where.join(" AND ")}
       ORDER BY p.open_to_work_until DESC, p.candidate_id
       LIMIT ${SEARCH_LIMIT}`,
      values,
    );
    // Undangan perusahaan ini ke kandidat yang tampil, untuk ditunjukkan di kartunya.
    const sent = await pool.query(
      `SELECT i.user_id, i.job_id, j.title AS job_title, i.status
       FROM candidate_invitations i JOIN jobs j ON j.id=i.job_id
       WHERE i.company_id=$1 AND i.user_id = ANY($2) ORDER BY i.created_at, i.id`,
      [req.company.id, rows.map((r) => r.user_id)],
    );
    const saved = await pool.query(
      "SELECT user_id FROM candidate_shortlists WHERE company_id=$1 AND user_id = ANY($2)",
      [req.company.id, rows.map((r) => r.user_id)],
    );
    const savedIds = new Set(saved.rows.map((r) => r.user_id));
    let candidates = [];
    for (const row of rows)
      candidates.push({
        candidate_id: row.candidate_id,
        ...(await candidateCard(pool, row.user_id)),
        shortlisted: savedIds.has(row.user_id),
        invitations: sent.rows
          .filter((i) => i.user_id === row.user_id)
          .map(({ job_id, job_title, status }) => ({
            job_id,
            job_title,
            status,
          })),
      });
    if (job) {
      candidates = candidates
        .map((c) => {
          const m = scoreJob(publicProfile(c), job);
          return { ...c, match: { score: m.score, reasons: m.reasons } };
        })
        .sort((a, b) => b.match.score - a.match.score);
    }
    res.json({
      status: "success",
      data: {
        company: { id: req.company.id, name: req.company.name },
        candidates,
      },
    });
  } catch (e) {
    next(e);
  }
});

// Kandidat Open to Work berdasarkan candidate_id. ID yang bukan UUID dianggap tidak ada.
const uuid = Joi.string().guid({ version: ["uuidv4"] });
async function openCandidate(candidateId) {
  if (uuid.validate(candidateId).error) return null;
  const { rows } = await pool.query(
    `SELECT p.user_id FROM applicant_profiles p JOIN users u ON u.id=p.user_id
     WHERE p.candidate_id=$1 AND u.role='user' AND p.open_to_work_until > NOW()`,
    [candidateId],
  );
  return rows[0]?.user_id || null;
}

// Pesan undangan tidak boleh membawa pelamar keluar dari OpenJob: tautan dan
// nomor kontak adalah jalur penipuan lowongan yang paling umum.
const OFF_SITE =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|id|co|net|org|ly|me|xyz|link|site|info|biz|io|app|my)\b|wa\.me|t\.me|(\+62|\b0)8\d{2}[\s.-]?\d{3,4}[\s.-]?\d{3,5})/i;
const inviteSchema = Joi.object({
  job_id: Joi.string().max(50).required(),
  message: Joi.string().trim().max(500).allow("").default(""),
});

router.post(
  "/:candidateId/invitations",
  ...recruiter,
  async (req, res, next) => {
    try {
      const { error, value } = inviteSchema.validate(req.body);
      if (error)
        return fail(
          res,
          400,
          "Pilih lowongan, dan tulis pesan maksimal 500 karakter.",
        );
      if (OFF_SITE.test(value.message))
        return fail(
          res,
          400,
          "Pesan undangan tidak boleh berisi tautan atau nomor kontak. Pelamar melihat lowongan dan melamar lewat OpenJob.",
        );
      if (value.message) {
        const check = jobRisk.rules(value.message);
        if (check.level !== "rendah")
          return fail(
            res,
            400,
            "Pesan undangan mengandung tanda yang sering dipakai penipuan: " +
              check.reasons.join(" ") +
              " Ubah pesannya.",
          );
      }
      const userId = await openCandidate(req.params.candidateId);
      if (!userId)
        return fail(
          res,
          404,
          "Kandidat tidak ditemukan atau sedang tidak terbuka",
        );
      const job = await ownJob(req.company.id, value.job_id);
      if (!job) return fail(res, 404, "Lowongan tidak ditemukan");
      if (
        job.status !== "open" ||
        job.moderated_at ||
        job.risk_level !== "rendah"
      )
        return fail(
          res,
          409,
          "Lowongan ini tidak bisa dipakai untuk mengundang. Hanya lowongan aktif tanpa tanda bahaya yang bisa.",
        );
      const applied = await pool.query(
        "SELECT 1 FROM applications WHERE job_id=$1 AND user_id=$2",
        [job.id, userId],
      );
      if (applied.rowCount)
        return fail(res, 409, "Kandidat ini sudah melamar lowongan tersebut.");
      // Undangan dan email notifikasinya dicatat bersama: email tidak pernah
      // terkirim untuk undangan yang gagal disimpan, dan sebaliknya.
      const db = await pool.connect();
      let rows;
      try {
        await db.query("BEGIN");
        // Batas harian dihitung dari catatan undangan (tidak ikut terhapus bersama
        // lowongan), dengan perusahaan dikunci supaya undangan serentak ikut terhitung.
        await db.query("SELECT id FROM companies WHERE id=$1 FOR UPDATE", [
          req.company.id,
        ]);
        const today = await db.query(
          "SELECT COUNT(*)::int AS n FROM company_invitation_log WHERE company_id=$1 AND created_at > NOW() - INTERVAL '1 day'",
          [req.company.id],
        );
        if (today.rows[0].n >= INVITES_PER_DAY) {
          await db.query("ROLLBACK");
          return fail(
            res,
            429,
            "Batas " +
              INVITES_PER_DAY +
              " undangan per hari sudah tercapai. Coba lagi besok.",
          );
        }
        ({ rows } = await db.query(
          `INSERT INTO candidate_invitations(id,company_id,job_id,user_id,invited_by,message)
           VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (job_id,user_id) DO NOTHING RETURNING id`,
          [
            randomUUID(),
            req.company.id,
            job.id,
            userId,
            req.userId,
            value.message,
          ],
        ));
        if (rows.length) {
          await db.query(
            "INSERT INTO invitation_outbox(id,invitation_id) VALUES($1,$2)",
            [randomUUID(), rows[0].id],
          );
          await db.query(
            "INSERT INTO company_invitation_log(id,company_id) VALUES($1,$2)",
            [randomUUID(), req.company.id],
          );
        }
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release();
      }
      if (!rows.length)
        return fail(
          res,
          409,
          "Kandidat ini sudah diundang ke lowongan tersebut.",
        );
      res.status(201).json({ status: "success", data: { id: rows[0].id } });
    } catch (e) {
      next(e);
    }
  },
);

// Shortlist: kandidat yang disimpan perusahaan, dengan catatan pribadi.
// Kandidat yang tidak lagi Open to Work tetap tercatat, tapi isinya disembunyikan.
router.get("/shortlist", ...recruiter, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.user_id, s.note, p.candidate_id,
         COALESCE(p.open_to_work_until > NOW(), false) AS available
       FROM candidate_shortlists s JOIN applicant_profiles p ON p.user_id=s.user_id
       WHERE s.company_id=$1 ORDER BY s.created_at DESC, p.candidate_id`,
      [req.company.id],
    );
    const candidates = [];
    for (const row of rows)
      candidates.push(
        row.available
          ? {
              candidate_id: row.candidate_id,
              available: true,
              note: row.note,
              ...(await candidateCard(pool, row.user_id)),
            }
          : {
              candidate_id: row.candidate_id,
              available: false,
              note: row.note,
            },
      );
    res.json({ status: "success", data: { candidates } });
  } catch (e) {
    next(e);
  }
});

router.put("/:candidateId/shortlist", ...recruiter, async (req, res, next) => {
  try {
    const { error, value } = Joi.object({
      note: Joi.string().trim().max(500).allow("").default(""),
    }).validate(req.body);
    if (error) return fail(res, 400, "Catatan maksimal 500 karakter.");
    const userId = await openCandidate(req.params.candidateId);
    if (!userId)
      return fail(
        res,
        404,
        "Kandidat tidak ditemukan atau sedang tidak terbuka",
      );
    await pool.query(
      `INSERT INTO candidate_shortlists(company_id,user_id,note) VALUES($1,$2,$3)
       ON CONFLICT (company_id,user_id) DO UPDATE SET note=EXCLUDED.note`,
      [req.company.id, userId, value.note],
    );
    res.json({ status: "success", data: { note: value.note } });
  } catch (e) {
    next(e);
  }
});

router.delete(
  "/:candidateId/shortlist",
  ...recruiter,
  async (req, res, next) => {
    try {
      if (uuid.validate(req.params.candidateId).error)
        return fail(res, 404, "Kandidat tidak ada di shortlist");
      const { rowCount } = await pool.query(
        `DELETE FROM candidate_shortlists s USING applicant_profiles p
       WHERE s.company_id=$1 AND p.user_id=s.user_id AND p.candidate_id=$2`,
        [req.company.id, req.params.candidateId],
      );
      if (!rowCount) return fail(res, 404, "Kandidat tidak ada di shortlist");
      res.json({ status: "success", data: {} });
    } catch (e) {
      next(e);
    }
  },
);

module.exports = router;
module.exports.companyAccess = companyAccess;
module.exports.ownJob = ownJob;
module.exports.openCandidate = openCandidate;
