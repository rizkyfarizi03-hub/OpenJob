// Pembatas percobaan di memori proses, dipakai login dan unggahan CV.
// - Percobaan dipesan (reserve) SEBELUM pekerjaan async dimulai, supaya
//   permintaan serentak tidak bisa lolos bersamaan.
// - Ukuran penyimpanan dibatasi; entri tertua dibuang bila penuh, dan entri
//   kedaluwarsa dibersihkan paling sering sekali per menit (bukan tiap permintaan).

const SWEEP_EVERY = 60 * 1000;

function createLimiter({ maxEntries = 10000 } = {}) {
  const entries = new Map();
  let lastSweep = 0;
  const live = (key, now) => {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.until <= now) {
      entries.delete(key);
      return null;
    }
    return entry;
  };
  const sweep = (now) => {
    if (now - lastSweep < SWEEP_EVERY) return;
    lastSweep = now;
    for (const [key, entry] of entries)
      if (entry.until <= now) entries.delete(key);
  };
  return {
    count(key) {
      return live(key, Date.now())?.count || 0;
    },
    // Detik sampai jendela kunci ini berakhir (untuk header Retry-After).
    retryAfter(key) {
      const entry = live(key, Date.now());
      return entry ? Math.ceil((entry.until - Date.now()) / 1000) : 0;
    },
    reserve(key, windowMs) {
      const now = Date.now();
      sweep(now);
      let entry = live(key, now);
      if (!entry) {
        while (entries.size >= maxEntries)
          entries.delete(entries.keys().next().value);
        entry = { count: 0, until: now + windowMs };
        entries.set(key, entry);
      }
      entry.count++;
      let released = false;
      return {
        // Membatalkan satu pemesanan, misalnya saat login berhasil.
        release() {
          if (released) return;
          released = true;
          if (entry.count > 0) entry.count--;
        },
      };
    },
    size: () => entries.size,
  };
}

// Kunci per pengunjung: IPv4 apa adanya; IPv6 per awalan /64, karena satu
// pelanggan biasanya mendapat seluruh blok /64 dan bisa berganti alamat di dalamnya.
function clientKey(ip) {
  const addr = String(ip || "").replace(/^::ffff:/i, "");
  if (!addr.includes(":")) return addr;
  const [head, tail = ""] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = addr.includes("::")
    ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t]
    : addr.split(":");
  return (
    groups
      .slice(0, 4)
      .map((g) => parseInt(g || "0", 16).toString(16))
      .join(":") + "::/64"
  );
}

module.exports = { createLimiter, clientKey };
