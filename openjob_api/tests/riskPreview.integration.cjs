const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("rules() menunjukkan potongan kalimat asli yang memicu", () => {
  const { rules } = require("../src/ai/periksaLowongan");
  const text =
    "Kami mencari staf gudang yang teliti. Sebelum mulai, peserta wajib membayar Biaya Pendaftaran Rp150.000 ke panitia. Jam kerja 08.00 sampai 17.00.";
  const r = rules(text);
  assert.equal(r.level, "tinggi");
  const fee = r.matches.find((m) => /membayar biaya/i.test(m.reason));
  assert.ok(fee, JSON.stringify(r.matches));
  assert.equal(fee.level, "tinggi");
  // Potongan diambil dari teks asli, dengan huruf besar-kecil aslinya.
  assert.match(fee.excerpt, /Biaya Pendaftaran Rp150\.000/);
  assert.ok(fee.excerpt.length <= 140);
  // Kalimat yang menyangkal biaya tidak pernah ditunjukkan sebagai pemicu.
  const aman = rules(
    "Seluruh proses TIDAK DIPUNGUT BIAYA pendaftaran apa pun. Jam kerja 08.00.",
  );
  assert.equal(aman.level, "rendah");
  assert.deepEqual(aman.matches, []);
  // Hasil lama tetap sama: tingkat dan daftar alasan.
  assert.ok(r.reasons.includes(fee.reason));
});

test("POST /api/jobs/risk-preview: pratinjau label untuk perekrut", async (t) => {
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
  const account = async (name, role) => {
    const email = name.toLowerCase() + "@example.com",
      password = "TestOpenJob123!";
    const reg = await call("/users", "POST", { name, email, password, role });
    await sandbox.pool.query(
      "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
      [reg.body.data.id],
    );
    return (await call("/authentications", "POST", { email, password })).body
      .data.accessToken;
  };
  const perekrut = await account("PratinjauPerekrut", "employer");
  const pelamar = await account("PratinjauPelamar", "user");
  const preview = (body, token = perekrut) =>
    call("/jobs/risk-preview", "POST", body, token);

  assert.equal((await call("/jobs/risk-preview", "POST", {})).code, 401);
  assert.equal((await preview({ title: "x" }, pelamar)).code, 403);
  assert.equal(
    (await preview({ title: "x", description: "y".repeat(20001) })).code,
    400,
  );

  const bahaya = await preview({
    title: "Staf Gudang",
    description:
      "Kami mencari staf gudang yang teliti dan rapi. Peserta wajib membayar biaya pelatihan Rp500.000 sebelum mulai bekerja.",
  });
  assert.equal(bahaya.code, 200);
  assert.equal(bahaya.body.data.level, "tinggi");
  assert.ok(bahaya.body.data.matches[0].excerpt.includes("biaya pelatihan"));

  // Aturan isian ikut dinilai: deskripsi terlalu singkat.
  const singkat = await preview({
    title: "Admin",
    description: "Dicari admin.",
  });
  assert.equal(singkat.body.data.level, "sedang");
  assert.ok(
    singkat.body.data.reasons.some((r) =>
      r.startsWith("Deskripsi sangat singkat"),
    ),
  );
  assert.deepEqual(singkat.body.data.matches, []);
  // Gaji sangat tinggi untuk posisi tanpa pengalaman.
  const gaji = await preview({
    title: "Staf Administrasi",
    description:
      "Mengelola administrasi kantor, arsip dokumen, dan jadwal rapat tim setiap hari kerja.",
    experience_level: "entry",
    salary_max: 40000000,
  });
  assert.equal(gaji.body.data.level, "sedang");

  const bersih = await preview({
    title: "Staf Administrasi",
    description:
      "Mengelola administrasi kantor, arsip dokumen, dan jadwal rapat tim setiap hari kerja.",
  });
  assert.deepEqual(bersih.body.data, {
    level: "rendah",
    reasons: [],
    matches: [],
  });
});
