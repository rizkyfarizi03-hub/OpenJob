// Skor rekomendasi lowongan untuk pelamar. Berbasis aturan supaya setiap
// rekomendasi bisa dijelaskan alasannya dan data profil tidak dikirim ke luar.
// Fungsi di file ini murni: tidak membaca database.
const { EXPERIENCE } = require("./applicantProfile");

const WEIGHT = {
  skill: 10, // per keahlian, maksimal MAX_SKILLS
  level: 25,
  nearLevel: 12,
  location: 15,
  locationType: 5,
  jobType: 10,
  salary: 10,
};
const MAX_SKILLS = 4;
// Urutan alasan dari yang paling kuat; website menampilkan beberapa yang teratas.
const ORDER = [
  "skills",
  "level",
  "remote",
  "city",
  "salary",
  "job_type",
  "location_type",
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Kata utuh: tidak diapit huruf atau angka. Dipakai juga untuk keahlian
// seperti "C++" atau "Node.js" yang tidak cocok dengan \b.
const wordIn = (word, text) =>
  new RegExp(
    "(^|[^\\p{L}\\p{N}])" + escape(word) + "(?![\\p{L}\\p{N}])",
    "iu",
  ).test(text);

function findSkills(skills, text) {
  return (skills || []).filter((s) => s && wordIn(s, text));
}

function cityMatch(profile, jobCity) {
  if (!jobCity) return false;
  return [profile.preferred_city, profile.city].some(
    (c) =>
      c && c.trim() && (wordIn(c.trim(), jobCity) || wordIn(jobCity.trim(), c)),
  );
}

// Mengembalikan {eligible, score, reasons}. reasons berisi objek {type, ...}
// yang diterjemahkan ke kalimat oleh website.
function scoreJob(profile, job) {
  const reasons = [];
  let score = 0;

  const skills = findSkills(profile.skills, job.title + "\n" + job.description);
  if (skills.length) {
    score += Math.min(skills.length, MAX_SKILLS) * WEIGHT.skill;
    reasons.push({ type: "skills", skills: skills.slice(0, 3) });
  }

  // Positif berarti lowongan di atas level pelamar.
  const above =
    EXPERIENCE.indexOf(job.experience_level) -
    EXPERIENCE.indexOf(profile.experience_level);
  const gap = Math.abs(above);
  if (profile.experience_level && gap === 0) {
    score += WEIGHT.level;
    reasons.push({ type: "level", level: job.experience_level });
  } else if (profile.experience_level && gap === 1) score += WEIGHT.nearLevel;

  if (job.location_type === "remote") {
    score += WEIGHT.location;
    reasons.push({ type: "remote" });
  } else if (cityMatch(profile, job.location_city)) {
    score += WEIGHT.location;
    reasons.push({ type: "city", city: job.location_city });
  }
  if (
    job.location_type !== "remote" &&
    (profile.preferred_location_types || []).includes(job.location_type)
  ) {
    score += WEIGHT.locationType;
    reasons.push({ type: "location_type", location_type: job.location_type });
  }

  if ((profile.preferred_job_types || []).includes(job.job_type)) {
    score += WEIGHT.jobType;
    reasons.push({ type: "job_type", job_type: job.job_type });
  }

  // Gaji yang disembunyikan perekrut tidak boleh memengaruhi urutan, karena
  // urutan itu sendiri bisa membocorkan kisarannya.
  const top = job.salary_max ?? job.salary_min;
  if (
    job.is_salary_visible &&
    profile.expected_salary &&
    top >= profile.expected_salary
  ) {
    score += WEIGHT.salary;
    reasons.push({ type: "salary" });
  }

  // Lowongan dua tingkat di atas level pelamar (misalnya Senior untuk Junior)
  // tidak direkomendasikan walau keahliannya cocok.
  const tooSenior = Boolean(profile.experience_level) && above >= 2;
  reasons.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  return { eligible: skills.length > 0 && !tooSenior, score, reasons };
}

module.exports = { scoreJob, findSkills };
