const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("antrean admin untuk lowongan yang ditandai otomatis", async (t) => {
  const sandbox = await createSandbox();
  const savedAdmins = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "penjaga@example.com";
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  t.after(async () => {
    process.env.ADMIN_EMAILS = savedAdmins ?? "";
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
  const account = async (name, role = "user") => {
    const email = name.toLowerCase() + "@example.com",
      password = "TestOpenJob123!";
    const reg = await call("/users", "POST", { name, email, password, role });
    assert.equal(reg.code, 201);
    await sandbox.pool.query(
      "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
      [reg.body.data.id],
    );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const until = async (check, what) => {
    for (let i = 0; i < 80; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.fail("waktu habis: " + what);
  };

  const admin = await account("Penjaga");
  const owner = await account("PerekrutAntrean", "employer");
  const pelamar = await account("PelaporAntrean");
  await call(
    "/companies",
    "POST",
    { name: "PT Antrean Uji", location: "Jakarta" },
    owner.token,
  );
  const post = async (title, description) =>
    (
      await call(
        "/jobs",
        "POST",
        {
          category_id: "category-admin",
          title,
          description,
          job_type: "full-time",
          experience_level: "entry",
          location_type: "remote",
        },
        owner.token,
      )
    ).body.data.id;
  const level = async (id) => (await call("/jobs/" + id)).body.data.risk_level;
  const bahaya = await post(
    "Admin Online",
    "Kerja dari rumah sebagai admin online. Pelamar wajib transfer biaya pendaftaran ke rekening panitia sebelum mulai.",
  );
  const perlu = await post(
    "Customer Service Paruh Waktu",
    "Menjawab chat pelanggan toko daring dari rumah. Jam kerja fleksibel, cocok untuk mahasiswa. Info lengkap dan formulir pendaftaran di link bit.ly/cs-kilat.",
  );
  const bersih = await post(
    "Staf Administrasi",
    "Mengelola surat masuk dan keluar, menyusun jadwal rapat, dan merapikan arsip kantor. Jam kerja 08.00 sampai 17.00 di kantor Jakarta. Lulusan SMK atau D3, menguasai Excel dan Word, teliti dan rapi.",
  );
  await until(
    async () =>
      (await level(bahaya)) === "tinggi" &&
      (await level(perlu)) === "sedang" &&
      (await level(bersih)) === "rendah",
    "pemeriksaan otomatis",
  );

  const queue = async (token = admin.token) =>
    call("/jobs/flagged", "GET", null, token);
  // Hanya admin.
  assert.equal((await call("/jobs/flagged")).code, 401);
  assert.equal((await queue(owner.token)).code, 403);
  assert.equal((await queue(pelamar.token)).code, 403);

  // Bahaya di atas Perlu diperjelas; lowongan bersih tidak masuk.
  const first = await queue();
  assert.equal(first.code, 200);
  const items = first.body.data.jobs;
  assert.deepEqual(
    items.map((j) => j.id),
    [bahaya, perlu],
  );
  assert.equal(items[0].risk_level, "tinggi");
  assert.equal(items[0].company_name, "PT Antrean Uji");
  assert.ok(Array.isArray(items[0].risk_reasons));
  assert.ok(items[0].risk_reasons.length > 0);
  assert.equal(items[0].risk_source, "aturan");
  assert.equal(items[1].report_count, 0);
  assert.equal(items[1].applicant_count, 0);

  // Laporan pengguna ikut terhitung, dan memicu pemeriksaan ulang.
  const checkedBefore = items[1].risk_checked_at;
  assert.equal(
    (
      await call(
        "/jobs/" + perlu + "/reports",
        "POST",
        { reason: "data_pribadi" },
        pelamar.token,
      )
    ).code,
    201,
  );
  await until(async () => {
    const row = (await queue()).body.data.jobs.find((j) => j.id === perlu);
    return row?.report_count === 1 && row.risk_checked_at !== checkedBefore;
  }, "laporan terhitung dan pemeriksaan ulang selesai");

  // Sudah ditinjau: keluar dari antrean, tapi labelnya tetap.
  const review = (id, token = admin.token) =>
    call("/jobs/" + id + "/risk-review", "PUT", null, token);
  assert.equal((await review(perlu, owner.token)).code, 403);
  assert.equal((await review("lowongan-tidak-ada")).code, 404);
  assert.equal((await review(bersih)).code, 409);
  assert.equal((await review(perlu)).code, 200);
  assert.deepEqual(
    (await queue()).body.data.jobs.map((j) => j.id),
    [bahaya],
  );
  assert.equal(await level(perlu), "sedang");

  // Lowongan yang diedit diperiksa ulang; bila masih berlabel, masuk antrean lagi.
  assert.equal(
    (
      await call(
        "/jobs/" + perlu,
        "PUT",
        {
          description:
            "Menjawab chat pelanggan toko daring dari rumah. Jam kerja fleksibel. Formulir pendaftaran ada di link bit.ly/cs-kilat-baru.",
        },
        owner.token,
      )
    ).code,
    200,
  );
  await until(
    async () => (await queue()).body.data.jobs.some((j) => j.id === perlu),
    "masuk antrean lagi setelah diedit",
  );

  // Lowongan yang diturunkan admin keluar dari antrean.
  assert.equal(
    (
      await call(
        "/jobs/" + bahaya + "/moderation",
        "PUT",
        { action: "close", note: "Meminta biaya pendaftaran." },
        admin.token,
      )
    ).code,
    200,
  );
  assert.equal(
    (await queue()).body.data.jobs.some((j) => j.id === bahaya),
    false,
  );
});
