// Penghubung ke Gemini untuk semua pemeriksaan AI.
// Aturan (instruksi) dibaca dari file .md di folder aturan, sehingga bisa diubah
// tanpa menyentuh kode. Data pengguna selalu dibungkus tag dan diperlakukan sebagai
// data, bukan perintah. Jawaban wajib JSON {risiko, alasan} dan divalidasi di sini.
const fs = require("fs");
const path = require("path");
const Joi = require("joi");
const { LEVELS } = require("./tingkat");

const cache = new Map();
function aturan(name) {
  if (!cache.has(name))
    cache.set(
      name,
      fs
        .readFileSync(path.join(__dirname, "aturan", name + ".md"), "utf8")
        .trim(),
    );
  return cache.get(name);
}

const answer = Joi.object({
  risiko: Joi.string()
    .valid(...LEVELS)
    .required(),
  alasan: Joi.array().items(Joi.string().trim().max(200)).max(3).required(),
}).unknown(true);

// Model dicoba berurutan. Model gratis kadang penuh (503) atau lambat, jadi
// pemeriksaan dilanjutkan ke model cadangan.
const models = () => [
  ...new Set(
    [
      process.env.GEMINI_MODEL,
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
      "gemini-2.5-flash",
    ].filter(Boolean),
  ),
];
const RETRY = new Set([429, 500, 502, 503, 504]);
const enabled = () => Boolean(process.env.GEMINI_API_KEY);

// Mengembalikan {level, reasons}, atau null bila GEMINI_API_KEY belum diisi.
async function nilai(namaAturan, tag, text) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const request = JSON.stringify({
    systemInstruction: { parts: [{ text: aturan(namaAturan) }] },
    contents: [
      {
        role: "user",
        parts: [
          {
            text:
              "<" +
              tag +
              ">\n" +
              // < dan > diganti agar teks tidak bisa menutup tag data.
              String(text)
                .slice(0, 12000)
                .replace(/</g, "‹")
                .replace(/>/g, "›") +
              "\n</" +
              tag +
              ">",
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          risiko: { type: "STRING", enum: LEVELS },
          alasan: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["risiko", "alasan"],
      },
    },
  });
  let lastError;
  for (const model of models()) {
    let response;
    try {
      response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          encodeURIComponent(model) +
          ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          signal: AbortSignal.timeout(12000),
          body: request,
        },
      );
    } catch (e) {
      lastError = new Error(model + ": " + (e.cause?.code || e.message));
      continue;
    }
    if (RETRY.has(response.status)) {
      lastError = new Error(model + ": HTTP " + response.status);
      continue;
    }
    if (!response.ok) throw new Error(model + ": HTTP " + response.status);
    const body = await response.json();
    const raw = body.candidates?.[0]?.content?.parts?.[0]?.text;
    const { error, value } = answer.validate(JSON.parse(raw || "null"));
    if (error) throw new Error("Jawaban Gemini tidak sesuai format");
    return {
      level: value.risiko,
      reasons: value.risiko === "rendah" ? [] : value.alasan,
    };
  }
  throw lastError;
}

module.exports = { nilai, enabled, aturan };
