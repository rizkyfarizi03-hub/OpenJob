// Pembuat isi data contoh: lowongan, riwayat lamaran, dan insert banyak baris sekaligus.
const { randomUUID } = require("crypto");
const { roles, perks } = require("./content");

// Angka acak yang bisa diulang: seed yang sama selalu menghasilkan data yang sama.
function random(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    sample: (list, count) => {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy.slice(0, count);
    },
  };
  return rng;
}

const HOUR = 3600000,
  DAY = 24 * HOUR;
const levelFactor = { entry: 0.75, junior: 1, mid: 1.5, senior: 2.2, lead: 3 };
const experienceLine = {
  entry:
    "Lulusan baru dipersilakan melamar; pengalaman magang atau proyek kampus menjadi nilai tambah.",
  junior: "Pengalaman kerja 1–2 tahun di bidang yang sama.",
  mid: "Pengalaman kerja 3–5 tahun di bidang yang sama.",
  senior:
    "Pengalaman kerja minimal 5 tahun, termasuk menangani proyek yang kompleks.",
  lead: "Pengalaman kerja minimal 7 tahun, termasuk memimpin tim.",
};
const levelTitle = { senior: "Senior ", lead: "Lead " };
const roundSalary = (juta) => Math.round(juta * 4) * 250000;

// Satu lowongan untuk peran dan perusahaan tertentu.
function jobFor(rng, roleKey, company, { level, createdAt } = {}) {
  const role = roles[roleKey];
  level = level || rng.pick(role.levels);
  const factor = levelFactor[level];
  const type =
    role.type ||
    (rng.chance(0.12) && level !== "lead" ? "contract" : "full-time");
  const location =
    company.city === "Jakarta" && rng.chance(0.15)
      ? "remote"
      : rng.pick(role.places);
  const min = roundSalary(role.salary[0] * factor * (0.9 + rng.next() * 0.2));
  const max = Math.max(
    min + 1000000,
    roundSalary(role.salary[1] * factor * (0.9 + rng.next() * 0.2)),
  );
  const bullets = (items) => items.map((item) => "• " + item).join("\n");
  const title =
    (levelTitle[level] && !role.title.includes("Intern")
      ? levelTitle[level]
      : "") + role.title;
  const description = [
    "Tentang peran",
    company.name +
      " adalah " +
      company.industry +
      " di " +
      company.city +
      ". Sebagai " +
      title +
      ", Anda akan " +
      role.pitch +
      ".",
    "",
    "Tanggung jawab",
    bullets(
      rng.sample(role.duties, rng.int(3, Math.min(5, role.duties.length))),
    ),
    "",
    "Kualifikasi",
    bullets([
      experienceLine[level],
      ...rng.sample(role.reqs, rng.int(3, role.reqs.length)),
    ]),
    "",
    "Nilai tambah",
    bullets(rng.sample(role.plus, rng.int(1, role.plus.length))),
    "",
    "Yang kami tawarkan",
    bullets(rng.sample(perks, rng.int(3, 5))),
  ].join("\n");
  return {
    id: "job-" + randomUUID(),
    company_id: company.id,
    category_id: role.category,
    title,
    description,
    job_type: type,
    experience_level: level,
    location_type: location,
    location_city: company.city,
    salary_min: min,
    salary_max: max,
    is_salary_visible: rng.chance(0.75),
    openings: rng.chance(0.7) ? rng.pick([1, 1, 1, 2, 2, 3, 5]) : null,
    status: "open",
    created_at: createdAt || new Date(),
  };
}

// Urutan tahap sampai status akhir; setiap tahap beberapa hari setelah tahap sebelumnya.
const paths = {
  pending: [],
  reviewing: ["reviewing"],
  interview: ["reviewing", "interview"],
  accepted: ["reviewing", "interview", "accepted"],
  rejected: ["reviewing", "rejected"],
  "rejected-late": ["reviewing", "interview", "rejected"],
  withdrawn: ["reviewing"],
};
function timeline(rng, outcome, appliedAt, now = Date.now()) {
  const steps = [];
  let at = appliedAt.getTime();
  for (const status of paths[outcome]) {
    at = Math.min(at + rng.int(20, 96) * HOUR, now - rng.int(1, 6) * HOUR);
    if (at <= appliedAt.getTime()) break;
    steps.push({ status, at: new Date(at) });
  }
  const status = outcome === "rejected-late" ? "rejected" : outcome;
  // Tahap yang tidak sempat terjadi sebelum sekarang membuat status berhenti di tahap terakhir.
  const reached =
    outcome === "withdrawn" || steps.length === paths[outcome].length;
  const finalStatus = reached ? status : steps.at(-1)?.status || "pending";
  const updatedAt =
    outcome === "withdrawn"
      ? new Date(
          Math.min(
            (steps.at(-1)?.at.getTime() || at) + rng.int(12, 48) * HOUR,
            now - HOUR,
          ),
        )
      : steps.at(-1)?.at || appliedAt;
  return { status: finalStatus, steps, updatedAt };
}
const outcomes = [
  ...Array(8).fill("pending"),
  ...Array(5).fill("reviewing"),
  ...Array(3).fill("interview"),
  "accepted",
  "accepted",
  "rejected",
  "rejected",
  "rejected-late",
  "withdrawn",
];

// INSERT banyak baris sekaligus agar seed cepat walau database jauh.
async function insertMany(db, table, columns, rows) {
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200),
      values = [];
    const tuples = part.map((row) => {
      const marks = columns.map((column) => {
        values.push(row[column]);
        return "$" + values.length;
      });
      return "(" + marks.join(",") + ")";
    });
    if (part.length)
      await db.query(
        "INSERT INTO " +
          table +
          "(" +
          columns.join(",") +
          ") VALUES " +
          tuples.join(","),
        values,
      );
  }
}

// Lamaran dan riwayat tahapnya. Email notifikasi tidak dijadwalkan untuk data contoh.
async function insertApplications(db, list) {
  const applications = [],
    history = [];
  for (const a of list) {
    applications.push({
      id: a.id,
      user_id: a.user_id,
      job_id: a.job_id,
      document_id: a.document_id,
      cover_letter: a.cover_letter || "",
      status: a.status,
      created_at: a.created_at,
      updated_at: a.updated_at,
    });
    for (const step of a.steps)
      history.push({
        id: randomUUID(),
        application_id: a.id,
        status: step.status,
        created_at: step.at,
        published_at: step.at,
        notified_at: step.at,
      });
  }
  await insertMany(
    db,
    "applications",
    [
      "id",
      "user_id",
      "job_id",
      "document_id",
      "cover_letter",
      "status",
      "created_at",
      "updated_at",
    ],
    applications,
  );
  await insertMany(
    db,
    "application_status_outbox",
    [
      "id",
      "application_id",
      "status",
      "created_at",
      "published_at",
      "notified_at",
    ],
    history,
  );
}

const coverLetters = [
  "Saya tertarik dengan posisi ini karena sesuai dengan pengalaman saya dan ingin berkembang bersama tim Anda.",
  "Terlampir CV saya. Saya siap mengikuti proses seleksi kapan pun dibutuhkan.",
  "Saya sudah lama mengikuti perkembangan perusahaan Anda dan ingin berkontribusi langsung.",
  "",
  "",
];

module.exports = {
  random,
  jobFor,
  timeline,
  outcomes,
  insertMany,
  insertApplications,
  coverLetters,
  HOUR,
  DAY,
};
