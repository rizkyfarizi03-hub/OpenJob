// Undangan melamar dari perusahaan, dilihat dan dijawab oleh pelamar.
// Pelamar menjawab dengan melamar lewat alur biasa, atau menolak di sini.
const router = require("express").Router();
const Joi = require("joi");
const pool = require("../database");
const verify = require("../middlewares/verifyToken");
const { identity, roles } = require("../middlewares/access");

const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
const applicant = [verify, identity, roles("user")];

router.get("/count", ...applicant, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      "SELECT COUNT(*)::int AS unseen FROM candidate_invitations WHERE user_id=$1 AND seen_at IS NULL",
      [req.userId],
    );
    res.json({ status: "success", data: rows[0] });
  } catch (e) {
    next(e);
  }
});

// Membuka daftar menandai semua undangan sudah dibaca.
router.get("/", ...applicant, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT i.id, i.job_id, i.message, i.status, i.created_at, i.responded_at,
         (i.seen_at IS NOT NULL) AS seen,
         j.title AS job_title, j.status AS job_status, j.risk_level AS job_risk_level,
         j.moderated_at AS job_moderated_at, j.location_type, j.location_city,
         j.job_type, j.experience_level,
         c.id AS company_id, c.name AS company_name,
         c.email_verified_at AS company_email_verified_at, c.logo_updated_at AS company_logo_updated_at
       FROM candidate_invitations i
       JOIN jobs j ON j.id=i.job_id JOIN companies c ON c.id=i.company_id
       WHERE i.user_id=$1 ORDER BY i.created_at DESC, i.id`,
      [req.userId],
    );
    await pool.query(
      "UPDATE candidate_invitations SET seen_at=NOW() WHERE user_id=$1 AND seen_at IS NULL",
      [req.userId],
    );
    res.json({ status: "success", data: { invitations: rows } });
  } catch (e) {
    next(e);
  }
});

router.put("/:id", ...applicant, async (req, res, next) => {
  try {
    const { error } = Joi.object({
      status: Joi.string().valid("declined").required(),
    }).validate(req.body);
    if (error)
      return fail(
        res,
        400,
        "Undangan hanya bisa ditolak di sini; untuk menerima, lamar lowongannya.",
      );
    const { rows } = await pool.query(
      "SELECT status FROM candidate_invitations WHERE id=$1 AND user_id=$2",
      [req.params.id, req.userId],
    );
    if (!rows.length) return fail(res, 404, "Undangan tidak ditemukan");
    if (rows[0].status !== "pending")
      return fail(res, 409, "Undangan ini sudah dijawab");
    await pool.query(
      "UPDATE candidate_invitations SET status='declined', responded_at=NOW(), seen_at=COALESCE(seen_at,NOW()) WHERE id=$1",
      [req.params.id],
    );
    res.json({ status: "success", data: { status: "declined" } });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
