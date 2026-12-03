// Uji celah F10, F12, F15: panggilan Gemini (kuota gratis) tidak boleh bisa
// dihabiskan dengan menyimpan ulang lowongan atau perusahaan berkali-kali.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

let calls, realFetch;
beforeEach(() => {
  calls = 0;
  realFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "kunci-uji";
  globalThis.fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify({
        candidates: [
          { content: { parts: [{ text: '{"risiko":"rendah","alasan":[]}' }] } },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  delete require.cache[require.resolve("../src/ai/gemini")];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENJOB_AI_PER_HOUR;
});

test("isi yang sama tidak dinilai ulang ke Gemini", async () => {
  const gemini = require("../src/ai/gemini");
  for (let i = 0; i < 5; i++)
    await gemini.nilai("pemeriksaan-lowongan", "lowongan", "Teks sama", {
      subject: "job:a",
    });
  assert.equal(calls, 1);
});

test("satu lowongan paling banyak 3 penilaian Gemini per jam", async () => {
  const gemini = require("../src/ai/gemini");
  const results = [];
  for (let i = 0; i < 5; i++)
    results.push(
      await gemini
        .nilai("pemeriksaan-lowongan", "lowongan", "Versi " + i, {
          subject: "job:b",
        })
        .then(
          () => "ok",
          (e) => e.code,
        ),
    );
  assert.equal(calls, 3);
  assert.deepEqual(results, ["ok", "ok", "ok", "AI_THROTTLED", "AI_THROTTLED"]);
  // Lowongan lain tidak ikut tertahan.
  await gemini.nilai("pemeriksaan-lowongan", "lowongan", "Lain", {
    subject: "job:c",
  });
  assert.equal(calls, 4);
});

test("batas global penilaian Gemini per jam", async () => {
  process.env.OPENJOB_AI_PER_HOUR = "2";
  const gemini = require("../src/ai/gemini");
  const codes = [];
  for (let i = 0; i < 4; i++)
    codes.push(
      await gemini
        .nilai("pemeriksaan-perusahaan", "perusahaan", "Perusahaan " + i, {
          subject: "company:" + i,
        })
        .then(
          () => "ok",
          (e) => e.code,
        ),
    );
  assert.equal(calls, 2);
  assert.deepEqual(codes, ["ok", "ok", "AI_THROTTLED", "AI_THROTTLED"]);
});
