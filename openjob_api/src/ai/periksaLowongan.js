// Pemeriksaan lowongan mencurigakan.
// Lapisan 1: aturan kata kunci bahasa Indonesia, selalu berjalan dan tidak bisa
// dipengaruhi isi lowongan. Lapisan 2: Gemini (aturan di aturan/pemeriksaan-lowongan.md),
// hanya bila GEMINI_API_KEY diisi. Hasil akhir mengambil tingkat tertinggi dari keduanya.
const gemini = require("./gemini");
const { higher } = require("./tingkat");
// database dan cacheScope dimuat saat dipakai, supaya modul ini bisa diuji
// sebelum database sandbox disiapkan.
const pool = () => require("../database");
const scope = () => require("../cacheScope");

// Jenis biaya yang biasa dipakai untuk memeras pelamar.
const FEES =
  "pendaftaran|pelatihan|training|administrasi|seragam|medical|medis|tes|ujian|psikotes|akomodasi|pembuatan|aktivasi|visa|pengurusan|keberangkatan";

// [tingkat, alasan, pola]. Pola dicocokkan ke teks huruf kecil.
const RULES = [
  [
    "tinggi",
    "Berkaitan dengan judi online, yang ilegal di Indonesia.",
    /\b(judol|judi|togel|gacor|kasino|casino)\b|slot (online|gacor)|situs slot|admin slot|bandar (judi|togel|bola)/,
  ],
  [
    "tinggi",
    "Meminta pelamar membayar biaya (pendaftaran, pelatihan, seragam, tes, atau sejenisnya).",
    new RegExp(
      `biaya\\s+(${FEES})|pelatihan berbayar|psikotes (online )?berbayar`,
    ),
  ],
  [
    "tinggi",
    "Meminta transfer uang, deposit, atau dana jaminan ke pihak rekrutmen.",
    /\b(transfer|setor|menyetor|kirim(kan)?|membayar|bayar)\b.{0,50}\b(rekening|panitia|koordinator|deposit|jaminan|pulsa|komitmen)\b|\bdeposit\b|dana (komitmen|jaminan|pembinaan)|uang (jaminan|komitmen|seragam|pendaftaran|pembinaan)|kirim pulsa/,
  ],
  [
    "tinggi",
    "Meminta pelamar menalangi pembelian atau membeli paket produk.",
    /menalangi|membeli paket|beli paket (produk|awal)|pembelian produk terlebih dahulu/,
  ],
  [
    "tinggi",
    "Meminta foto KTP atau selfie bersama KTP sejak awal proses.",
    /selfie\s+(sambil\s+)?(memegang|dengan|bersama)\s+ktp|foto ktp.{0,40}(rekening|selfie)/,
  ],
  [
    "sedang",
    "Menjanjikan penghasilan besar untuk pekerjaan yang sangat mudah.",
    /(gaji|penghasilan|komisi|dibayar)\s.{0,30}(per hari|sehari|puluhan juta|jutaan)|like dan subscribe|kerja (hanya )?\d+ jam sehari/,
  ],
  [
    "sedang",
    "Menawarkan proses instan tanpa seleksi.",
    /tanpa (tes|seleksi|interview|wawancara)|langsung (kerja|berangkat)|proses cepat/,
  ],
  [
    "sedang",
    "Mengajak merekrut orang lain atau bergabung ke grup untuk mendapat bonus.",
    /ajak teman|rekrut (teman|orang)|downline|grup telegram/,
  ],
  [
    "sedang",
    "Tawaran kerja luar negeri. Pastikan penyalurnya terdaftar resmi di BP2MI.",
    /(kerja|bekerja|penempatan|berangkat)\s+(di|ke)\s+luar negeri|lowongan (kerja )?luar negeri|\b(kamboja|myanmar|laos)\b|kapal pesiar/,
  ],
  [
    "sedang",
    "Mengarahkan pelamar ke Telegram, tautan pendek, atau formulir di luar situs.",
    /t\.me\/|\btelegram\b|bit\.ly|s\.id\/|linktr\.ee|forms\.gle|tinyurl\.com/,
  ],
  [
    "sedang",
    "Meminta data pribadi berlebihan di awal proses (foto badan, nomor rekening, atau dokumen keluarga).",
    /foto (seluruh|full|setengah) badan|nomor rekening|kartu keluarga|data diri lengkap|\bkk\b.{0,20}\bktp\b|\bktp\b.{0,20}\bkk\b/,
  ],
];
// Hanya frasa penyangkalannya yang dihapus, misalnya "TIDAK DIPUNGUT BIAYA apa pun"
// atau "gratis biaya pelatihan dan seragam". Sisa kalimat tetap diperiksa, supaya
// "tanpa biaya pendaftaran, cukup setor deposit" tetap terdeteksi.
const FEE_LIST = `(\\s*(,|dan|maupun|atau|serta)\\s*(biaya\\s+)?(${FEES})\\b)*`;
const NEGATION = new RegExp(
  `\\b(tidak|tanpa|bebas|tak)\\s+((dipungut|dikenakan|ada|memungut|meminta)\\s+)?(biaya|bayaran|pungutan)(\\s+(apa\\s*pun|sepeser(\\s+pun)?))?(\\s+(${FEES})\\b)?${FEE_LIST}` +
    `|\\bgratis(\\s+biaya)?(\\s+(${FEES})\\b)?${FEE_LIST}`,
  "g",
);

// Potongan kalimat asli di sekitar posisi [start, end), maksimal ±60 karakter,
// dipotong di batas kalimat atau kata supaya mudah dibaca perekrut.
const CONTEXT = 60;
function excerpt(original, start, end) {
  let from = Math.max(0, start - CONTEXT);
  let to = Math.min(original.length, end + CONTEXT);
  const head = original.slice(from, start);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("\n"));
  let prefix = "";
  if (stop >= 0) from += stop + 1;
  else if (from > 0) {
    from += Math.max(0, head.indexOf(" ") + 1);
    prefix = "…";
  }
  const tail = original.slice(end, to);
  // Titik di dalam angka (Rp150.000, 08.00) bukan akhir kalimat.
  const next = tail.search(/[.!?](\s|$)|\n/);
  let suffix = "";
  if (next >= 0) to = end + next + 1;
  else if (to < original.length) {
    const space = tail.lastIndexOf(" ");
    if (space > 0) to = end + space;
    suffix = "…";
  }
  return prefix + original.slice(from, to).trim() + suffix;
}

// matches berisi aturan yang terpicu beserta potongan kalimatnya, untuk
// pratinjau sebelum lowongan terbit.
function rules(text) {
  const original = String(text);
  // Frasa penyangkalan diganti spasi sepanjang aslinya, supaya posisi temuan
  // tetap sama dengan teks asli.
  const clean = original
    .toLowerCase()
    .replace(NEGATION, (m) => " ".repeat(m.length));
  let level = "rendah";
  const reasons = [];
  const matches = [];
  for (const [ruleLevel, reason, pattern] of RULES) {
    const found = pattern.exec(clean);
    if (!found) continue;
    level = higher(level, ruleLevel);
    reasons.push(reason);
    matches.push({
      level: ruleLevel,
      reason,
      excerpt: excerpt(original, found.index, found.index + found[0].length),
    });
  }
  return { level, reasons, matches };
}

// Aturan dari isian lowongan, bukan dari kata kunci.
function fieldRules(job) {
  let level = "rendah";
  const reasons = [];
  const add = (ruleLevel, reason) => {
    level = higher(level, ruleLevel);
    reasons.push(reason);
  };
  if (String(job.description || "").trim().length < 80)
    add(
      "sedang",
      "Deskripsi sangat singkat dan tidak menjelaskan pekerjaan maupun syaratnya.",
    );
  if (job.experience_level === "entry" && Number(job.salary_max) >= 30000000)
    add("sedang", "Gaji sangat tinggi untuk posisi tanpa pengalaman.");
  if (Number(job.report_count) >= 3)
    add("sedang", "Dilaporkan oleh beberapa pengguna.");
  if (job.company_risk_level === "tinggi")
    add("sedang", "Perusahaan pemasang lowongan ini berlabel Bahaya.");
  return { level, reasons };
}

// Hasil aturan, dengan label Gemini terakhir sebagai batas bawah bila ada.
function keepPrevious(base, row) {
  if (row.previous_source !== "ai" || row.previous_level === "rendah")
    return { ...base, source: "aturan" };
  const reasons = [...base.reasons];
  for (const reason of row.previous_reasons || [])
    if (!reasons.includes(reason)) reasons.push(reason);
  return {
    level: higher(base.level, row.previous_level),
    reasons: reasons.slice(0, 5),
    source: "ai",
  };
}

// Penilaian Gemini yang tertahan batas diulang sekali setelah jatahnya pulih.
const retries = new Map();
function retryLater(jobId, seconds) {
  if (retries.has(jobId)) return;
  const timer = setTimeout(() => {
    retries.delete(jobId);
    schedule(jobId);
  }, seconds * 1000);
  timer.unref?.();
  retries.set(jobId, timer);
}

function ringkasan(job) {
  return [
    "Judul: " + job.title,
    "Perusahaan: " + (job.company_name || "-"),
    "Profil perusahaan: " + (job.company_description || "-"),
    "Ada logo: " + (job.has_logo ? "ya" : "tidak"),
    "Lokasi kerja: " + job.location_type,
    "Deskripsi:\n" + job.description,
  ].join("\n");
}

// Menilai satu lowongan. Gagal memanggil Gemini tidak membatalkan hasil aturan.
// useAi=false hanya memakai aturan (cepat, dipakai langsung saat lowongan disimpan).
// Bila Gemini tidak dipakai, label Gemini sebelumnya (previous_*) tetap jadi batas
// bawah, supaya label Bahaya tidak bisa dihapus dengan menghabiskan jatah Gemini.
async function assess(job, { useAi = true } = {}) {
  const text = rules(job.title + "\n" + job.description);
  const fields = fieldRules(job);
  const base = {
    level: higher(text.level, fields.level),
    reasons: [...text.reasons, ...fields.reasons],
  };
  let ai = null;
  if (useAi)
    try {
      ai = await gemini.nilai(
        "pemeriksaan-lowongan",
        "lowongan",
        ringkasan(job),
        {
          subject: job.id && "job:" + job.id,
        },
      );
    } catch (e) {
      if (e.code === "AI_THROTTLED") retryLater(job.id, e.retryAfter);
      else console.error("Pemeriksaan AI dilewati:", e.message);
    }
  if (!ai) return keepPrevious(base, job);
  const reasons = [...base.reasons];
  for (const reason of ai.reasons)
    if (!reasons.includes(reason)) reasons.push(reason);
  return {
    level: higher(base.level, ai.level),
    reasons: reasons.slice(0, 5),
    source: "ai",
  };
}

async function check(jobId, { useAi = true } = {}) {
  const { rows } = await pool().query(
    `SELECT j.id, j.owner_id, j.title, j.description, j.location_type,
       j.experience_level, j.salary_max, j.risk_level AS previous_level,
       j.risk_reasons AS previous_reasons, j.risk_source AS previous_source,
       c.name AS company_name, c.description AS company_description,
       c.logo_updated_at IS NOT NULL AS has_logo, c.id AS company_id,
       c.risk_level AS company_risk_level,
       (SELECT COUNT(*)::int FROM job_reports r WHERE r.job_id=j.id AND r.dismissed_at IS NULL) AS report_count
     FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=$1`,
    [jobId],
  );
  if (!rows.length) return null;
  const job = rows[0];
  const result = await assess(job, { useAi });
  // Hanya disimpan bila isi lowongan belum diubah lagi selama pemeriksaan berjalan.
  await pool().query(
    `UPDATE jobs SET risk_level=$1, risk_reasons=$2, risk_source=$3, risk_checked_at=NOW()
     WHERE id=$4 AND title=$5 AND description=$6`,
    [
      result.level,
      JSON.stringify(result.reasons),
      result.source,
      job.id,
      job.title,
      job.description,
    ],
  );
  await scope().jobChanged(job.id, job.owner_id);
  // Hasil lowongan ikut menentukan penilaian perusahaannya (pada pemeriksaan
  // lengkap saja, supaya menyimpan lowongan tidak menunggu penilaian perusahaan).
  if (useAi) await require("./periksaPerusahaan").schedule(job.company_id);
  return result;
}

// Berjalan di belakang layar setelah respons dikirim; kegagalan hanya dicatat.
function schedule(jobId) {
  return check(jobId).catch((e) =>
    console.error("Pemeriksaan lowongan gagal:", e.message),
  );
}

module.exports = {
  rules,
  fieldRules,
  assess,
  keepPrevious,
  check,
  schedule,
  RULES,
};
