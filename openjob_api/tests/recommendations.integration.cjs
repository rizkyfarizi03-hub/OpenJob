const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("rekomendasi lowongan: urutan, alasan, pengecualian, dan privasi gaji", async (t) => {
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
    const reg = await call("/users", "POST", { name, email, password, role });
    assert.equal(reg.code, 201);
    await sandbox.pool.query(
      "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
      [reg.body.data.id],
    );
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const sql = (q, v) => sandbox.pool.query(q, v);

  const pelamar = await account("PelamarRekom");
  const perekrut = await account("PerekrutRekom", "employer");
  const perekrutLain = await account("PerekrutLainRekom", "employer");
  for (const [owner, name] of [
    [perekrut, "PT Rekomendasi Uji"],
    [perekrutLain, "PT Perusahaan Bermasalah"],
  ])
    await call(
      "/companies",
      "POST",
      {
        name,
        location: "Jakarta",
        description:
          "Perusahaan ritel dengan toko di Jabodetabek dan tim data di kantor pusat Jakarta.",
        website: "https://rekomendasi-uji.example",
        email: "hr@rekomendasi-uji.example",
      },
      owner.token,
    );

  const clean =
    "Mengolah data penjualan mingguan dan membuat laporan untuk tim. Jam kerja 08.00 sampai 17.00, kantor di Jakarta.";
  const post = async (title, extra = {}, owner = perekrut) =>
    (
      await call(
        "/jobs",
        "POST",
        {
          category_id: "category-admin",
          title,
          description: clean + " " + (extra.skills || ""),
          job_type: "full-time",
          experience_level: "junior",
          location_type: "on-site",
          location_city: "Jakarta",
          ...extra.body,
        },
        owner.token,
      )
    ).body.data.id;

  const terbaik = await post("Analis Data", {
    skills: "Wajib menguasai SQL, Python, dan Excel.",
    body: { salary_min: 8000000, salary_max: 9000000, is_salary_visible: true },
  });
  const cukup = await post("Staf Laporan", { skills: "Menguasai Excel." });
  // Gaji tinggi tapi disembunyikan: tidak boleh membuat lowongan ini naik.
  const gajiRahasia = await post("Staf Laporan Senior", {
    skills: "Menguasai Excel.",
    body: {
      salary_min: 15000000,
      salary_max: 20000000,
      is_salary_visible: false,
    },
  });
  const tanpaKeahlian = await post("Staf Gudang", {
    skills: "Kuat mengangkat barang.",
  });
  const bahaya = await post("Analis Data Bahaya", {
    skills: "SQL dan Python.",
  });
  const perlu = await post("Analis Data Perlu", { skills: "SQL dan Python." });
  const tutup = await post("Analis Data Tutup", { skills: "SQL dan Python." });
  const diturunkan = await post("Analis Data Turun", {
    skills: "SQL dan Python.",
  });
  const sudahDilamar = await post("Analis Data Dilamar", {
    skills: "SQL dan Python.",
  });
  const perusahaanBahaya = await post(
    "Analis Data Perusahaan Bahaya",
    { skills: "SQL dan Python." },
    perekrutLain,
  );

  // Tunggu pemeriksaan otomatis selesai, lalu atur label secara langsung
  // supaya tes tidak bergantung pada kata kunci tertentu.
  for (let i = 0; i < 100; i++) {
    const { rows } = await sql(
      `SELECT (SELECT COUNT(*) FROM jobs WHERE risk_checked_at IS NULL)
            + (SELECT COUNT(*) FROM companies WHERE risk_checked_at IS NULL) AS n`,
    );
    if (Number(rows[0].n) === 0) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  const { rows: firms } = await sql("SELECT risk_level FROM companies");
  assert.deepEqual(
    firms.map((c) => c.risk_level),
    ["rendah", "rendah"],
  );
  await sql("UPDATE jobs SET risk_level='tinggi' WHERE id=$1", [bahaya]);
  await sql("UPDATE jobs SET risk_level='sedang' WHERE id=$1", [perlu]);
  await sql("UPDATE jobs SET status='close' WHERE id=$1", [tutup]);
  await sql("UPDATE jobs SET moderated_at=NOW() WHERE id=$1", [diturunkan]);
  await sql(
    "UPDATE companies SET risk_level='tinggi' WHERE id=(SELECT company_id FROM jobs WHERE id=$1)",
    [perusahaanBahaya],
  );

  const rekom = (token = pelamar.token) =>
    call("/jobs/recommended", "GET", null, token);

  // Hanya untuk pelamar yang masuk.
  assert.equal((await call("/jobs/recommended")).code, 401);
  assert.equal((await rekom(perekrut.token)).code, 403);

  // Tanpa keahlian di profil: tidak ada rekomendasi, dan disebutkan yang kurang.
  const kosong = await rekom();
  assert.equal(kosong.code, 200);
  assert.deepEqual(kosong.body.data.jobs, []);
  assert.deepEqual(kosong.body.data.missing, ["minimal satu keahlian"]);

  const simpan = await call(
    "/profile/applicant",
    "PUT",
    {
      skills: ["SQL", "Python", "Excel"],
      experience_level: "junior",
      city: "Depok",
      preferred_city: "Jakarta",
      preferred_job_types: ["full-time"],
      expected_salary: 7000000,
    },
    pelamar.token,
  );
  assert.equal(simpan.code, 200);

  // Melamar satu lowongan.
  const pdf = await require("pdf-lib").PDFDocument.create();
  pdf.addPage().drawText("CV");
  const form = new FormData();
  form.append(
    "document",
    new Blob([await pdf.save()], { type: "application/pdf" }),
    "cv.pdf",
  );
  const doc = await (
    await fetch(base + "/documents", {
      method: "POST",
      headers: { Authorization: "Bearer " + pelamar.token },
      body: form,
    })
  ).json();
  const lamar = await call(
    "/applications",
    "POST",
    { job_id: sudahDilamar, document_id: doc.data.documentId },
    pelamar.token,
  );
  assert.equal(lamar.code, 201);

  const hasil = await rekom();
  assert.equal(hasil.code, 200);
  assert.deepEqual(hasil.body.data.missing, []);
  const ids = hasil.body.data.jobs.map((j) => j.id);
  // Paling cocok di atas. Gaji tersembunyi tidak membuat lowongan naik: dua
  // lowongan "Excel" sama skornya, jadi urutannya mengikuti yang terbaru.
  assert.deepEqual(ids, [terbaik, gajiRahasia, cukup]);
  for (const keluar of [
    tanpaKeahlian,
    bahaya,
    perlu,
    tutup,
    diturunkan,
    sudahDilamar,
    perusahaanBahaya,
  ])
    assert.ok(!ids.includes(keluar));

  const [satu, dua] = hasil.body.data.jobs;
  assert.equal(satu.company_name, "PT Rekomendasi Uji");
  assert.deepEqual(
    satu.match.reasons.map((r) => r.type),
    ["skills", "level", "city", "salary", "job_type"],
  );
  assert.deepEqual(satu.match.reasons[0].skills, ["SQL", "Python", "Excel"]);
  assert.ok(satu.match.score > dua.match.score);
  // Gaji yang disembunyikan tidak ikut terkirim dan tidak jadi alasan.
  assert.equal(dua.salary_min, null);
  assert.equal(dua.salary_max, null);
  assert.ok(!dua.match.reasons.some((r) => r.type === "salary"));
});
