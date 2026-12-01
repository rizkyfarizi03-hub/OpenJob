const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

const DAY = 86400000;

test("Open to Work: syarat profil, masa aktif 90 hari, pratinjau, dan privasi", async (t) => {
  const sandbox = await createSandbox();
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  t.after(async () => {
    await new Promise((r) => server.close(r));
    await sandbox.close();
  });
  const call = async (path, method = "GET", body, token) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const r = await fetch(base + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    return { code: r.status, body: await r.json() };
  };
  const account = async (name, email, role = "user") => {
    const password = "TestOpenJob123!";
    const reg = await call("/users", "POST", { name, email, password, role });
    assert.equal(reg.code, 201);
    await sandbox.pool.query(
      "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
      [reg.body.data.id],
    );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const pelamar = await account("Nadia Putri Lestari", "nadia.otw@example.com");
  const perekrut = await account(
    "Perekrut OTW",
    "perekrut.otw@example.com",
    "employer",
  );
  const toggle = (enabled, token = pelamar.token) =>
    call("/profile/open-to-work", "PUT", { enabled }, token);
  const profile = async () =>
    (await call("/profile/applicant", "GET", null, pelamar.token)).body.data
      .profile;

  // Harus login, dan hanya untuk akun pelamar.
  assert.equal(
    (await call("/profile/open-to-work", "PUT", { enabled: true })).code,
    401,
  );
  assert.equal((await toggle(true, perekrut.token)).code, 403);
  assert.equal((await toggle("ya")).code, 400);

  // Profil kosong belum bisa diaktifkan; pesan menyebut apa yang kurang.
  const kurang = await toggle(true);
  assert.equal(kurang.code, 400);
  for (const bagian of [
    "judul singkat",
    "kota",
    "level pengalaman",
    "keahlian",
  ])
    assert.match(kurang.body.message, new RegExp(bagian));
  assert.equal((await profile()).open_to_work, false);

  // Lengkapi syarat minimum, lalu aktifkan: berlaku 90 hari.
  const isi = {
    headline: "Analis data junior",
    about: "Dua tahun mengolah data penjualan.",
    city: "Depok",
    experience_level: "junior",
    education_level: "s1",
    major: "Statistika",
    school: "Universitas Contoh",
    skills: ["SQL", "Excel"],
    preferred_job_types: ["full-time"],
    preferred_location_types: ["hybrid"],
    preferred_city: "Jakarta",
    expected_salary: 8000000,
    linkedin_url: "https://www.linkedin.com/in/contoh",
  };
  assert.equal(
    (await call("/profile/applicant", "PUT", isi, pelamar.token)).code,
    200,
  );
  const aktif = await toggle(true);
  assert.equal(aktif.code, 200);
  const until = new Date(aktif.body.data.open_to_work_until).getTime();
  assert.ok(Math.abs(until - (Date.now() + 90 * DAY)) < DAY, "berlaku 90 hari");
  const p = await profile();
  assert.equal(p.open_to_work, true);
  assert.equal(new Date(p.open_to_work_until).getTime(), until);

  // Pratinjau: persis yang akan dilihat perusahaan. Tanpa email, CV, gaji, dan preferensi.
  const preview = await call(
    "/profile/open-to-work/preview",
    "GET",
    null,
    pelamar.token,
  );
  assert.equal(preview.code, 200);
  const card = preview.body.data.candidate;
  assert.equal(card.display_name, "Nadia L.");
  assert.equal(card.headline, "Analis data junior");
  assert.deepEqual(card.skills, ["SQL", "Excel"]);
  const text = JSON.stringify(card);
  for (const rahasia of [
    "nadia.otw@example.com",
    "Nadia Putri Lestari",
    "8000000",
    "preferred_",
    "expected_salary",
    "document",
    "user_id",
  ])
    assert.equal(text.includes(rahasia), false, rahasia);

  // Masa aktif habis: otomatis tidak aktif.
  await sandbox.pool.query(
    "UPDATE applicant_profiles SET open_to_work_until=NOW() - interval '1 day' WHERE user_id=$1",
    [pelamar.id],
  );
  assert.equal((await profile()).open_to_work, false);
  // Diaktifkan lagi: masa aktif dimulai dari sekarang.
  assert.equal((await toggle(true)).code, 200);
  assert.equal((await profile()).open_to_work, true);

  // Syarat dihapus saat aktif: Open to Work ikut mati, dan pelamar diberi tahu.
  const tanpaJudul = await call(
    "/profile/applicant",
    "PUT",
    { ...isi, headline: "" },
    pelamar.token,
  );
  assert.equal(tanpaJudul.code, 200);
  assert.match(tanpaJudul.body.message, /Open to Work dimatikan/);
  assert.equal((await profile()).open_to_work, false);

  // Mematikan sendiri.
  assert.equal(
    (await call("/profile/applicant", "PUT", isi, pelamar.token)).code,
    200,
  );
  assert.equal((await toggle(true)).code, 200);
  const mati = await toggle(false);
  assert.equal(mati.code, 200);
  assert.equal(mati.body.data.open_to_work_until, null);
  assert.equal((await profile()).open_to_work, false);
});
