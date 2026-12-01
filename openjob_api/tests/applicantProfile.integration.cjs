const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("profil pelamar: isi, validasi, riwayat kerja, dan hanya terlihat oleh perekrut yang dilamar", async (t) => {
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
  const pelamar = await account("PelamarProfil");
  const lain = await account("PelamarLain");
  const perekrut = await account("PerekrutProfil", "employer");
  const perekrutLain = await account("PerekrutLain", "employer");
  const put = (body, token = pelamar.token) =>
    call("/profile/applicant", "PUT", body, token);

  // Harus login.
  assert.equal((await call("/profile/applicant")).code, 401);

  // Profil baru masih kosong.
  const kosong = await call("/profile/applicant", "GET", null, pelamar.token);
  assert.equal(kosong.code, 200);
  assert.equal(kosong.body.data.profile.headline, "");
  assert.deepEqual(kosong.body.data.profile.skills, []);
  assert.deepEqual(kosong.body.data.experiences, []);

  // Menyimpan profil; keahlian yang sama (beda huruf besar) disimpan sekali.
  const isi = {
    headline: "Fresh graduate Sistem Informasi",
    about: "Terbiasa mengolah data penjualan dengan Excel dan SQL.",
    city: "Depok",
    experience_level: "entry",
    education_level: "s1",
    major: "Sistem Informasi",
    school: "Universitas Gunadarma",
    skills: ["Excel", " SQL ", "excel", "Python"],
    preferred_job_types: ["full-time", "internship"],
    preferred_location_types: ["hybrid"],
    preferred_city: "Jakarta",
    expected_salary: 6000000,
    linkedin_url: "https://www.linkedin.com/in/contoh",
    github_url: "",
    portfolio_url: "https://contoh.dev",
  };
  assert.equal((await put(isi)).code, 200);
  const tersimpan = (
    await call("/profile/applicant", "GET", null, pelamar.token)
  ).body.data.profile;
  assert.equal(tersimpan.headline, isi.headline);
  assert.deepEqual(tersimpan.skills, ["Excel", "SQL", "Python"]);
  assert.deepEqual(tersimpan.preferred_job_types, ["full-time", "internship"]);
  assert.equal(tersimpan.expected_salary, 6000000);
  assert.equal(tersimpan.github_url, "");

  // Validasi: tautan hanya https, isian dibatasi, pilihan harus dari daftar.
  for (const salah of [
    { linkedin_url: "http://linkedin.com/in/contoh" },
    { portfolio_url: "javascript:alert(1)" },
    { about: "a".repeat(1001) },
    { headline: "a".repeat(121) },
    { skills: Array.from({ length: 21 }, (_, i) => "Skill " + i) },
    { skills: ["a".repeat(41)] },
    { education_level: "sd" },
    { experience_level: "ahli" },
    { preferred_job_types: ["paruh"] },
    { expected_salary: -1 },
  ])
    assert.equal(
      (await put({ ...isi, ...salah })).code,
      400,
      JSON.stringify(salah),
    );

  // Profil pelamar hanya untuk akun pelamar.
  assert.equal((await put(isi, perekrut.token)).code, 403);
  assert.equal(
    (await call("/profile/applicant", "GET", null, perekrut.token)).code,
    403,
  );

  // Riwayat kerja: bulan selesai tidak sebelum bulan mulai, mulai tidak di masa depan.
  const kerja = {
    title: "Staf Magang Data",
    company: "PT Contoh Data",
    start_month: "2025-02",
    end_month: "2025-08",
    is_current: false,
    description: "Membersihkan data penjualan mingguan.",
  };
  const tambah = (body, token = pelamar.token) =>
    call("/profile/experiences", "POST", body, token);
  const dibuat = await tambah(kerja);
  assert.equal(dibuat.code, 201);
  const kerjaId = dibuat.body.data.id;
  assert.equal(
    (await tambah({ ...kerja, end_month: "2024-12" })).code,
    400,
    "selesai sebelum mulai",
  );
  const depan = new Date();
  depan.setMonth(depan.getMonth() + 2);
  assert.equal(
    (
      await tambah({
        ...kerja,
        start_month: depan.toISOString().slice(0, 7),
        end_month: "",
      })
    ).code,
    400,
    "mulai di masa depan",
  );
  assert.equal(
    (await tambah({ ...kerja, is_current: true, end_month: "2025-08" })).code,
    400,
    "masih bekerja tapi ada bulan selesai",
  );
  const masih = await tambah({
    ...kerja,
    title: "Admin Data",
    start_month: "2025-09",
    end_month: "",
    is_current: true,
  });
  assert.equal(masih.code, 201);
  // Pekerjaan yang masih berjalan tampil paling atas.
  const daftar = (await call("/profile/applicant", "GET", null, pelamar.token))
    .body.data.experiences;
  assert.deepEqual(
    daftar.map((e) => e.title),
    ["Admin Data", "Staf Magang Data"],
  );
  assert.equal(daftar[1].start_month, "2025-02");
  assert.equal(daftar[0].end_month, "");
  // Ubah dan hapus hanya milik sendiri.
  assert.equal(
    (
      await call(
        "/profile/experiences/" + kerjaId,
        "PUT",
        { ...kerja, title: "Magang Analis Data" },
        pelamar.token,
      )
    ).code,
    200,
  );
  assert.equal(
    (await call("/profile/experiences/" + kerjaId, "DELETE", null, lain.token))
      .code,
    404,
  );
  assert.equal(
    (await call("/profile/experiences/" + kerjaId, "PUT", kerja, lain.token))
      .code,
    404,
  );

  // Melamar, lalu perekrut melihat ringkasan profil di detail lamaran.
  await call(
    "/companies",
    "POST",
    { name: "PT Uji Profil", location: "Jakarta" },
    perekrut.token,
  );
  const job = (
    await call(
      "/jobs",
      "POST",
      {
        category_id: "category-admin",
        title: "Analis Data Junior",
        description:
          "Mengolah data penjualan harian, menyusun laporan mingguan, dan membantu tim keuangan membaca tren. Lulusan S1 semua jurusan, menguasai Excel.",
        job_type: "full-time",
        experience_level: "entry",
        location_type: "hybrid",
        location_city: "Jakarta",
      },
      perekrut.token,
    )
  ).body.data.id;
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
    { job_id: job, document_id: doc.data.documentId },
    pelamar.token,
  );
  assert.equal(lamar.code, 201);
  const appId = lamar.body.data.id;
  const lihat = (token) => call("/applications/" + appId, "GET", null, token);
  const detail = (await lihat(perekrut.token)).body.data;
  const ringkas = detail.applicant_profile;
  assert.equal(ringkas.headline, isi.headline);
  assert.equal(ringkas.school, "Universitas Gunadarma");
  assert.deepEqual(ringkas.skills, ["Excel", "SQL", "Python"]);
  assert.deepEqual(
    ringkas.experiences.map((e) => e.title),
    ["Admin Data", "Magang Analis Data"],
  );
  // Gaji harapan dan preferensi kerja hanya untuk pencocokan, tidak untuk perekrut.
  for (const rahasia of [
    "expected_salary",
    "preferred_job_types",
    "preferred_location_types",
    "preferred_city",
    // Status Open to Work tidak ditampilkan di lamaran.
    "open_to_work",
    "open_to_work_until",
  ])
    assert.equal(rahasia in ringkas, false, rahasia);
  assert.equal(JSON.stringify(detail).includes("6000000"), false);
  // Perekrut lain tidak bisa membuka lamaran ini.
  assert.equal((await lihat(perekrutLain.token)).code, 404);

  // Perubahan profil langsung terlihat oleh perekrut, walaupun detail lamaran di-cache.
  assert.equal(
    (await put({ ...isi, headline: "Analis data pemula" })).code,
    200,
  );
  assert.equal(
    (await lihat(perekrut.token)).body.data.applicant_profile.headline,
    "Analis data pemula",
  );
  // Riwayat kerja yang dihapus juga langsung hilang dari tampilan perekrut.
  assert.equal(
    (
      await call(
        "/profile/experiences/" + kerjaId,
        "DELETE",
        null,
        pelamar.token,
      )
    ).code,
    200,
  );
  assert.deepEqual(
    (await lihat(perekrut.token)).body.data.applicant_profile.experiences.map(
      (e) => e.title,
    ),
    ["Admin Data"],
  );

  // Paling banyak 20 riwayat kerja per akun.
  for (let i = 0; i < 20; i++)
    assert.equal((await tambah(kerja, lain.token)).code, 201);
  const penuh = await tambah(kerja, lain.token);
  assert.equal(penuh.code, 409);
  assert.match(penuh.body.message, /20/);
});
