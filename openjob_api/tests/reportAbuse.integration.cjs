// Uji celah F2, F3, F6 dari pemindaian keamanan: laporan pengguna tidak boleh
// bisa dipakai satu akun untuk menjatuhkan perusahaan, dan admin harus bisa
// menolak laporan yang tidak berdasar sehingga labelnya pulih.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("laporan: dihitung per pelapor dan bisa ditolak admin", async (t) => {
  const sandbox = await createSandbox();
  const savedAdmins = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "wasit@example.com";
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
  const jobCheck = require("../src/ai/periksaLowongan");
  const companyCheck = require("../src/ai/periksaPerusahaan");

  const admin = await account("Wasit");
  const owner = await account("PerekrutJujur", "employer");
  const company = await call(
    "/companies",
    "POST",
    {
      name: "PT Jujur Sentosa",
      location: "Bandung",
      description:
        "Perusahaan distribusi alat tulis kantor yang melayani sekolah dan kantor di Jawa Barat sejak 2010.",
    },
    owner.token,
  );
  assert.equal(company.code, 201);
  const companyId = company.body.data.id;
  const post = async (title) =>
    (
      await call(
        "/jobs",
        "POST",
        {
          company_id: companyId,
          category_id: "category-admin",
          title,
          description:
            "Mengelola stok gudang, mencatat barang masuk dan keluar, serta menyiapkan laporan mingguan untuk kepala gudang. Minimal lulusan SMA.",
          job_type: "full-time",
          experience_level: "junior",
          location_type: "on-site",
        },
        owner.token,
      )
    ).body.data.id;
  const jobs = [
    await post("Staf Gudang"),
    await post("Admin Gudang"),
    await post("Kurir Kantor"),
  ];
  const reasonsOf = async (table, id) =>
    JSON.stringify(
      (
        await sandbox.pool.query(
          `SELECT risk_reasons FROM ${table} WHERE id=$1`,
          [id],
        )
      ).rows[0].risk_reasons,
    );

  // F2/F6: satu akun melaporkan ketiga lowongan perusahaan yang sama.
  const pengganggu = await account("Pengganggu");
  for (const id of jobs)
    assert.equal(
      (
        await call(
          "/jobs/" + id + "/reports",
          "POST",
          { reason: "perusahaan_palsu" },
          pengganggu.token,
        )
      ).code,
      201,
    );
  await companyCheck.check(companyId);
  assert.doesNotMatch(await reasonsOf("companies", companyId), /dilaporkan/i);

  // Tiga pelapor berbeda pada satu lowongan tetap menandainya (F3 tetap berfungsi).
  for (const name of ["PelaporDua", "PelaporTiga"]) {
    const p = await account(name);
    await call(
      "/jobs/" + jobs[0] + "/reports",
      "POST",
      { reason: "perusahaan_palsu" },
      p.token,
    );
  }
  await jobCheck.check(jobs[0]);
  assert.match(await reasonsOf("jobs", jobs[0]), /Dilaporkan/);
  await companyCheck.check(companyId);
  assert.match(await reasonsOf("companies", companyId), /dilaporkan/i);

  // Hanya admin yang bisa menolak laporan.
  const tolak = "/jobs/" + jobs[0] + "/reports/dismiss";
  assert.equal((await call(tolak, "POST", {}, owner.token)).code, 403);
  const dismissed = await call(tolak, "POST", {}, admin.token);
  assert.equal(dismissed.code, 200);
  assert.equal(dismissed.body.data.dismissed, 3);

  // Laporan yang ditolak tidak lagi tampil di antrean dan tidak lagi dihitung.
  const list = await call("/jobs/reports", "GET", undefined, admin.token);
  assert.ok(list.body.data.reports.every((r) => r.job_id !== jobs[0]));
  await jobCheck.check(jobs[0]);
  assert.doesNotMatch(await reasonsOf("jobs", jobs[0]), /Dilaporkan/);
  await companyCheck.check(companyId);
  assert.doesNotMatch(await reasonsOf("companies", companyId), /dilaporkan/i);

  // Pelapor yang laporannya sudah ditolak tidak bisa melapor ulang lowongan yang sama.
  assert.equal(
    (
      await call(
        "/jobs/" + jobs[0] + "/reports",
        "POST",
        { reason: "perusahaan_palsu" },
        pengganggu.token,
      )
    ).code,
    409,
  );
});
