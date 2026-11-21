// Data contoh: 26 perusahaan, sekitar 90 lowongan, 30 pelamar dengan CV, dan lamaran
// di berbagai tahap. Dipakai oleh demo lokal, pengujian, dan demo online.
const { randomUUID } = require("crypto");
const bcrypt = require("bcrypt");
const { companies, roles, applicants, recruiters } = require("./content");
const { logoPng, cvPdf } = require("./assets");
const store = require("../documentStore");
const B = require("./build");
const perusahaan = require("../ai/periksaPerusahaan");

// Sembilan lowongan awal tetap memakai ID lama karena dirujuk oleh pengujian.
const original = [
  ["studio-ruang", "product-designer", "mid"],
  ["nusa-digital", "frontend-developer", "junior"],
  ["akar-karya", "digital-marketing", "mid"],
  ["orbit-labs", "backend-developer", "senior"],
  ["akar-karya", "finance-associate", "junior"],
  ["nusa-digital", "customer-success", "entry"],
  ["orbit-labs", "business-ops-intern", "entry"],
  ["studio-ruang", "brand-designer", "mid"],
  ["orbit-labs", "software-engineer", "mid"],
];
// Empat perusahaan awal hanya memuat sembilan lowongan awal di atas.
const originalCompanies = new Set([
  "studio-ruang",
  "nusa-digital",
  "akar-karya",
  "orbit-labs",
]);
// Satu akun hanya mengelola satu perusahaan; akun contoh perekrut memegang Orbit Labs.
const ownedByDemo = new Set(["orbit-labs"]);

function cvFor(rng, [name, city, roleKey]) {
  const role = roles[roleKey];
  const years = rng.int(1, 6);
  return {
    name,
    city,
    years,
    headline: role.title,
    summary:
      role.title +
      " dengan pengalaman " +
      years +
      " tahun. Terbiasa " +
      role.pitch +
      " dan bekerja sama dengan tim lintas fungsi.",
    skills: rng.sample(
      role.reqs.map((r) => r.replace(/\.$/, "")),
      3,
    ),
    experience: [
      [
        role.title,
        "Perusahaan contoh",
        2026 - years + "-sekarang",
        rng.pick(role.duties),
      ],
      [
        "Magang " + role.title,
        "Perusahaan contoh lain",
        2026 - years - 1 + "",
        rng.pick(role.duties),
      ],
    ],
  };
}

// Profil akun contoh pelamar (Nadia Putri).
const demoApplicantProfile = {
  user_id: "demo-applicant",
  headline: "Analis data junior, lulusan Statistika",
  about:
    "Dua tahun mengolah data penjualan dan membuat laporan mingguan. Sedang mencari posisi analis data atau business intelligence di Jakarta atau kerja hybrid.",
  city: "Depok",
  experience_level: "junior",
  education_level: "s1",
  major: "Statistika",
  school: "Universitas Contoh Nusantara",
  skills: JSON.stringify(["SQL", "Excel", "Python", "Looker Studio"]),
  preferred_job_types: JSON.stringify(["full-time"]),
  preferred_location_types: JSON.stringify(["hybrid", "on-site"]),
  preferred_city: "Jakarta",
  expected_salary: 8000000,
  linkedin_url: "",
  github_url: "",
  portfolio_url: "",
};
const demoApplicantExperiences = [
  {
    id: "7d0e2c7a-1f4b-4f0a-9a52-000000000001",
    user_id: "demo-applicant",
    title: "Staf Analis Data",
    company: "PT Contoh Ritel Sejahtera",
    start_month: "2024-08-01",
    end_month: null,
    is_current: true,
    description:
      "Menyusun dasbor penjualan harian dan laporan mingguan untuk tim pemasaran.",
  },
  {
    id: "7d0e2c7a-1f4b-4f0a-9a52-000000000002",
    user_id: "demo-applicant",
    title: "Magang Data",
    company: "PT Contoh Logistik",
    start_month: "2023-09-01",
    end_month: "2024-02-01",
    is_current: false,
    description: "Membersihkan data pengiriman dan membantu membuat laporan.",
  },
];
const LEVELS = ["junior", "junior", "mid", "mid", "mid", "senior"];
function sampleProfile(userId, cv, [, city], i) {
  return {
    user_id: userId,
    headline: cv.headline,
    about: cv.summary,
    city,
    experience_level: LEVELS[Math.min(cv.years - 1, 5)],
    education_level: ["sma", "d3", "s1", "s1", "s1"][i % 5],
    major: "",
    school: "",
    // Batas keahlian sama dengan formulir: maksimal 40 karakter per keahlian.
    skills: JSON.stringify(cv.skills.filter((k) => k.length <= 40)),
    preferred_job_types: JSON.stringify(["full-time"]),
    preferred_location_types: JSON.stringify([]),
    preferred_city: city,
    expected_salary: null,
    linkedin_url: "",
    github_url: "",
    portfolio_url: "",
  };
}
function sampleExperiences(userId, cv, i) {
  const start = 2026 - cv.years;
  const pad = (n) => String(n).padStart(4, "0");
  return [
    {
      id: "7d0e2c7a-1f4b-4f0a-9a52-1" + pad(i) + "0000001",
      user_id: userId,
      title: cv.headline,
      company: "Perusahaan contoh",
      start_month: start + "-03-01",
      end_month: null,
      is_current: true,
      description: cv.experience[0][3],
    },
    {
      id: "7d0e2c7a-1f4b-4f0a-9a52-1" + pad(i) + "0000002",
      user_id: userId,
      title: cv.headline,
      company: "Perusahaan contoh lain",
      start_month: start - 1 + "-03-01",
      end_month: start + "-01-01",
      is_current: false,
      description: cv.experience[1][3],
    },
  ];
}

module.exports = async function seedDemo(db, { now = Date.now() } = {}) {
  const rng = B.random(20261114);
  const ago = (ms) => new Date(now - ms);
  const demoHash = await bcrypt.hash("DemoOpenJob123!", 10);
  // Akun contoh lain tidak dimaksudkan untuk login; password-nya acak dan tidak disimpan.
  const lockedHash = await bcrypt.hash(randomUUID(), 10);

  const users = [
    {
      id: "demo-applicant",
      name: "Nadia Putri",
      email: "pelamar@example.com",
      password_hash: demoHash,
      role: "user",
      created_at: ago(90 * B.DAY),
      email_verified_at: ago(90 * B.DAY),
    },
    {
      id: "demo-employer",
      name: "Arif Pratama",
      email: "perekrut@example.com",
      password_hash: demoHash,
      role: "employer",
      created_at: ago(120 * B.DAY),
      email_verified_at: ago(120 * B.DAY),
    },
    // Di situs asli, admin ditentukan lewat ADMIN_EMAILS; demo menyetelnya ke akun ini.
    {
      id: "demo-admin",
      name: "Admin OpenJob",
      email: "admin@example.com",
      password_hash: demoHash,
      role: "admin",
      created_at: ago(150 * B.DAY),
      email_verified_at: ago(150 * B.DAY),
    },
  ];
  const company = new Map();
  const companyRows = [],
    logoRows = [];
  companies.forEach(
    ([id, name, city, industry, description, logo, roleKeys], i) => {
      const owner = ownedByDemo.has(id)
        ? "demo-employer"
        : "seed-recruiter-" + id;
      if (!ownedByDemo.has(id)) {
        const person = recruiters[i % recruiters.length];
        users.push({
          id: owner,
          name: person,
          email: "hr." + id + "@example.com",
          password_hash: lockedHash,
          role: "employer",
          created_at: ago(rng.int(100, 300) * B.DAY),
          email_verified_at: ago(100 * B.DAY),
        });
      }
      const createdAt = ago(rng.int(60, 200) * B.DAY);
      companyRows.push({
        id,
        name,
        location: city,
        description,
        owner_id: owner,
        created_at: createdAt,
        logo_updated_at: logo ? createdAt : null,
        // Perusahaan contoh berlogo punya situs dan email resmi terverifikasi (domain fiktif).
        website: logo ? "https://" + id + ".example" : null,
        email: logo ? "karier@" + id + ".example" : null,
        email_verified_at: logo ? createdAt : null,
      });
      // Perusahaan contoh langsung diberi hasil penilaian aturan.
      const row = companyRows.at(-1);
      const nilai = perusahaan.rules(row);
      row.risk_level = nilai.level;
      row.risk_reasons = JSON.stringify(nilai.reasons);
      row.risk_source = "aturan";
      row.risk_checked_at = createdAt;
      if (logo)
        logoRows.push({
          company_id: id,
          mime_type: "image/png",
          data: logoPng(logo),
        });
      company.set(id, { id, name, city, industry, owner, roleKeys });
    },
  );

  const jobs = [];
  original.forEach(([companyId, roleKey, level], i) => {
    const job = B.jobFor(rng, roleKey, company.get(companyId), {
      level,
      createdAt: ago((i * 7 + rng.int(1, 6)) * B.HOUR),
    });
    jobs.push({
      ...job,
      id: "demo-job-" + (i + 1),
      is_salary_visible: true,
      owner_id: company.get(companyId).owner,
    });
  });
  for (const c of company.values()) {
    if (originalCompanies.has(c.id)) continue;
    for (const roleKey of rng.sample(c.roleKeys, rng.int(2, 5))) {
      // Lebih banyak lowongan baru daripada lama, seperti situs lowongan sungguhan.
      const age = rng.next() ** 1.7 * 42 * B.DAY + rng.int(1, 20) * B.HOUR;
      const job = B.jobFor(rng, roleKey, c, { createdAt: ago(age) });
      if (age > 18 * B.DAY && rng.chance(0.25)) job.status = "close";
      jobs.push({ ...job, owner_id: c.owner });
    }
  }

  // Lowongan contoh langsung diberi hasil pemeriksaan aturan kata kunci.
  const { rules } = require("../ai/periksaLowongan");
  for (const job of jobs) {
    const result = rules(job.title + "\n" + job.description);
    job.risk_level = result.level;
    job.risk_reasons = JSON.stringify(result.reasons);
    job.risk_source = "aturan";
    job.risk_checked_at = job.created_at;
  }

  const documents = [],
    files = [],
    applicantIds = [],
    profileRows = [demoApplicantProfile],
    experienceRows = [...demoApplicantExperiences];
  for (const [i, person] of applicants.entries()) {
    const id = "seed-applicant-" + (i + 1);
    const createdAt = ago(rng.int(20, 120) * B.DAY);
    users.push({
      id,
      name: person[0],
      email: person[0].toLowerCase().replace(/[^a-z]+/g, ".") + "@example.com",
      password_hash: lockedHash,
      role: "user",
      created_at: createdAt,
      email_verified_at: createdAt,
    });
    const cv = cvFor(rng, person);
    const pdf = await cvPdf(cv);
    // Profil pelamar contoh diambil dari isi CV yang sama, tanpa angka acak tambahan.
    profileRows.push(sampleProfile(id, cv, person, i));
    experienceRows.push(...sampleExperiences(id, cv, i));
    const filename = randomUUID() + ".pdf";
    documents.push({
      id: "seed-cv-" + (i + 1),
      user_id: id,
      filename,
      original_name: "CV-" + person[0].replace(/\s+/g, "-") + ".pdf",
      mime_type: "application/pdf",
      size: pdf.length,
      created_at: createdAt,
    });
    files.push([filename, pdf]);
    applicantIds.push({
      id,
      document_id: "seed-cv-" + (i + 1),
      category: roles[person[2]].category,
    });
  }

  const applications = [];
  for (const person of applicantIds) {
    const related = jobs.filter((j) => j.category_id === person.category);
    const chosen = new Set();
    for (let k = rng.int(2, 6); k > 0; k--) {
      const job =
        rng.chance(0.75) && related.length ? rng.pick(related) : rng.pick(jobs);
      // demo-job-1 sampai 3 dipakai pengujian untuk lamaran baru, jadi dibiarkan bebas.
      if (chosen.has(job.id) || /^demo-job-[123]$/.test(job.id)) continue;
      chosen.add(job.id);
      const latest = Math.min(
        now - B.HOUR,
        job.created_at.getTime() + 20 * B.DAY,
      );
      const appliedAt = new Date(
        job.created_at.getTime() +
          rng.next() * (latest - job.created_at.getTime()),
      );
      let outcome = rng.pick(B.outcomes);
      if (job.status === "close" && outcome === "pending") outcome = "rejected";
      const t = B.timeline(rng, outcome, appliedAt, now);
      applications.push({
        id: "seed-app-" + (applications.length + 1),
        user_id: person.id,
        job_id: job.id,
        document_id: person.document_id,
        cover_letter: rng.pick(B.coverLetters),
        created_at: appliedAt,
        updated_at: t.updatedAt,
        status: t.status,
        steps: t.steps,
      });
    }
  }

  await B.insertMany(
    db,
    "users",
    [
      "id",
      "name",
      "email",
      "password_hash",
      "role",
      "created_at",
      "email_verified_at",
    ],
    users,
  );
  await B.insertMany(
    db,
    "companies",
    [
      "id",
      "name",
      "location",
      "description",
      "owner_id",
      "created_at",
      "logo_updated_at",
      "website",
      "email",
      "email_verified_at",
      "risk_level",
      "risk_reasons",
      "risk_source",
      "risk_checked_at",
    ],
    companyRows,
  );
  await B.insertMany(
    db,
    "company_logos",
    ["company_id", "mime_type", "data"],
    logoRows,
  );
  await B.insertMany(
    db,
    "jobs",
    [
      "id",
      "owner_id",
      "company_id",
      "category_id",
      "title",
      "description",
      "job_type",
      "experience_level",
      "location_type",
      "location_city",
      "salary_min",
      "salary_max",
      "is_salary_visible",
      "status",
      "created_at",
      "openings",
      "risk_level",
      "risk_reasons",
      "risk_source",
      "risk_checked_at",
    ],
    jobs,
  );
  await B.insertMany(
    db,
    "documents",
    [
      "id",
      "user_id",
      "filename",
      "original_name",
      "mime_type",
      "size",
      "created_at",
    ],
    documents,
  );
  for (const [filename, pdf] of files) await store.write(db, filename, pdf);
  await B.insertMany(
    db,
    "applicant_profiles",
    Object.keys(demoApplicantProfile),
    profileRows,
  );
  await B.insertMany(
    db,
    "applicant_experiences",
    Object.keys(demoApplicantExperiences[0]),
    experienceRows,
  );
  await B.insertApplications(db, applications);
  return {
    users: users.length,
    companies: companyRows.length,
    jobs: jobs.length,
    applications: applications.length,
  };
};
