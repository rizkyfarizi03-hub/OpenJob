const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

// Kunci yang tidak boleh pernah sampai ke perusahaan lewat pencarian kandidat.
const PRIVATE = [
  "user_id",
  "email",
  "name",
  "expected_salary",
  "preferred_job_types",
  "preferred_location_types",
  "preferred_city",
  "open_to_work_until",
];

test("cari kandidat: akses, privasi, filter, dan pencocokan lowongan", async (t) => {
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
  const sql = (q, v) => sandbox.pool.query(q, v);
  const account = async (name, role = "user") => {
    const email = name.toLowerCase().replace(/\W/g, "") + "@example.com",
      password = "TestOpenJob123!";
    const reg = await call("/users", "POST", { name, email, password, role });
    assert.equal(reg.code, 201);
    await sql("UPDATE users SET email_verified_at=NOW() WHERE id=$1", [
      reg.body.data.id,
    ]);
    const login = await call("/authentications", "POST", { email, password });
    return { id: reg.body.data.id, token: login.body.data.accessToken };
  };
  const company = async (owner, name, domain) => {
    const r = await call(
      "/companies",
      "POST",
      {
        name,
        location: "Jakarta",
        description:
          "Perusahaan ritel dengan toko di Jabodetabek dan tim data di kantor pusat Jakarta.",
        website: "https://" + domain,
        email: "hr@" + domain,
      },
      owner.token,
    );
    assert.equal(r.code, 201);
    return r.body.data.id;
  };

  const resmi = await account("Perekrut Resmi", "employer");
  const belum = await account("Perekrut Belum", "employer");
  const berlabel = await account("Perekrut Berlabel", "employer");
  const idResmi = await company(
    resmi,
    "PT Kandidat Resmi",
    "kandidat-resmi.example",
  );
  await company(belum, "PT Belum Verifikasi", "belum-verifikasi.example");
  const idBerlabel = await company(berlabel, "PT Berlabel", "berlabel.example");

  const pelamar = async (name, profile, open = true) => {
    const a = await account(name);
    const r = await call("/profile/applicant", "PUT", profile, a.token);
    assert.equal(r.code, 200);
    if (open)
      assert.equal(
        (await call("/profile/open-to-work", "PUT", { enabled: true }, a.token))
          .code,
        200,
      );
    return a;
  };
  const budi = await pelamar("Budi Santoso Wijaya", {
    headline: "Analis data junior",
    city: "Depok",
    experience_level: "junior",
    skills: ["SQL", "Python"],
    // Data privat: tidak boleh terlihat dan tidak boleh memengaruhi urutan.
    expected_salary: 9000000,
    preferred_city: "Jakarta",
    preferred_job_types: ["full-time"],
  });
  const sari = await pelamar("Sari Dewi", {
    headline: "Desainer produk",
    city: "Bandung",
    experience_level: "mid",
    skills: ["Figma", "Riset pengguna"],
  });
  const tertutup = await pelamar(
    "Tono Tertutup",
    {
      headline: "Analis data",
      city: "Jakarta",
      experience_level: "junior",
      skills: ["SQL"],
    },
    false,
  );

  // Tunggu penilaian perusahaan selesai, lalu tetapkan status verifikasi dan label.
  for (let i = 0; i < 100; i++) {
    const { rows } = await sql(
      "SELECT COUNT(*)::int AS n FROM companies WHERE risk_checked_at IS NULL",
    );
    if (rows[0].n === 0) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  await sql(
    "UPDATE companies SET email_verified_at=NOW(), risk_level='rendah' WHERE id=$1",
    [idResmi],
  );
  await sql(
    "UPDATE companies SET email_verified_at=NOW(), risk_level='sedang' WHERE id=$1",
    [idBerlabel],
  );

  const cari = (q = "", token = resmi.token) =>
    call("/candidates" + q, "GET", null, token);

  // Akses: hanya perekrut dengan perusahaan terverifikasi tanpa tanda bahaya.
  assert.equal((await call("/candidates")).code, 401);
  assert.equal((await cari("", budi.token)).code, 403);
  const tolak = await cari("", belum.token);
  assert.equal(tolak.code, 403);
  assert.match(tolak.body.message, /terverifikasi/);
  const tolakLabel = await cari("", berlabel.token);
  assert.equal(tolakLabel.code, 403);
  assert.match(tolakLabel.body.message, /tanda bahaya/);

  // Hanya kandidat Open to Work, tanpa data pribadi.
  const semua = await cari();
  assert.equal(semua.code, 200);
  const nama = semua.body.data.candidates.map((c) => c.display_name).sort();
  assert.deepEqual(nama, ["Budi W.", "Sari D."]);
  for (const c of semua.body.data.candidates) {
    for (const key of PRIVATE) assert.equal(key in c, false, key);
    assert.match(c.candidate_id, /^[0-9a-f-]{36}$/);
    assert.notEqual(c.candidate_id, budi.id);
    assert.ok(Array.isArray(c.experiences));
  }
  const raw = JSON.stringify(semua.body);
  for (const bocor of [
    "@example.com",
    "9000000",
    "Santoso",
    budi.id,
    tertutup.id,
  ])
    assert.equal(raw.includes(bocor), false, bocor);

  // Filter keahlian (tanpa beda huruf besar-kecil), kota, dan level.
  const namaDari = async (q) =>
    (await cari(q)).body.data.candidates.map((c) => c.display_name);
  assert.deepEqual(await namaDari("?skill=sql"), ["Budi W."]);
  assert.deepEqual(await namaDari("?city=bandung"), ["Sari D."]);
  assert.deepEqual(await namaDari("?level=mid"), ["Sari D."]);
  assert.equal((await cari("?level=tidak-ada")).code, 400);

  // Kandidat yang mematikan Open to Work langsung hilang dari pencarian.
  await call("/profile/open-to-work", "PUT", { enabled: false }, sari.token);
  assert.deepEqual(await namaDari(""), ["Budi W."]);
  await call("/profile/open-to-work", "PUT", { enabled: true }, sari.token);

  // Cocokkan dengan lowongan sendiri: urutan dan alasan hanya dari data publik.
  const job = (
    await call(
      "/jobs",
      "POST",
      {
        category_id: "category-admin",
        title: "Analis Data",
        description:
          "Mengolah data penjualan dengan SQL dan Python. Kantor di Jakarta, jam kerja 08.00 sampai 17.00.",
        job_type: "full-time",
        experience_level: "junior",
        location_type: "on-site",
        location_city: "Jakarta",
        salary_min: 8000000,
        salary_max: 10000000,
        is_salary_visible: true,
      },
      resmi.token,
    )
  ).body.data.id;
  const cocok = await cari("?job_id=" + job);
  assert.equal(cocok.code, 200);
  const [satu, dua] = cocok.body.data.candidates;
  assert.equal(satu.display_name, "Budi W.");
  // Kota Budi Depok; kota preferensi, tipe kerja, dan gaji harapannya privat,
  // jadi tidak boleh menjadi alasan.
  assert.deepEqual(
    satu.match.reasons.map((r) => r.type),
    ["skills", "level"],
  );
  assert.ok(satu.match.score > dua.match.score);
  // Lowongan milik perusahaan lain tidak bisa dipakai.
  const lain = await sql(
    "INSERT INTO jobs(id,owner_id,company_id,category_id,title,description,job_type,experience_level,location_type) VALUES('job-lain',$1,$2,'category-admin','Lain','Deskripsi','full-time','junior','remote') RETURNING id",
    [berlabel.id, idBerlabel],
  );
  assert.equal((await cari("?job_id=" + lain.rows[0].id)).code, 404);

  // --- Undangan melamar ---
  const cid = (nameShown, list) =>
    list.find((c) => c.display_name === nameShown).candidate_id;
  const daftar = (await cari()).body.data.candidates;
  const cidBudi = cid("Budi W.", daftar);
  const cidSari = cid("Sari D.", daftar);
  const undang = (candidate, body, token = resmi.token) =>
    call("/candidates/" + candidate + "/invitations", "POST", body, token);
  const pesan =
    "Halo, profil Anda cocok untuk tim data kami. Silakan lihat lowongannya.";

  // Pesan berisi tautan, nomor kontak, atau tanda penipuan ditolak.
  for (const isi of [
    "Info lengkap di bit.ly/data-kami",
    "Cek https://kandidat-resmi.example/karier",
    "Hubungi HRD di 0812 3456 7890 ya",
  ]) {
    const r = await undang(cidBudi, { job_id: job, message: isi });
    assert.equal(r.code, 400, isi);
    assert.match(r.body.message, /tautan atau nomor kontak/);
  }
  const penipuan = await undang(cidBudi, {
    job_id: job,
    message: "Sebelum mulai, transfer biaya pendaftaran ke rekening kami.",
  });
  assert.equal(penipuan.code, 400);
  assert.match(penipuan.body.message, /penipuan/);
  assert.equal(
    (await undang(cidBudi, { job_id: job, message: "x".repeat(501) })).code,
    400,
  );

  // Kandidat atau lowongan yang tidak memenuhi syarat.
  assert.equal(
    (await undang("00000000-0000-4000-8000-000000000000", { job_id: job }))
      .code,
    404,
  );
  assert.equal((await undang("bukan-uuid", { job_id: job })).code, 404);
  assert.equal((await undang(cidBudi, { job_id: lain.rows[0].id })).code, 404);
  const jobPerlu = (
    await sql(
      "INSERT INTO jobs(id,owner_id,company_id,category_id,title,description,job_type,experience_level,location_type,risk_level,risk_checked_at) VALUES('job-perlu',$1,$2,'category-admin','Perlu','Deskripsi','full-time','junior','remote','sedang',NOW()) RETURNING id",
      [resmi.id, idResmi],
    )
  ).rows[0].id;
  const tolakJob = await undang(cidBudi, { job_id: jobPerlu });
  assert.equal(tolakJob.code, 409);
  assert.match(tolakJob.body.message, /tidak bisa dipakai/);
  await call("/profile/open-to-work", "PUT", { enabled: false }, sari.token);
  assert.equal((await undang(cidSari, { job_id: job })).code, 404);
  await call("/profile/open-to-work", "PUT", { enabled: true }, sari.token);
  // Perusahaan yang tidak memenuhi syarat tidak bisa mengundang.
  assert.equal((await undang(cidBudi, { job_id: job }, belum.token)).code, 403);

  const kirim = await undang(cidBudi, { job_id: job, message: pesan });
  assert.equal(kirim.code, 201);
  // Undangan ikut dijadwalkan untuk email notifikasi.
  const outbox = await sql(
    "SELECT COUNT(*)::int AS n FROM invitation_outbox WHERE invitation_id=$1",
    [kirim.body.data.id],
  );
  assert.equal(outbox.rows[0].n, 1);
  assert.equal((await undang(cidBudi, { job_id: job })).code, 409);

  // Pelamar melihat undangan dan jumlah yang belum dibaca.
  assert.equal(
    (await call("/invitations/count", "GET", null, budi.token)).body.data
      .unseen,
    1,
  );
  assert.equal(
    (await call("/invitations", "GET", null, resmi.token)).code,
    403,
  );
  const masuk = await call("/invitations", "GET", null, budi.token);
  assert.equal(masuk.code, 200);
  const [inv] = masuk.body.data.invitations;
  assert.equal(inv.job_id, job);
  assert.equal(inv.job_title, "Analis Data");
  assert.equal(inv.company_name, "PT Kandidat Resmi");
  assert.equal(inv.message, pesan);
  assert.equal(inv.status, "pending");
  assert.equal(inv.job_risk_level, "rendah");
  assert.equal("invited_by" in inv, false);
  // Membuka daftar menandai undangan sudah dibaca.
  assert.equal(
    (await call("/invitations/count", "GET", null, budi.token)).body.data
      .unseen,
    0,
  );

  // Hanya penerima yang bisa menjawab, dan hanya sekali.
  const jawab = (id, token, status = "declined") =>
    call("/invitations/" + id, "PUT", { status }, token);
  assert.equal((await jawab(inv.id, sari.token)).code, 404);
  assert.equal((await jawab(inv.id, budi.token, "applied")).code, 400);
  assert.equal((await jawab(inv.id, budi.token)).code, 200);
  assert.equal((await jawab(inv.id, budi.token)).code, 409);

  // Perusahaan melihat status undangan di kartu kandidat.
  const statusDi = async (name) =>
    (await cari()).body.data.candidates.find((c) => c.display_name === name)
      .invitations;
  assert.deepEqual(await statusDi("Budi W."), [
    { job_id: job, job_title: "Analis Data", status: "declined" },
  ]);

  // Undangan berubah menjadi "applied" saat kandidat melamar lowongannya.
  assert.equal((await undang(cidSari, { job_id: job })).code, 201);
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
      headers: { Authorization: "Bearer " + sari.token },
      body: form,
    })
  ).json();
  assert.equal(
    (
      await call(
        "/applications",
        "POST",
        { job_id: job, document_id: doc.data.documentId },
        sari.token,
      )
    ).code,
    201,
  );
  assert.deepEqual(await statusDi("Sari D."), [
    { job_id: job, job_title: "Analis Data", status: "applied" },
  ]);

  // Batas 20 undangan per perusahaan per hari.
  const jobBaru = (
    await sql(
      "INSERT INTO jobs(id,owner_id,company_id,category_id,title,description,job_type,experience_level,location_type,risk_level,risk_checked_at) VALUES('job-batas',$1,$2,'category-admin','Batas','Deskripsi','full-time','junior','remote','rendah',NOW()) RETURNING id",
      [resmi.id, idResmi],
    )
  ).rows[0].id;
  // Akun pengisi dibuat langsung, supaya tidak terkena batas pendaftaran.
  for (let i = 0; i < 18; i++) {
    await sql(
      "INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$1,$2,'x','user')",
      ["isi-" + i, "isi" + i + "@example.com"],
    );
    await sql(
      "INSERT INTO candidate_invitations(id,company_id,job_id,user_id) VALUES($1,$2,'job-perlu',$1)",
      ["isi-" + i, idResmi],
    );
    await sql(
      "INSERT INTO company_invitation_log(id,company_id) VALUES(gen_random_uuid(),$1)",
      [idResmi],
    );
  }
  const batas = await undang(cidBudi, { job_id: jobBaru });
  assert.equal(batas.code, 429);
  // Celah F13: menghapus lowongan (undangannya ikut terhapus) tidak mengembalikan jatah.
  await sql("DELETE FROM jobs WHERE id='job-perlu'");
  assert.equal((await undang(cidBudi, { job_id: jobBaru })).code, 429);

  // --- Shortlist ---
  const simpan = (candidate, note, token = resmi.token) =>
    call("/candidates/" + candidate + "/shortlist", "PUT", { note }, token);
  const shortlist = (token = resmi.token) =>
    call("/candidates/shortlist", "GET", null, token);
  assert.equal((await shortlist(belum.token)).code, 403);
  assert.equal((await simpan(cidBudi, "x".repeat(501))).code, 400);
  assert.equal(
    (await simpan(cidBudi, "Kuat di SQL, cocok untuk tim data.")).code,
    200,
  );
  // Menyimpan lagi memperbarui catatan, bukan menggandakan.
  assert.equal((await simpan(cidBudi, "Kuat di SQL.")).code, 200);
  const isi = (await shortlist()).body.data.candidates;
  assert.equal(isi.length, 1);
  assert.equal(isi[0].candidate_id, cidBudi);
  assert.equal(isi[0].available, true);
  assert.equal(isi[0].display_name, "Budi W.");
  assert.equal(isi[0].note, "Kuat di SQL.");
  for (const key of PRIVATE) assert.equal(key in isi[0], false, key);
  assert.equal(
    (await cari()).body.data.candidates.find((c) => c.candidate_id === cidBudi)
      .shortlisted,
    true,
  );
  // Shortlist hanya terlihat oleh perusahaannya sendiri.
  const lainResmi = await account("Perekrut Kedua", "employer");
  const idKedua = await company(lainResmi, "PT Kedua", "kedua.example");
  await sql(
    "UPDATE companies SET email_verified_at=NOW(), risk_level='rendah', risk_checked_at=NOW() WHERE id=$1",
    [idKedua],
  );
  assert.deepEqual((await shortlist(lainResmi.token)).body.data.candidates, []);

  // Kandidat yang mematikan Open to Work tidak lagi terlihat isinya.
  await call("/profile/open-to-work", "PUT", { enabled: false }, budi.token);
  const tutup = (await shortlist()).body.data.candidates;
  assert.deepEqual(tutup, [
    { candidate_id: cidBudi, available: false, note: "Kuat di SQL." },
  ]);
  // Tidak bisa menambah kandidat yang tidak terbuka, tapi tetap bisa menghapusnya.
  assert.equal((await simpan(cidBudi, "")).code, 404);
  assert.equal(
    (
      await call(
        "/candidates/" + cidBudi + "/shortlist",
        "DELETE",
        null,
        resmi.token,
      )
    ).code,
    200,
  );
  assert.deepEqual((await shortlist()).body.data.candidates, []);
});
