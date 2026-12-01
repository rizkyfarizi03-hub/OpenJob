const { test } = require("node:test");
const assert = require("node:assert/strict");
const { scoreJob, findSkills } = require("../src/recommend");

const profile = {
  skills: ["SQL", "Python", "Node.js", "C++"],
  experience_level: "junior",
  city: "Depok",
  preferred_city: "Jakarta",
  preferred_job_types: ["full-time"],
  preferred_location_types: [],
  expected_salary: 7000000,
};
const job = (over = {}) => ({
  title: "Analis Data",
  description: "Mengolah data penjualan dengan SQL dan Python.",
  experience_level: "junior",
  job_type: "full-time",
  location_type: "on-site",
  location_city: "Jakarta Selatan",
  is_salary_visible: true,
  salary_min: 6000000,
  salary_max: 8000000,
  ...over,
});
const types = (r) => r.reasons.map((x) => x.type);

test("keahlian dicari sebagai kata utuh, tanpa beda huruf besar-kecil", () => {
  assert.deepEqual(
    findSkills(profile.skills, "Paham sql, PYTHON, node.js, dan c++."),
    ["SQL", "Python", "Node.js", "C++"],
  );
  // "MySQL" tidak dihitung sebagai "SQL", "Pythonic" bukan "Python".
  assert.deepEqual(findSkills(profile.skills, "MySQL dan gaya Pythonic"), []);
});

test("lowongan yang cocok mendapat skor dan semua alasannya", () => {
  const r = scoreJob(profile, job());
  assert.equal(r.eligible, true);
  assert.deepEqual(types(r), ["skills", "level", "city", "salary", "job_type"]);
  assert.deepEqual(r.reasons[0].skills, ["SQL", "Python"]);
  assert.equal(r.reasons[2].city, "Jakarta Selatan");
  assert.ok(r.score > 0);
});

test("tanpa satu pun keahlian yang cocok, lowongan tidak direkomendasikan", () => {
  const r = scoreJob(profile, job({ description: "Desain grafis Figma." }));
  assert.equal(r.eligible, false);
});

test("lebih banyak keahlian cocok berarti skor lebih tinggi", () => {
  const satu = scoreJob(profile, job({ description: "Pakai SQL." }));
  const dua = scoreJob(profile, job());
  assert.ok(dua.score > satu.score);
});

test("level berbeda satu tingkat dapat setengah, lebih jauh tidak dapat", () => {
  const sama = scoreJob(profile, job()).score;
  const dekat = scoreJob(profile, job({ experience_level: "mid" }));
  const jauh = scoreJob(profile, job({ experience_level: "lead" }));
  assert.ok(sama > dekat.score && dekat.score > jauh.score);
  assert.ok(!types(dekat).includes("level"));
});

test("remote selalu cocok lokasinya; kota lain di luar preferensi tidak", () => {
  assert.ok(
    types(scoreJob(profile, job({ location_type: "remote" }))).includes(
      "remote",
    ),
  );
  const lain = scoreJob(profile, job({ location_city: "Surabaya" }));
  assert.ok(!types(lain).includes("city"));
  // Kota profil juga dihitung, bukan hanya kota preferensi.
  assert.ok(
    types(scoreJob(profile, job({ location_city: "Depok" }))).includes("city"),
  );
});

test("gaji tersembunyi tidak pernah dipakai, walau angkanya ada", () => {
  const hidden = scoreJob(
    profile,
    job({ is_salary_visible: false, salary_min: 9000000, salary_max: 9500000 }),
  );
  const visible = scoreJob(
    profile,
    job({ salary_min: 9000000, salary_max: 9500000 }),
  );
  assert.ok(!types(hidden).includes("salary"));
  assert.ok(types(visible).includes("salary"));
  assert.ok(visible.score > hidden.score);
  // Gaji di bawah harapan tidak menambah skor.
  assert.ok(
    !types(scoreJob(profile, job({ salary_max: 5000000 }))).includes("salary"),
  );
});

test("preferensi tipe kerja dan tipe lokasi menambah skor", () => {
  const magang = scoreJob(profile, job({ job_type: "internship" }));
  assert.ok(!types(magang).includes("job_type"));
  const hybrid = scoreJob(
    { ...profile, preferred_location_types: ["hybrid"] },
    job({ location_type: "hybrid", location_city: "Bandung" }),
  );
  assert.ok(types(hybrid).includes("location_type"));
});

test("lowongan dua tingkat atau lebih di atas level pelamar tidak direkomendasikan", () => {
  assert.equal(
    scoreJob(profile, job({ experience_level: "senior" })).eligible,
    false,
  );
  assert.equal(
    scoreJob(profile, job({ experience_level: "mid" })).eligible,
    true,
  );
  // Di bawah level tetap boleh, dan tanpa level profil tidak ada batas.
  assert.equal(
    scoreJob(profile, job({ experience_level: "entry" })).eligible,
    true,
  );
  const tanpaLevel = { ...profile, experience_level: "" };
  assert.equal(
    scoreJob(tanpaLevel, job({ experience_level: "lead" })).eligible,
    true,
  );
});

test("alasan diurutkan dari yang paling kuat", () => {
  const r = scoreJob(
    { ...profile, preferred_location_types: ["on-site"] },
    job(),
  );
  assert.deepEqual(types(r), [
    "skills",
    "level",
    "city",
    "salary",
    "job_type",
    "location_type",
  ]);
});
