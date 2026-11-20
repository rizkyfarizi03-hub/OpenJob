const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

const lengkap = {
  name: "Nusa Digital",
  description:
    "Tim teknologi yang membangun aplikasi pembayaran tagihan untuk pengguna di seluruh Indonesia.",
  website: "https://nusadigital.co.id",
  email: "karier@nusadigital.co.id",
  email_verified_at: new Date(),
};

test("aturan penilaian perusahaan", () => {
  const { rules, domainOf } = require("../src/ai/periksaPerusahaan");
  assert.equal(
    domainOf("https://www.nusadigital.co.id/karier"),
    "nusadigital.co.id",
  );
  assert.equal(domainOf("hr@mail.contoh.com"), "contoh.com");
  assert.deepEqual(rules(lengkap), { level: "rendah", reasons: [] });
  // Usaha kecil dengan deskripsi jelas tetap tanpa tanda bahaya walau tanpa website.
  assert.equal(
    rules({ name: "Toko Hijab Sidoarjo", description: lengkap.description })
      .level,
    "rendah",
  );
  assert.equal(rules({ name: "PT Baru", description: "" }).level, "sedang");
  assert.equal(
    rules({ ...lengkap, email: "nusadigital@gmail.com" }).level,
    "sedang",
    "email gratisan",
  );
  assert.equal(
    rules({ ...lengkap, email: "hr@lain-domain.com" }).level,
    "sedang",
    "domain email berbeda dengan website",
  );
  // Mencatut instansi besar: sedang bila belum terverifikasi, bahaya bila email gratisan.
  const bumn = { ...lengkap, name: "Rekrutmen BUMN Pertamina" };
  assert.equal(rules({ ...bumn, email_verified_at: null }).level, "sedang");
  assert.equal(
    rules({ ...bumn, email: "rekrutmen.bumn@gmail.com" }).level,
    "tinggi",
  );
  assert.equal(rules(bumn).level, "rendah", "email resmi terverifikasi");
  assert.equal(
    rules({ ...lengkap, description: "Admin slot gacor gaji harian" }).level,
    "tinggi",
  );
  assert.equal(rules({ ...lengkap, flagged_jobs: 1 }).level, "sedang");
  assert.equal(rules({ ...lengkap, flagged_jobs: 2 }).level, "tinggi");
  assert.equal(rules({ ...lengkap, report_count: 3 }).level, "sedang");
});

test("perusahaan dinilai otomatis, dan laporan lowongan tercatat untuk admin", async (t) => {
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
  const account = async (name, role = "user") => {
    const email = name.toLowerCase() + "@example.com",
      password = "TestOpenJob123!";
    // Peran admin tidak bisa dipilih saat daftar, jadi diatur langsung di database.
    const reg = await call("/users", "POST", {
      name,
      email,
      password,
      role: role === "admin" ? "user" : role,
    });
    await sandbox.pool.query(
      "UPDATE users SET email_verified_at=NOW(), role=$2 WHERE id=$1",
      [reg.body.data.id, role],
    );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const waitFor = async (path, check, token) => {
    for (let i = 0; i < 60; i++) {
      const data = (await call(path, "GET", null, token)).body.data;
      if (data && check(data)) return data;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.fail("kondisi tidak tercapai untuk " + path);
  };
  const owner = await account("PemilikRisiko", "employer");
  const company = (
    await call(
      "/companies",
      "POST",
      { name: "PT Baru", location: "Depok" },
      owner.token,
    )
  ).body.data.id;
  // Profil minim dinilai Sedang, lalu membaik setelah dilengkapi.
  const minim = await waitFor(
    "/companies/" + company,
    (c) => c.risk_level === "sedang",
  );
  assert.match(minim.risk_reasons[0], /minim/);
  await call(
    "/companies/" + company,
    "PUT",
    { description: lengkap.description, website: lengkap.website },
    owner.token,
  );
  await waitFor("/companies/" + company, (c) => c.risk_level === "rendah");

  const job = (
    await call(
      "/jobs",
      "POST",
      {
        category_id: "category-admin",
        title: "Staf Administrasi",
        description:
          "Mengelola administrasi kantor, arsip dokumen, dan jadwal rapat tim setiap hari kerja. BPJS dan cuti tahunan.",
        job_type: "full-time",
        experience_level: "entry",
        location_type: "on-site",
      },
      owner.token,
    )
  ).body.data.id;
  await waitFor("/jobs/" + job, (j) => j.risk_level === "rendah");

  // Laporan: wajib masuk, alasan harus valid, satu kali per pengguna, bukan lowongan sendiri.
  const lapor = (token, reason = "minta_bayaran") =>
    call(
      "/jobs/" + job + "/reports",
      "POST",
      { reason, note: "Diminta transfer." },
      token,
    );
  assert.equal((await lapor()).code, 401);
  assert.equal((await lapor(owner.token)).code, 400);
  const pelapor = [
    await account("PelaporSatu"),
    await account("PelaporDua"),
    await account("PelaporTiga"),
  ];
  assert.equal((await lapor(pelapor[0].token, "asal")).code, 400);
  assert.equal((await lapor(pelapor[0].token)).code, 201);
  assert.equal((await lapor(pelapor[0].token)).code, 409);
  assert.equal((await lapor(pelapor[1].token, "data_pribadi")).code, 201);
  assert.equal((await lapor(pelapor[2].token, "lainnya")).code, 201);
  // Tiga laporan menaikkan lowongan menjadi Sedang, dan perusahaannya ikut dinilai ulang.
  const dilaporkan = await waitFor(
    "/jobs/" + job,
    (j) => j.risk_level === "sedang",
  );
  assert.ok(dilaporkan.risk_reasons.some((r) => /Dilaporkan/.test(r)));
  await waitFor("/companies/" + company, (c) => c.risk_level === "sedang");

  // Lowongan berbahaya menaikkan penilaian perusahaan, dan tidak bisa dihapus untuk
  // menghilangkan jejak: pemiliknya hanya bisa menutupnya.
  const lain = await account("PemilikLain", "employer");
  const perusahaanLain = (
    await call(
      "/companies",
      "POST",
      { name: "CV Lain", location: "Bogor", description: lengkap.description },
      lain.token,
    )
  ).body.data.id;
  const berbahaya = (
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
      lain.token,
    )
  ).body.data.id;
  await waitFor("/jobs/" + berbahaya, (j) => j.risk_level === "tinggi");
  await waitFor(
    "/companies/" + perusahaanLain,
    (c) => c.risk_level === "sedang",
  );
  const hapus = await call("/jobs/" + berbahaya, "DELETE", null, lain.token);
  assert.equal(hapus.code, 409);
  assert.match(hapus.body.message, /Tutup lowongan/);
  assert.equal(
    (await call("/companies/" + perusahaanLain, "GET")).body.data.risk_level,
    "sedang",
  );
  // Begitu perusahaan berlabel Bahaya, lowongannya yang lain ikut dinilai ulang.
  const posting = (title, description) =>
    call(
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
      lain.token,
    );
  const bersih = (
    await posting(
      "Staf Gudang",
      "Mengelola stok barang, mencatat barang masuk dan keluar, serta menyiapkan pesanan pelanggan setiap hari kerja.",
    )
  ).body.data.id;
  await waitFor("/jobs/" + bersih, (j) => j.risk_level === "rendah");
  await posting(
    "Admin Media Sosial",
    "Kerja santai dari rumah. Pelamar wajib setor deposit Rp300 ribu ke rekening koordinator sebelum mulai bekerja.",
  );
  await waitFor(
    "/companies/" + perusahaanLain,
    (c) => c.risk_level === "tinggi",
  );
  const ikut = await waitFor(
    "/jobs/" + bersih,
    (j) => j.risk_level === "sedang",
  );
  assert.ok(ikut.risk_reasons.some((r) => /berlabel Bahaya/.test(r)));
  // Lowongan yang sudah dilaporkan juga tidak bisa dihapus.
  assert.equal(
    (await call("/jobs/" + job, "DELETE", null, owner.token)).code,
    409,
  );

  // Hanya admin yang bisa melihat daftar laporan, dan email pelapor tidak ikut dikirim.
  assert.equal(
    (await call("/jobs/reports", "GET", null, pelapor[0].token)).code,
    403,
  );
  const admin = await account("AdminLaporan", "admin");
  const daftar = await call("/jobs/reports", "GET", null, admin.token);
  assert.equal(daftar.code, 200);
  assert.equal(daftar.body.data.reports.length, 3);
  const satu = daftar.body.data.reports.at(-1);
  assert.equal(satu.job_id, job);
  assert.equal(satu.reason, "minta_bayaran");
  assert.equal(satu.reporter_name, "PelaporSatu");
  assert.equal(satu.job_report_count, 3);
  assert.ok(!JSON.stringify(daftar.body).includes("@example.com"));
});
