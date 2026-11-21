const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("admin dari ADMIN_EMAILS, moderasi lowongan, dan lamaran ke lowongan Bahaya", async (t) => {
  const sandbox = await createSandbox();
  const savedAdmins = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = " Kepala@Example.com , lain@example.com";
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
  const account = async (name, role = "user", verified = true) => {
    const email = name.toLowerCase() + "@example.com",
      password = "TestOpenJob123!";
    const reg = await call("/users", "POST", { name, email, password, role });
    assert.equal(reg.code, 201);
    if (verified)
      await sandbox.pool.query(
        "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
        [reg.body.data.id],
      );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const role = async (user) =>
    (await call("/profile", "GET", null, user.token)).body.data.role;

  // API hanya tersedia di /api; jalur lama tanpa /api sudah dihapus.
  const root = base.replace(/\/api$/, "");
  assert.equal((await fetch(root + "/jobs")).status, 404);
  assert.equal((await fetch(root + "/categories")).status, 404);
  // Email di ADMIN_EMAILS baru menjadi admin setelah emailnya terverifikasi.
  const kepala = await account("Kepala", "user", false);
  assert.equal(await role(kepala), "user");
  assert.equal(
    (await call("/jobs/reports", "GET", null, kepala.token)).code,
    403,
  );
  await sandbox.pool.query(
    "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
    [kepala.id],
  );
  assert.equal(await role(kepala), "admin");
  assert.equal(
    (await call("/jobs/reports", "GET", null, kepala.token)).code,
    200,
  );
  // Nama kategori dibatasi 100 karakter, sama seperti formulirnya.
  assert.equal(
    (await call("/categories", "POST", { name: "K".repeat(101) }, kepala.token))
      .code,
    400,
  );
  assert.equal(
    (await call("/categories", "POST", { name: "Kategori Uji" }, kepala.token))
      .code,
    201,
  );
  // Dikeluarkan dari ADMIN_EMAILS: hak admin langsung dicabut.
  process.env.ADMIN_EMAILS = "lain@example.com";
  assert.equal(
    (await call("/jobs/reports", "GET", null, kepala.token)).code,
    403,
  );
  assert.equal(await role(kepala), "user");
  process.env.ADMIN_EMAILS = "kepala@example.com";
  assert.equal(await role(kepala), "admin");
  // Akun biasa tidak terpengaruh.
  const pelamar = await account("PelamarModerasi");
  assert.equal(await role(pelamar), "user");

  // Lowongan berlabel Bahaya tidak menerima lamaran.
  const owner = await account("PerekrutModerasi", "employer");
  await call(
    "/companies",
    "POST",
    { name: "CV Moderasi", location: "Bekasi" },
    owner.token,
  );
  const job = (
    await call(
      "/jobs",
      "POST",
      {
        category_id: "category-admin",
        title: "Admin Online",
        description:
          "Kerja dari rumah sebagai admin online. Pelamar wajib transfer biaya pendaftaran ke rekening panitia sebelum mulai.",
        job_type: "full-time",
        experience_level: "entry",
        location_type: "remote",
      },
      owner.token,
    )
  ).body.data.id;
  for (let i = 0; i < 60; i++) {
    if ((await call("/jobs/" + job)).body.data.risk_level === "tinggi") break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const apply = await call(
    "/applications",
    "POST",
    { job_id: job, document_id: "document-tidak-ada" },
    pelamar.token,
  );
  assert.equal(apply.code, 409);
  assert.match(apply.body.message, /Bahaya/);
  // Lowongan Bahaya yang disimpan tetap membawa labelnya, supaya kartu tidak menawarkan Lamar.
  assert.equal(
    (await call("/jobs/" + job + "/bookmark", "POST", null, pelamar.token))
      .code,
    201,
  );
  const tersimpan = (await call("/bookmarks", "GET", null, pelamar.token)).body
    .data.bookmarks;
  assert.equal(tersimpan.find((b) => b.job_id === job).risk_level, "tinggi");

  // Akun yang belum terverifikasi tidak bisa melapor, supaya akun palsu tidak bisa
  // menjatuhkan lowongan orang lain.
  const belum = await account("BelumVerifikasi", "user", false);
  assert.equal(
    (
      await call(
        "/jobs/" + job + "/reports",
        "POST",
        { reason: "lainnya" },
        belum.token,
      )
    ).code,
    403,
  );
  // Hanya admin yang bisa menurunkan lowongan.
  const moderate = (token, body) =>
    call("/jobs/" + job + "/moderation", "PUT", body, token);
  assert.equal((await moderate(owner.token, { action: "close" })).code, 403);
  assert.equal((await moderate(kepala.token, { action: "hapus" })).code, 400);
  const turun = await moderate(kepala.token, {
    action: "close",
    note: "Meminta biaya pendaftaran.",
  });
  assert.equal(turun.code, 200);
  const detail = (await call("/jobs/" + job)).body.data;
  assert.equal(detail.status, "close");
  assert.ok(detail.moderated_at);
  assert.equal(detail.moderation_note, "Meminta biaya pendaftaran.");
  assert.ok(
    !(await call("/jobs")).body.data.jobs.some((j) => j.id === job),
    "tidak tampil di daftar lowongan",
  );
  // Pemilik tidak bisa membuka kembali lowongan yang diturunkan admin.
  const buka = await call(
    "/jobs/" + job,
    "PUT",
    { status: "open" },
    owner.token,
  );
  assert.equal(buka.code, 403);
  assert.match(buka.body.message, /admin/);
  // Admin bisa memulihkan; setelah itu pemilik boleh membukanya lagi.
  assert.equal((await moderate(kepala.token, { action: "restore" })).code, 200);
  assert.equal((await call("/jobs/" + job)).body.data.moderated_at, null);
  assert.equal(
    (await call("/jobs/" + job, "PUT", { status: "open" }, owner.token)).code,
    200,
  );
  assert.equal(
    (
      await call(
        "/jobs/lowongan-tidak-ada/moderation",
        "PUT",
        { action: "close" },
        kepala.token,
      )
    ).code,
    404,
  );
});
