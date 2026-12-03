// Uji celah F7 dan F17 dari pemindaian keamanan.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

let shared;
async function start(t) {
  if (shared) return shared;
  const sandbox = await createSandbox();
  const saved = {
    demo: process.env.OPENJOB_DEMO,
    web: process.env.WEB_BASE_URL,
    admins: process.env.ADMIN_EMAILS,
  };
  process.env.OPENJOB_DEMO = "0";
  process.env.ADMIN_EMAILS = "pemilik@example.com";
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  process.env.WEB_BASE_URL = "http://127.0.0.1:" + server.address().port;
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
  const login = async (email, password) =>
    (await call("/authentications", "POST", { email, password })).body.data
      .accessToken;
  const close = async () => {
    process.env.OPENJOB_DEMO = saved.demo ?? "";
    process.env.WEB_BASE_URL = saved.web ?? "";
    process.env.ADMIN_EMAILS = saved.admins ?? "";
    await new Promise((r) => server.close(r));
    await sandbox.close();
  };
  shared = { sandbox, call, login, close };
  return shared;
}
const { after } = require("node:test");
after(() => shared?.close());

test("ganti email dibatasi: paling banyak 10 email verifikasi per akun per hari", async (t) => {
  const { sandbox, call, login } = await start(t);
  const password = "TestOpenJob123!";
  const reg = await call("/users", "POST", {
    name: "Ganti Terus",
    email: "ganti0@example.com",
    password,
  });
  assert.equal(reg.code, 201);
  let email = "ganti0@example.com",
    token = await login(email, password),
    blocked = null;
  for (let i = 1; i <= 15 && !blocked; i++) {
    const next = "korban" + i + "@example.com";
    const r = await call(
      "/users/" + reg.body.data.id,
      "PUT",
      { email: next, current_password: password },
      token,
    );
    if (r.code === 429) blocked = r;
    else {
      assert.equal(r.code, 200);
      email = next;
      token = await login(email, password);
    }
  }
  assert.ok(blocked, "ganti email tidak pernah dibatasi");
  assert.match(blocked.body.message, /email/i);
  const { rows } = await sandbox.pool.query(
    "SELECT COUNT(*)::int AS n FROM email_verification_requests WHERE user_id=$1 AND company_id IS NULL",
    [reg.body.data.id],
  );
  assert.ok(rows[0].n <= 10, "email verifikasi terjadwal: " + rows[0].n);
  // Kirim ulang verifikasi juga ikut batas yang sama.
  await sandbox.pool.query(
    "UPDATE email_verification_requests SET created_at=created_at-INTERVAL '2 minutes' WHERE user_id=$1",
    [reg.body.data.id],
  );
  assert.equal(
    (await call("/email-verifications", "POST", {}, token)).code,
    429,
  );
});

test("email admin hanya bisa diverifikasi oleh pemilik akunnya yang sedang masuk", async (t) => {
  const { sandbox, call, login } = await start(t);
  const tokens = require("../src/resetTokens");
  // Penyerang mendaftar lebih dulu memakai email admin milik orang lain.
  const reg = await call("/users", "POST", {
    name: "Penyusup",
    email: "pemilik@example.com",
    password: "PasswordPenyusup1!",
  });
  assert.equal(reg.code, 201);
  const request = (
    await sandbox.pool.query(
      "SELECT id FROM email_verification_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1",
      [reg.body.data.id],
    )
  ).rows[0];
  const link = tokens.tokenFor(request.id, "email-verification");
  // Pemilik email asli membuka tautan di emailnya tanpa masuk ke akun itu.
  const opened = await call("/email-verifications/confirm", "POST", {
    token: link,
  });
  assert.equal(opened.code, 403);
  const account = (
    await sandbox.pool.query(
      "SELECT role,email_verified_at FROM users WHERE id=$1",
      [reg.body.data.id],
    )
  ).rows[0];
  assert.equal(account.email_verified_at, null);
  assert.notEqual(account.role, "admin");
  // Akun lain yang sedang masuk juga tidak bisa memverifikasinya.
  const other = await call("/users", "POST", {
    name: "Orang Lain",
    email: "orang-lain@example.com",
    password: "TestOpenJob123!",
  });
  assert.equal(other.code, 201);
  const otherToken = await login("orang-lain@example.com", "TestOpenJob123!");
  assert.equal(
    (
      await call(
        "/email-verifications/confirm",
        "POST",
        { token: link },
        otherToken,
      )
    ).code,
    403,
  );
  // Pemilik akun itu sendiri (yang tahu passwordnya) tetap bisa memverifikasi.
  const ownerToken = await login("pemilik@example.com", "PasswordPenyusup1!");
  assert.equal(
    (
      await call(
        "/email-verifications/confirm",
        "POST",
        { token: link },
        ownerToken,
      )
    ).code,
    200,
  );
});

test("judul lowongan dan nama perusahaan tidak boleh berisi tautan", async (t) => {
  const { sandbox, call, login } = await start(t);
  const reg = await call("/users", "POST", {
    name: "Perekrut Tautan",
    email: "perekrut-tautan@example.com",
    password: "TestOpenJob123!",
    role: "employer",
  });
  await sandbox.pool.query(
    "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
    [reg.body.data.id],
  );
  const token = await login("perekrut-tautan@example.com", "TestOpenJob123!");
  for (const name of [
    "PT Resmi https://bayar.example",
    "PT Resmi www.bayar.example",
  ])
    assert.equal(
      (await call("/companies", "POST", { name, location: "Jakarta" }, token))
        .code,
      400,
      name,
    );
  const company = await call(
    "/companies",
    "POST",
    { name: "PT Tanpa Tautan", location: "Jakarta" },
    token,
  );
  assert.equal(company.code, 201);
  const job = {
    company_id: company.body.data.id,
    category_id: "category-admin",
    description:
      "Mengelola arsip kantor dan menyiapkan laporan mingguan untuk manajer.",
    job_type: "full-time",
    experience_level: "junior",
    location_type: "on-site",
  };
  assert.equal(
    (
      await call(
        "/jobs",
        "POST",
        { ...job, title: "Admin, daftar di http://bit.ly/x" },
        token,
      )
    ).code,
    400,
  );
  assert.equal(
    (await call("/jobs", "POST", { ...job, title: "Admin Kantor" }, token))
      .code,
    201,
  );
  // Nama perusahaan biasa yang mengandung titik tetap boleh.
  assert.equal(
    (
      await call(
        "/companies/" + company.body.data.id,
        "PUT",
        { name: "PT Maju Jaya Tbk." },
        token,
      )
    ).code,
    200,
  );
});
