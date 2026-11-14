// Gambar logo (PNG) dan CV (PDF) untuk data contoh, dibuat tanpa berkas dari luar.
const zlib = require("zlib");

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Bentuk tanda logo dalam koordinat -1..1; true berarti titik berada di dalam bentuk.
const shapes = {
  circle: (x, y) => x * x + y * y < 0.36,
  ring: (x, y) => {
    const r = x * x + y * y;
    return r < 0.42 && r > 0.16;
  },
  diamond: (x, y) => Math.abs(x) + Math.abs(y) < 0.62,
  triangle: (x, y) => y < 0.45 && y > -0.55 + 1.7 * Math.abs(x),
  plus: (x, y) =>
    (Math.abs(x) < 0.17 && Math.abs(y) < 0.58) ||
    (Math.abs(y) < 0.17 && Math.abs(x) < 0.58),
  bars: (x, y) =>
    [-0.36, 0, 0.36].some(
      (cx, i) => Math.abs(x - cx) < 0.12 && y < 0.5 && y > 0.25 - i * 0.35,
    ),
  sun: (x, y) => {
    const r = Math.hypot(x, y);
    const angle = Math.atan2(y, x);
    return r < 0.3 || (r < 0.62 && r > 0.4 && Math.cos(angle * 8) > 0.55);
  },
  leaf: (x, y) => {
    const u = (x + y) / Math.SQRT2,
      v = (x - y) / Math.SQRT2;
    return (
      (u * u) / 0.36 + (v * v) / 0.08 < 1 &&
      !(Math.abs(v) < 0.03 && Math.abs(u) < 0.5)
    );
  },
  wave: (x, y) =>
    [-0.3, 0.05, 0.4].some(
      (cy) => Math.abs(y - cy - 0.1 * Math.sin(x * 6)) < 0.08,
    ) && Math.abs(x) < 0.6,
  arrow: (x, y) =>
    (Math.abs(y) < 0.12 && x > -0.58 && x < 0.2) ||
    (x >= 0.05 && x < 0.6 && Math.abs(y) < 0.55 - (x - 0.05)),
  quote: (x, y) =>
    [-0.25, 0.25].some(
      (cx) =>
        (x - cx) ** 2 + (y + 0.08) ** 2 < 0.04 ||
        (y > -0.08 &&
          y < 0.38 &&
          x > cx - 0.05 &&
          x < cx + 0.17 - (y + 0.08) * 0.3),
    ),
  chat: (x, y) =>
    (Math.abs(x) < 0.55 && y > -0.45 && y < 0.25) ||
    (y >= 0.25 && y < 0.5 && x > -0.35 && x < -0.35 + (0.5 - y) * 1.2),
  code: (x, y) =>
    [-1, 1].some((side) => {
      const sx = side * x;
      return (
        sx > 0.08 && sx < 0.55 && Math.abs(Math.abs(y) - (0.55 - sx)) < 0.09
      );
    }),
  pixel: (x, y) => {
    const gx = Math.floor((x + 0.6) / 0.24),
      gy = Math.floor((y + 0.6) / 0.24);
    return (
      gx >= 0 &&
      gx < 5 &&
      gy >= 0 &&
      gy < 5 &&
      [0, 6, 8, 12, 16, 18, 24, 2, 10, 14, 22].includes(gy * 5 + gx)
    );
  },
};

// Logo 128x128: kotak membulat berwarna dengan satu tanda geometris di tengahnya.
function logoPng([background, mark, shape]) {
  const size = 128,
    bg = rgb(background),
    fg = rgb(mark),
    inside = shapes[shape] || shapes.circle;
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let px = 0; px < size; px++) {
      let markHits = 0,
        tileHits = 0;
      for (let s = 0; s < 16; s++) {
        const x = ((px + ((s % 4) + 0.5) / 4) / size) * 2 - 1;
        const y = ((py + (Math.floor(s / 4) + 0.5) / 4) / size) * 2 - 1;
        const corner =
          Math.max(Math.abs(x) - 0.7, 0) ** 2 +
          Math.max(Math.abs(y) - 0.7, 0) ** 2;
        if (corner < 0.09) {
          tileHits++;
          if (inside(x, y)) markHits++;
        }
      }
      const t = markHits / Math.max(tileHits, 1);
      const o = 1 + px * 4;
      for (let c = 0; c < 3; c++)
        row[o + c] = Math.round(bg[c] * (1 - t) + fg[c] * t);
      row[o + 3] = Math.round((tileHits / 16) * 255);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// CV satu halaman dengan nama, kontak, ringkasan, keahlian, dan riwayat kerja fiktif.
async function cvPdf({ name, city, headline, summary, skills, experience }) {
  const { PDFDocument, StandardFonts, rgb: color } = require("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("CV " + name);
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 780;
  const line = (
    text,
    { font = regular, size = 11, gap = 16, tone = 0.2 } = {},
  ) => {
    page.drawText(text, {
      x: 56,
      y,
      size,
      font,
      color: color(tone, tone, tone),
    });
    y -= gap;
  };
  const wrap = (text, width = 88) => {
    const words = text.split(" "),
      lines = [];
    let current = "";
    for (const word of words) {
      if ((current + " " + word).trim().length > width) {
        lines.push(current);
        current = word;
      } else current = (current + " " + word).trim();
    }
    if (current) lines.push(current);
    return lines;
  };
  line(name, { font: bold, size: 22, gap: 26, tone: 0.1 });
  line(headline + " - " + city, { size: 12, gap: 14, tone: 0.35 });
  line("Data contoh untuk demo OpenJob. Bukan orang sungguhan.", {
    size: 9,
    gap: 30,
    tone: 0.55,
  });
  line("Ringkasan", { font: bold, size: 13, gap: 18 });
  for (const text of wrap(summary)) line(text);
  y -= 12;
  line("Keahlian", { font: bold, size: 13, gap: 18 });
  for (const text of wrap(skills.join(", "))) line(text);
  y -= 12;
  line("Pengalaman", { font: bold, size: 13, gap: 18 });
  for (const [role, place, years, note] of experience) {
    line(role + " - " + place + " (" + years + ")", { font: bold, gap: 15 });
    for (const text of wrap(note)) line(text);
    y -= 8;
  }
  return Buffer.from(await doc.save());
}

module.exports = { logoPng, cvPdf, shapes };
