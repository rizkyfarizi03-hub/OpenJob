// Uji celah dari pemindaian keamanan 3 Des 2026 (F4, F5, F8, F9, F11):
// batas unggahan CV dan batas percobaan login harus tahan permintaan serentak.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

// Satu sandbox untuk semua tes di file ini (modul server hanya dimuat sekali).
let shared;
after(async () => {
  if (!shared) return;
  await new Promise((r) => shared.server.close(r));
  await shared.sandbox.close();
});
async function start() {
  if (shared) return shared;
  const sandbox = await createSandbox();
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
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
  const account = async (name, { verified = true } = {}) => {
    const email = name.toLowerCase() + "@example.com",
      password = "TestOpenJob123!";
    const reg = await call("/users", "POST", {
      name,
      email,
      password,
      role: "user",
    });
    assert.equal(reg.code, 201);
    if (verified)
      await sandbox.pool.query(
        "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
        [reg.body.data.id],
      );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, email, token: login.body.data.accessToken };
  };
  shared = { sandbox, base, call, account, server };
  return shared;
}

async function pdfBytes() {
  const pdf = await require("pdf-lib").PDFDocument.create();
  pdf.addPage().drawText("CV uji");
  return pdf.save();
}

test("unggah CV: wajib email terverifikasi, batas jumlah tahan unggahan serentak, dan ada batas total", async (t) => {
  const { sandbox, base, account } = await start();
  const bytes = await pdfBytes();
  const upload = (token) => {
    const form = new FormData();
    form.append(
      "document",
      new Blob([bytes], { type: "application/pdf" }),
      "cv.pdf",
    );
    return fetch(base + "/documents", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: form,
    }).then(async (r) => ({ code: r.status, body: await r.json() }));
  };

  // F4: akun yang emailnya belum diverifikasi tidak bisa menyimpan CV.
  const belum = await account("BelumVerifikasi", { verified: false });
  const ditolak = await upload(belum.token);
  assert.equal(ditolak.code, 403);

  // F5/F11: 25 unggahan serentak tidak boleh menyimpan lebih dari 10 CV.
  const pelamar = await account("UnggahSerentak");
  const hasil = await Promise.all(
    Array.from({ length: 25 }, () => upload(pelamar.token)),
  );
  const berhasil = hasil.filter((r) => r.code === 201).length;
  assert.ok(berhasil <= 10, "berhasil " + berhasil);
  assert.ok(
    hasil.every((r) => [201, 409, 429].includes(r.code)),
    JSON.stringify(hasil.map((r) => r.code)),
  );
  const { rows } = await sandbox.pool.query(
    "SELECT COUNT(*)::int AS n FROM documents WHERE user_id=$1",
    [pelamar.id],
  );
  assert.ok(rows[0].n <= 10, "tersimpan " + rows[0].n);
  // Satu jam paling banyak 20 percobaan unggah walau dikirim serentak.
  assert.ok(hasil.filter((r) => r.code === 429).length >= 5);

  // F4: batas total penyimpanan CV untuk seluruh situs.
  const { rows: total } = await sandbox.pool.query(
    "SELECT COALESCE(SUM(size),0)::bigint AS n FROM documents",
  );
  process.env.OPENJOB_DOCUMENT_TOTAL_LIMIT_BYTES = String(
    Number(total[0].n) + 10,
  );
  t.after(() => delete process.env.OPENJOB_DOCUMENT_TOTAL_LIMIT_BYTES);
  const lain = await account("PenyimpananPenuh");
  const penuh = await upload(lain.token);
  assert.equal(penuh.code, 507);
  assert.match(penuh.body.message, /penyimpanan/i);
});

test("login: percobaan serentak tetap dibatasi 10 per akun per IP", async (t) => {
  const { call, account } = await start();
  const target = await account("TargetLogin");
  const tebak = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      call("/authentications", "POST", {
        email: target.email,
        password: "SalahTebak" + i + "!",
      }),
    ),
  );
  const diperiksa = tebak.filter((r) => r.code === 401).length;
  assert.ok(diperiksa <= 10, "password yang sempat diperiksa: " + diperiksa);
  assert.ok(tebak.filter((r) => r.code === 429).length >= 20);
});

test("login: penyimpan percobaan dibatasi ukurannya dan IPv6 dihitung per /64", () => {
  const { createLimiter, clientKey } = require("../src/rateLimiter");
  const limiter = createLimiter({ maxEntries: 5 });
  for (let i = 0; i < 20; i++) limiter.reserve("k" + i, 60000);
  assert.ok(limiter.size() <= 5);
  // Pemesanan dihitung sebelum pekerjaan selesai, dan bisa dibatalkan saat berhasil.
  const a = limiter.reserve("akun", 60000);
  limiter.reserve("akun", 60000);
  assert.equal(limiter.count("akun"), 2);
  a.release();
  assert.equal(limiter.count("akun"), 1);
  assert.equal(
    clientKey("2001:db8:1:2:aaaa::1"),
    clientKey("2001:db8:1:2:bbbb::9"),
  );
  assert.notEqual(clientKey("2001:db8:1:2::1"), clientKey("2001:db8:1:3::1"));
  assert.equal(clientKey("::ffff:10.0.0.7"), "10.0.0.7");
  assert.equal(clientKey("10.0.0.7"), "10.0.0.7");
});
