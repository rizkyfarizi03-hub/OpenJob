const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox, seed } = require("../dev/sandbox.cjs");

test("filter sembunyikan berlabel dan urutan timeline lamaran", async (t) => {
  const sandbox = await createSandbox();
  await seed(sandbox.pool);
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

  // Sembunyikan lowongan berlabel: hanya "Tidak ada tanda bahaya" yang tampil.
  const semua = await call("/jobs?limit=50");
  const bersih = await call("/jobs?limit=50&hide_flagged=1");
  assert.equal(bersih.code, 200);
  const { rows: berlabel } = await sandbox.pool.query(
    "SELECT COUNT(*)::int AS n FROM jobs WHERE status='open' AND risk_level<>'rendah'",
  );
  assert.ok(berlabel[0].n > 0);
  assert.ok(bersih.body.data.jobs.length > 0);
  assert.ok(bersih.body.data.jobs.every((j) => j.risk_level === "rendah"));
  assert.ok(
    bersih.body.data.pagination.total < semua.body.data.pagination.total,
  );
  assert.equal((await call("/jobs?hide_flagged=ya")).code, 400);

  // Timeline: dua perubahan dengan waktu yang sama tetap urut sesuai tahap,
  // walaupun ID acaknya berurutan terbalik.
  const login = await call("/authentications", "POST", {
    email: "pelamar@example.com",
    password: "DemoOpenJob123!",
  });
  const token = login.body.data.accessToken;
  const { rows } = await sandbox.pool.query(
    "SELECT id FROM jobs WHERE status='open' AND risk_level='rendah' ORDER BY id LIMIT 1",
  );
  await sandbox.pool.query(
    "INSERT INTO applications(id,user_id,job_id,status) VALUES('timeline-app','demo-applicant',$1,'interview')",
    [rows[0].id],
  );
  const at = "2026-11-30T10:00:00Z";
  await sandbox.pool.query(
    `INSERT INTO application_status_outbox(id,application_id,status,created_at,notified_at)
     VALUES($1,'timeline-app','interview',$3,NOW()), ($2,'timeline-app','reviewing',$3,NOW())`,
    [
      "00000000-0000-4000-8000-000000000001",
      "ffffffff-ffff-4fff-bfff-ffffffffffff",
      at,
    ],
  );
  const detail = await call("/applications/timeline-app", "GET", null, token);
  assert.equal(detail.code, 200);
  assert.deepEqual(
    detail.body.data.history.map((h) => h.status),
    ["pending", "reviewing", "interview"],
  );
});
