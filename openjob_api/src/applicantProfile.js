// Profil pelamar: validasi isian, baca/tulis database, dan ringkasan untuk perekrut.
const Joi = require("joi");

const EXPERIENCE = ["entry", "junior", "mid", "senior", "lead"];
const EDUCATION = ["sma", "d3", "d4", "s1", "s2", "s3"];
const JOB_TYPES = [
  "full-time",
  "part-time",
  "contract",
  "internship",
  "freelance",
];
const LOCATION_TYPES = ["remote", "hybrid", "on-site"];
const MAX_EXPERIENCES = 20;

const text = (max) => Joi.string().trim().max(max).allow("").default("");
// Hanya https, supaya tautan tidak bisa berisi javascript: atau halaman tanpa enkripsi.
const url = Joi.string()
  .trim()
  .max(255)
  .uri({ scheme: ["https"] })
  .allow("")
  .default("");
const choices = (items) =>
  Joi.array()
    .items(Joi.string().valid(...items))
    .unique()
    .default([]);

const profileSchema = Joi.object({
  headline: text(120),
  about: text(1000),
  city: text(100),
  experience_level: Joi.string()
    .valid(...EXPERIENCE)
    .allow(null, "")
    .default(null),
  education_level: Joi.string()
    .valid(...EDUCATION)
    .allow(null, "")
    .default(null),
  major: text(120),
  school: text(160),
  skills: Joi.array()
    .items(Joi.string().trim().min(1).max(40))
    .max(20)
    .default([]),
  preferred_job_types: choices(JOB_TYPES),
  preferred_location_types: choices(LOCATION_TYPES),
  preferred_city: text(100),
  expected_salary: Joi.number()
    .integer()
    .min(0)
    .max(2147483647)
    .allow(null)
    .default(null),
  linkedin_url: url,
  github_url: url,
  portfolio_url: url,
});

const month = Joi.string().pattern(/^\d{4}-(0[1-9]|1[0-2])$/);
const experienceSchema = Joi.object({
  title: Joi.string().trim().min(1).max(120).required(),
  company: Joi.string().trim().min(1).max(160).required(),
  start_month: month.required(),
  end_month: month.allow("", null).default(""),
  is_current: Joi.boolean().default(false),
  description: text(1000),
});

// Keahlian yang sama dengan huruf besar berbeda disimpan sekali, sesuai tulisan pertama.
function cleanSkills(skills) {
  const seen = new Set();
  return skills
    .map((s) => s.replace(/\s+/g, " "))
    .filter((s) => {
      const key = s.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function validateProfile(body) {
  const { error, value } = profileSchema.validate(body);
  if (error) return { error: error.details[0].message };
  return {
    value: {
      ...value,
      experience_level: value.experience_level || null,
      education_level: value.education_level || null,
      skills: cleanSkills(value.skills),
    },
  };
}

const currentMonth = () => new Date().toISOString().slice(0, 7);
function validateExperience(body) {
  const { error, value } = experienceSchema.validate(body);
  if (error) return { error: error.details[0].message };
  const end = value.end_month || "";
  if (value.start_month > currentMonth())
    return { error: "Bulan mulai tidak boleh di masa depan" };
  if (value.is_current && end)
    return { error: "Kosongkan bulan selesai bila masih bekerja di sini" };
  if (!value.is_current && !end)
    return { error: "Isi bulan selesai atau centang masih bekerja di sini" };
  if (end && end < value.start_month)
    return { error: "Bulan selesai tidak boleh sebelum bulan mulai" };
  if (end > currentMonth())
    return { error: "Bulan selesai tidak boleh di masa depan" };
  return { value: { ...value, end_month: end } };
}

const EMPTY = {
  headline: "",
  about: "",
  city: "",
  experience_level: null,
  education_level: null,
  major: "",
  school: "",
  skills: [],
  preferred_job_types: [],
  preferred_location_types: [],
  preferred_city: "",
  expected_salary: null,
  linkedin_url: "",
  github_url: "",
  portfolio_url: "",
};
const FIELDS = Object.keys(EMPTY);
// Yang boleh dilihat perekrut: tanpa gaji harapan dan preferensi kerja.
const PUBLIC_FIELDS = FIELDS.filter(
  (f) => f !== "expected_salary" && !f.startsWith("preferred_"),
);

// open_to_work dihitung dari masa aktifnya, jadi yang kedaluwarsa otomatis tidak aktif.
async function readProfile(db, userId) {
  const { rows } = await db.query(
    `SELECT ${FIELDS.join(",")}, open_to_work_until,
       COALESCE(open_to_work_until > NOW(), false) AS open_to_work
     FROM applicant_profiles WHERE user_id=$1`,
    [userId],
  );
  return {
    ...EMPTY,
    open_to_work_until: null,
    open_to_work: false,
    ...rows[0],
  };
}

// Bulan disimpan sebagai tanggal 1, dikirim sebagai "YYYY-MM". Yang masih berjalan paling atas.
async function readExperiences(db, userId) {
  const { rows } = await db.query(
    `SELECT id, title, company, to_char(start_month,'YYYY-MM') AS start_month,
       COALESCE(to_char(end_month,'YYYY-MM'),'') AS end_month, is_current, description
     FROM applicant_experiences WHERE user_id=$1
     ORDER BY is_current DESC, COALESCE(end_month, start_month) DESC, start_month DESC, created_at DESC`,
    [userId],
  );
  return rows;
}

async function saveProfile(db, userId, v) {
  const json = (a) => JSON.stringify(a);
  await db.query(
    `INSERT INTO applicant_profiles (user_id, ${FIELDS.join(",")}, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,NOW())
     ON CONFLICT (user_id) DO UPDATE SET ${FIELDS.map((f) => `${f}=EXCLUDED.${f}`).join(",")}, updated_at=NOW()`,
    [
      userId,
      v.headline,
      v.about,
      v.city,
      v.experience_level,
      v.education_level,
      v.major,
      v.school,
      json(v.skills),
      json(v.preferred_job_types),
      json(v.preferred_location_types),
      v.preferred_city,
      v.expected_salary,
      v.linkedin_url,
      v.github_url,
      v.portfolio_url,
    ],
  );
}

// Syarat minimum Open to Work, supaya perusahaan tidak menemukan profil kosong.
const OPEN_TO_WORK_DAYS = 90;
function missingForOpenToWork(p) {
  return [
    [!p.headline, "judul singkat"],
    [!p.city, "kota"],
    [!p.experience_level, "level pengalaman"],
    [!p.skills.length, "minimal satu keahlian"],
  ]
    .filter(([gone]) => gone)
    .map(([, name]) => name);
}
// Nama depan dan inisial nama belakang, misalnya "Nadia Putri Lestari" menjadi "Nadia L.".
function displayName(full) {
  const parts = String(full || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length < 2) return parts[0] || "Pelamar";
  return parts[0] + " " + parts[parts.length - 1][0].toUpperCase() + ".";
}
// Kartu kandidat yang dilihat perusahaan: isi profil publik tanpa email, CV, gaji, dan preferensi.
async function candidateCard(db, userId) {
  const { rows } = await db.query("SELECT name FROM users WHERE id=$1", [
    userId,
  ]);
  return {
    display_name: displayName(rows[0]?.name),
    ...(await summaryFor(db, userId)),
  };
}

// Ringkasan untuk perekrut yang lowongannya dilamar.
async function summaryFor(db, userId) {
  const profile = await readProfile(db, userId);
  const summary = {};
  for (const f of PUBLIC_FIELDS) summary[f] = profile[f];
  summary.experiences = await readExperiences(db, userId);
  return summary;
}

module.exports = {
  EXPERIENCE,
  MAX_EXPERIENCES,
  OPEN_TO_WORK_DAYS,
  missingForOpenToWork,
  candidateCard,
  validateProfile,
  validateExperience,
  readProfile,
  readExperiences,
  saveProfile,
  summaryFor,
};
