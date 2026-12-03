// Penilaian profil perusahaan: Bahaya, Sedang, atau Tidak ada tanda bahaya.
// Sama seperti lowongan: aturan pasti selalu berjalan, Gemini menambahkan bila
// GEMINI_API_KEY diisi (aturannya di aturan/pemeriksaan-perusahaan.md), dan hasil
// akhir mengambil tingkat tertinggi.
const gemini = require("./gemini");
const { higher } = require("./tingkat");
const lowongan = require("./periksaLowongan");
const { isFreeMail } = require("../verificationRequests");
const pool = () => require("../database");
const scope = () => require("../cacheScope");

// Nama instansi dan perusahaan besar yang sering dicatut penipu.
const INSTITUTION =
  /\b(bumn|persero|kementerian|kemen[a-z]+|pemerintah|dinas|bank indonesia|pertamina|pln|telkom|telkomsel|bca|bri|bni|mandiri|btn|garuda indonesia|kereta api|pegadaian|bulog|angkasa pura|pelindo|polri|tni|cpns|pppk)\b/;
const domainOf = (value) => {
  const text = String(value || "")
    .trim()
    .toLowerCase();
  const host = text.includes("@")
    ? text.split("@").pop()
    : text.replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  // Bandingkan dua bagian terakhir, atau tiga untuk domain seperti .co.id.
  const parts = host.replace(/^www\./, "").split(".");
  const keep = /^(co|or|ac|go|web|my|sch|net|biz)$/.test(parts.at(-2) || "")
    ? 3
    : 2;
  return parts.slice(-keep).join(".");
};

function rules(company) {
  let level = "rendah";
  const reasons = [];
  const add = (ruleLevel, reason) => {
    level = higher(level, ruleLevel);
    if (!reasons.includes(reason)) reasons.push(reason);
  };
  const name = String(company.name || "").toLowerCase();
  const description = String(company.description || "");
  // Kata kunci penipuan di nama atau deskripsi dinilai dengan aturan lowongan.
  const text = lowongan.rules(company.name + "\n" + description);
  for (const reason of text.reasons) add(text.level, reason);
  const free = company.email && isFreeMail(company.email);
  const verified = Boolean(company.email && company.email_verified_at && !free);
  if (INSTITUTION.test(name) && !verified)
    add(
      free ? "tinggi" : "sedang",
      "Nama perusahaan menyerupai instansi atau perusahaan besar, tetapi email resminya belum terverifikasi.",
    );
  if (free)
    add(
      "sedang",
      "Memakai email gratisan, bukan email dengan domain perusahaan.",
    );
  if (
    company.website &&
    company.email &&
    !free &&
    domainOf(company.website) !== domainOf(company.email)
  )
    add("sedang", "Domain email resmi berbeda dengan domain website.");
  if (description.trim().length < 40 && !company.website && !company.email)
    add(
      "sedang",
      "Profil perusahaan sangat minim: tanpa deskripsi, website, maupun email resmi.",
    );
  const flagged = Number(company.flagged_jobs) || 0;
  if (flagged >= 2) add("tinggi", "Beberapa lowongannya terdeteksi berbahaya.");
  else if (flagged === 1)
    add("sedang", "Salah satu lowongannya terdeteksi berbahaya.");
  if (Number(company.report_count) >= 3)
    add("sedang", "Lowongannya dilaporkan oleh beberapa pengguna.");
  return { level, reasons };
}

function ringkasan(company) {
  return [
    "Nama: " + company.name,
    "Lokasi: " + (company.location || "-"),
    "Website: " + (company.website || "-"),
    "Email resmi: " +
      (company.email || "-") +
      (company.email
        ? company.email_verified_at
          ? " (terverifikasi)"
          : " (belum terverifikasi)"
        : ""),
    "Ada logo: " + (company.has_logo ? "ya" : "tidak"),
    "Deskripsi:\n" + (company.description || "-"),
  ].join("\n");
}

async function assess(company) {
  const base = rules(company);
  let ai = null;
  try {
    ai = await gemini.nilai(
      "pemeriksaan-perusahaan",
      "perusahaan",
      ringkasan(company),
      { subject: company.id && "company:" + company.id },
    );
  } catch (e) {
    if (e.code === "AI_THROTTLED") retryLater(company.id, e.retryAfter);
    else console.error("Pemeriksaan AI perusahaan dilewati:", e.message);
  }
  // Tanpa hasil Gemini baru, label Gemini terakhir tetap jadi batas bawah.
  if (!ai) return require("./periksaLowongan").keepPrevious(base, company);
  const reasons = [...base.reasons];
  for (const reason of ai.reasons)
    if (!reasons.includes(reason)) reasons.push(reason);
  return {
    level: higher(base.level, ai.level),
    reasons: reasons.slice(0, 5),
    source: "ai",
  };
}

// Penilaian Gemini yang tertahan batas diulang sekali setelah jatahnya pulih.
const retries = new Map();
function retryLater(companyId, seconds) {
  if (retries.has(companyId)) return;
  const timer = setTimeout(() => {
    retries.delete(companyId);
    schedule(companyId);
  }, seconds * 1000);
  timer.unref?.();
  retries.set(companyId, timer);
}

async function check(companyId) {
  const { rows } = await pool().query(
    `SELECT c.id, c.owner_id, c.risk_level AS previous_level, c.risk_reasons AS previous_reasons,
       c.risk_source AS previous_source, c.name, c.location, c.description, c.website, c.email,
       c.email_verified_at, c.logo_updated_at IS NOT NULL AS has_logo,
       (SELECT COUNT(*)::int FROM jobs j WHERE j.company_id=c.id AND j.risk_level='tinggi') AS flagged_jobs,
       -- Dihitung per pelapor, supaya satu akun yang melaporkan banyak lowongan tetap dihitung satu.
       (SELECT COUNT(DISTINCT r.user_id)::int FROM job_reports r JOIN jobs j ON j.id=r.job_id
         WHERE j.company_id=c.id AND r.dismissed_at IS NULL) AS report_count
     FROM companies c WHERE c.id=$1`,
    [companyId],
  );
  if (!rows.length) return null;
  const company = rows[0];
  const result = await assess(company);
  await pool().query(
    "UPDATE companies SET risk_level=$1, risk_reasons=$2, risk_source=$3, risk_checked_at=NOW() WHERE id=$4",
    [result.level, JSON.stringify(result.reasons), result.source, company.id],
  );
  await scope().companyChanged(company.id, company.owner_id);
  // Penilaian lowongan memakai label Bahaya perusahaan, jadi lowongan aktifnya dinilai
  // ulang saat perusahaan masuk atau keluar dari Bahaya. Hanya saat berubah, supaya
  // pemeriksaan lowongan dan perusahaan tidak saling memicu tanpa henti.
  if ((company.previous_level === "tinggi") !== (result.level === "tinggi")) {
    const jobs = await pool().query(
      "SELECT id FROM jobs WHERE company_id=$1 AND status='open'",
      [company.id],
    );
    for (const job of jobs.rows)
      await require("./periksaLowongan").schedule(job.id);
  }
  return result;
}

// Berjalan di belakang layar; kegagalan hanya dicatat.
function schedule(companyId) {
  return check(companyId).catch((e) =>
    console.error("Pemeriksaan perusahaan gagal:", e.message),
  );
}

module.exports = { rules, assess, check, schedule, domainOf };
