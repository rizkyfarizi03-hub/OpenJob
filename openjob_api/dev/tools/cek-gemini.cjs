// Cek koneksi ke Gemini tanpa menampilkan API key: node dev/tools/cek-gemini.cjs
require("dotenv").config();
const dns = require("dns").promises;
const key = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
const cadangan = ["gemini-flash-lite-latest", "gemini-2.5-flash"];
const host = "https://generativelanguage.googleapis.com/v1beta";
const timed = async (label, fn) => {
  const start = Date.now();
  try {
    const result = await fn();
    console.log(
      "OK   ",
      label,
      "(" + (Date.now() - start) + " ms)",
      result ?? "",
    );
    return true;
  } catch (e) {
    console.log(
      "GAGAL",
      label,
      "(" + (Date.now() - start) + " ms)",
      e.cause?.code || e.message,
    );
    return false;
  }
};
(async () => {
  console.log(
    "Key terbaca:",
    key ? "ya, " + key.length + " karakter" : "TIDAK",
  );
  console.log("Model:", model);
  if (!key) return;
  await timed("DNS generativelanguage.googleapis.com", async () =>
    (await dns.lookup("generativelanguage.googleapis.com", { all: true }))
      .map((a) => a.address)
      .join(", "),
  );
  await timed("Daftar model", async () => {
    const r = await fetch(host + "/models?pageSize=200", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(20000),
    });
    const body = await r.json();
    if (!r.ok)
      throw new Error("HTTP " + r.status + " " + (body.error?.message || ""));
    return body.models
      .map((m) => m.name.replace("models/", ""))
      .filter((n) => n.includes("flash"))
      .join(", ");
  });
  await timed("Pertanyaan singkat ke " + model, async () => {
    const r = await fetch(
      host + "/models/" + encodeURIComponent(model) + ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: "Jawab satu kata: halo" }] }],
        }),
      },
    );
    const body = await r.json();
    if (!r.ok)
      throw new Error("HTTP " + r.status + " " + (body.error?.message || ""));
    return JSON.stringify(body.candidates?.[0]?.content?.parts?.[0]?.text);
  });
  for (const m of cadangan)
    await timed("Pertanyaan singkat ke " + m + " (cadangan)", async () => {
      const r = await fetch(host + "/models/" + m + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: "Jawab satu kata: halo" }] }],
        }),
      });
      const body = await r.json();
      if (!r.ok)
        throw new Error("HTTP " + r.status + " " + (body.error?.message || ""));
      return JSON.stringify(body.candidates?.[0]?.content?.parts?.[0]?.text);
    });
})();
