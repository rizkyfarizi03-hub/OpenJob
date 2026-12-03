// Uji celah F10, F12, F14, F15 dari sisi lowongan: label harus mengikuti isi
// terbaru tanpa jeda, simpan ulang tanpa perubahan tidak memanggil Gemini, dan
// batas pemakaian Gemini tidak boleh menjadi cara menghapus label Bahaya.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSandbox } = require("../dev/sandbox.cjs");

test("penilaian lowongan: label langsung diperbarui dan hemat Gemini", async (t) => {
  const sandbox = await createSandbox();
  process.env.GEMINI_API_KEY = "kunci-uji";
  const realFetch = globalThis.fetch;
  const ai = { job: "rendah", delay: 0, jobCalls: 0, pending: 0 };
  globalThis.fetch = async (url, options) => {
    if (!String(url).includes("generativelanguage.googleapis.com"))
      return realFetch(url, options);
    const isJob = options.body.includes("<lowongan>");
    if (isJob) ai.jobCalls++;
    ai.pending++;
    await new Promise((r) => setTimeout(r, ai.delay));
    ai.pending--;
    const risiko = isJob ? ai.job : "rendah";
    const alasan = risiko === "rendah" ? [] : ["Pola penipuan menurut AI."];
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: { parts: [{ text: JSON.stringify({ risiko, alasan }) }] },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  const app = require("../src/server");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  t.after(async () => {
    globalThis.fetch = realFetch;
    delete process.env.GEMINI_API_KEY;
    await new Promise((r) => server.close(r));
    await sandbox.close();
  });
  const call = async (path, method = "GET", body, token) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const r = await realFetch(base + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    return { code: r.status, body: await r.json() };
  };
  const email = "perekrut-ai@example.com",
    password = "TestOpenJob123!";
  const reg = await call("/users", "POST", {
    name: "Perekrut AI",
    email,
    password,
    role: "employer",
  });
  await sandbox.pool.query(
    "UPDATE users SET email_verified_at=NOW() WHERE id=$1",
    [reg.body.data.id],
  );
  const token = (await call("/authentications", "POST", { email, password }))
    .body.data.accessToken;
  await call(
    "/companies",
    "POST",
    { name: "PT Uji Penilaian", location: "Jakarta" },
    token,
  );
  // Menunggu pemeriksaan di belakang layar selesai.
  const settle = async () => {
    for (let quiet = 0, i = 0; quiet < 4 && i < 200; i++) {
      await new Promise((r) => setTimeout(r, 25));
      quiet = ai.pending ? 0 : quiet + 1;
    }
  };
  const risk = async (id) =>
    (
      await sandbox.pool.query(
        "SELECT risk_level, risk_source FROM jobs WHERE id=$1",
        [id],
      )
    ).rows[0];
  const bersih =
    "Mengelola stok gudang, mencatat barang masuk dan keluar, serta menyiapkan laporan mingguan untuk kepala gudang.";
  const job = (
    await call(
      "/jobs",
      "POST",
      {
        category_id: "category-admin",
        title: "Staf Gudang",
        description: bersih,
        job_type: "full-time",
        experience_level: "junior",
        location_type: "on-site",
      },
      token,
    )
  ).body.data.id;
  await settle();
  assert.equal((await risk(job)).risk_level, "rendah");
  const before = ai.jobCalls;

  // Simpan ulang tanpa perubahan isi tidak memanggil Gemini lagi.
  await call(
    "/jobs/" + job,
    "PUT",
    { title: "Staf Gudang", description: bersih },
    token,
  );
  await call("/jobs/" + job, "PUT", { salary_max: 6000000 }, token);
  await settle();
  assert.equal(ai.jobCalls, before);

  // F14: isi penipuan yang jelas langsung berlabel Bahaya saat respons edit diterima,
  // tanpa menunggu Gemini yang lambat.
  ai.delay = 400;
  const edited = await call(
    "/jobs/" + job,
    "PUT",
    {
      description:
        bersih +
        " Pelamar wajib transfer biaya pendaftaran ke rekening panitia sebelum mulai.",
    },
    token,
  );
  assert.equal(edited.code, 200);
  assert.equal((await risk(job)).risk_level, "tinggi");
  await settle();
  ai.delay = 0;

  // Gemini menilai Bahaya; perubahan kecil berturut-turut sampai jatah Gemini habis
  // tidak boleh menurunkan label ke hasil aturan saja.
  ai.job = "tinggi";
  const kalimat = [
    "Jam kerja fleksibel.",
    "Bisa mulai minggu depan.",
    "Ada uang makan.",
    "Lokasi dekat stasiun.",
  ];
  for (const tambahan of kalimat) {
    await call(
      "/jobs/" + job,
      "PUT",
      { description: bersih + " " + tambahan },
      token,
    );
    await settle();
  }
  assert.ok(
    ai.jobCalls - before <= 3,
    "panggilan Gemini: " + (ai.jobCalls - before),
  );
  assert.deepEqual(await risk(job), {
    risk_level: "tinggi",
    risk_source: "ai",
  });
});
