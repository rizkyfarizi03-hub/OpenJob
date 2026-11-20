const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("batas percobaan memakai IP asli di belakang proxy dan hanya menghitung login gagal", async (t) => {
  const sandbox = await createSandbox();
  // Di AWS, nginx berada di depan API: satu lompatan proxy.
  process.env.TRUST_PROXY = "1";
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  t.after(async () => {
    delete process.env.TRUST_PROXY;
    await new Promise((r) => server.close(r));
    await sandbox.close();
  });
  const call = async (path, body, ip) => {
    const r = await fetch(base + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
      body: JSON.stringify(body),
    });
    return r.status;
  };
  const password = "TestOpenJob123!";
  const register = (name, ip) =>
    call(
      "/users",
      { name, email: name.toLowerCase() + "@example.com", password },
      ip,
    );

  // Pendaftaran dibatasi per pengunjung, bukan untuk seluruh situs.
  for (let i = 0; i < 10; i++)
    assert.equal(await register("Satu" + i, "203.0.113.1"), 201);
  assert.equal(await register("SatuLagi", "203.0.113.1"), 429);
  assert.equal(await register("Dua", "203.0.113.2"), 201);

  // Login berhasil tidak menghabiskan jatah.
  const login = (name, pw, ip) =>
    call(
      "/authentications",
      { email: name.toLowerCase() + "@example.com", password: pw },
      ip,
    );
  for (let i = 0; i < 35; i++)
    assert.equal(await login("Dua", password, "198.51.100.1"), 200);
  // Tebakan password untuk satu akun dibatasi, akun lain dari IP yang sama tetap bisa masuk.
  for (let i = 0; i < 10; i++)
    assert.equal(await login("Satu0", "salah-password", "198.51.100.1"), 401);
  assert.equal(await login("Satu0", password, "198.51.100.1"), 429);
  assert.equal(await login("Satu1", password, "198.51.100.1"), 200);
  // Pengunjung lain tidak ikut terkunci.
  assert.equal(await login("Satu0", password, "198.51.100.2"), 200);
});
