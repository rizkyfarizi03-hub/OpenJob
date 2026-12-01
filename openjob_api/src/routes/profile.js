const express = require("express");

const pool = require("../database");

const router = express.Router();

// Middleware Authentication
const verifyToken = require("../middlewares/verifyToken");

// Semua endpoint Profile wajib login
router.use(verifyToken);

// GET /profile
router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, role, created_at,email_verified_at
       FROM users
       WHERE id = $1`,
      [req.userId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        status: "failed",
        message: "Pengguna tidak ditemukan",
      });
    }

    await require("../admins").syncRole(pool, result.rows[0]);
    return res.status(200).json({
      status: "success",
      data: result.rows[0],
    });
  } catch (error) {
    next(error);
  }
});

// GET /profile/applications
router.get("/applications", async (req, res, next) => {
  try {
    const result = await pool.query(
      `${require("../applicationQuery").replace("FROM applications", ", j.description AS job_description, j.experience_level FROM applications")} WHERE a.user_id = $1 ORDER BY a.created_at DESC`,
      [req.userId],
    );

    return res.status(200).json({
      status: "success",
      data: {
        applications: result.rows,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Profil pelamar dan riwayat kerja: hanya untuk akun pelamar.
const { randomUUID } = require("crypto");
const { identity, roles } = require("../middlewares/access");
const scope = require("../cacheScope");
const applicant = require("../applicantProfile");
const applicantOnly = [identity, roles("user")];
const fail = (res, code, message) =>
  res.status(code).json({ status: "failed", message });
// Ringkasan profil ikut tampil di detail lamaran milik perekrut, jadi cache mereka dibuang.
const profileChanged = (userId) => scope.userChanged(userId);
const monthDate = (m) => (m ? m + "-01" : null);

// GET /profile/applicant
router.get("/applicant", applicantOnly, async (req, res, next) => {
  try {
    res.json({
      status: "success",
      data: {
        profile: await applicant.readProfile(pool, req.userId),
        experiences: await applicant.readExperiences(pool, req.userId),
      },
    });
  } catch (e) {
    next(e);
  }
});

// PUT /profile/applicant
router.put("/applicant", applicantOnly, async (req, res, next) => {
  const { error, value } = applicant.validateProfile(req.body);
  if (error) return fail(res, 400, error);
  try {
    await applicant.saveProfile(pool, req.userId, value);
    // Syarat minimum dihapus saat Open to Work aktif: ikut dimatikan.
    let message = "Profil disimpan";
    const saved = await applicant.readProfile(pool, req.userId);
    const missing = applicant.missingForOpenToWork(saved);
    if (saved.open_to_work && missing.length) {
      await pool.query(
        "UPDATE applicant_profiles SET open_to_work_until=NULL WHERE user_id=$1",
        [req.userId],
      );
      message =
        "Profil disimpan. Open to Work dimatikan karena " +
        missing.join(", ") +
        " belum diisi.";
    }
    await profileChanged(req.userId);
    res.json({
      status: "success",
      message,
      data: { profile: await applicant.readProfile(pool, req.userId) },
    });
  } catch (e) {
    next(e);
  }
});

// PUT /profile/open-to-work — aktif 90 hari sejak dinyalakan; dinyalakan lagi berarti diperpanjang.
router.put("/open-to-work", applicantOnly, async (req, res, next) => {
  if (typeof req.body?.enabled !== "boolean")
    return fail(res, 400, "Kirim enabled berisi true atau false");
  try {
    if (req.body.enabled) {
      const missing = applicant.missingForOpenToWork(
        await applicant.readProfile(pool, req.userId),
      );
      if (missing.length)
        return fail(
          res,
          400,
          "Lengkapi dulu " + missing.join(", ") + " di profil Anda.",
        );
    }
    const { rows } = await pool.query(
      `INSERT INTO applicant_profiles (user_id, open_to_work_until) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET open_to_work_until=EXCLUDED.open_to_work_until
       RETURNING open_to_work_until`,
      [
        req.userId,
        req.body.enabled
          ? new Date(Date.now() + applicant.OPEN_TO_WORK_DAYS * 86400000)
          : null,
      ],
    );
    res.json({
      status: "success",
      message: req.body.enabled
        ? "Open to Work aktif selama " + applicant.OPEN_TO_WORK_DAYS + " hari"
        : "Open to Work dimatikan",
      data: { open_to_work_until: rows[0].open_to_work_until },
    });
  } catch (e) {
    next(e);
  }
});

// GET /profile/open-to-work/preview — kartu kandidat persis seperti yang dilihat perusahaan.
router.get("/open-to-work/preview", applicantOnly, async (req, res, next) => {
  try {
    res.json({
      status: "success",
      data: { candidate: await applicant.candidateCard(pool, req.userId) },
    });
  } catch (e) {
    next(e);
  }
});

// POST /profile/experiences
router.post("/experiences", applicantOnly, async (req, res, next) => {
  const { error, value } = applicant.validateExperience(req.body);
  if (error) return fail(res, 400, error);
  try {
    const id = randomUUID();
    // Batas jumlah dicek di dalam INSERT supaya dua permintaan bersamaan tidak melewatinya.
    const { rowCount } = await pool.query(
      `INSERT INTO applicant_experiences (id,user_id,title,company,start_month,end_month,is_current,description)
       SELECT $1::uuid,$2::varchar,$3,$4,$5::date,$6::date,$7::boolean,$8
       WHERE (SELECT COUNT(*) FROM applicant_experiences WHERE user_id=$2::varchar) < $9::int`,
      [
        id,
        req.userId,
        value.title,
        value.company,
        monthDate(value.start_month),
        monthDate(value.end_month),
        value.is_current,
        value.description,
        applicant.MAX_EXPERIENCES,
      ],
    );
    if (!rowCount)
      return fail(
        res,
        409,
        `Riwayat kerja paling banyak ${applicant.MAX_EXPERIENCES}. Hapus yang lama terlebih dahulu.`,
      );
    await profileChanged(req.userId);
    res.status(201).json({ status: "success", data: { id } });
  } catch (e) {
    next(e);
  }
});

// PUT /profile/experiences/:id
router.put("/experiences/:id", applicantOnly, async (req, res, next) => {
  const { error, value } = applicant.validateExperience(req.body);
  if (error) return fail(res, 400, error);
  try {
    const { rowCount } = await pool.query(
      `UPDATE applicant_experiences SET title=$3,company=$4,start_month=$5,end_month=$6,is_current=$7,description=$8
       WHERE id::text=$1 AND user_id=$2`,
      [
        req.params.id,
        req.userId,
        value.title,
        value.company,
        monthDate(value.start_month),
        monthDate(value.end_month),
        value.is_current,
        value.description,
      ],
    );
    if (!rowCount) return fail(res, 404, "Riwayat kerja tidak ditemukan");
    await profileChanged(req.userId);
    res.json({ status: "success", message: "Riwayat kerja diperbarui" });
  } catch (e) {
    next(e);
  }
});

// DELETE /profile/experiences/:id
router.delete("/experiences/:id", applicantOnly, async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM applicant_experiences WHERE id::text=$1 AND user_id=$2",
      [req.params.id, req.userId],
    );
    if (!rowCount) return fail(res, 404, "Riwayat kerja tidak ditemukan");
    await profileChanged(req.userId);
    res.json({ status: "success", message: "Riwayat kerja dihapus" });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
