// Tiga tingkat risiko yang dipakai semua pemeriksaan, dari paling ringan.
const LEVELS = ["rendah", "sedang", "tinggi"];
const higher = (a, b) => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b);
module.exports = { LEVELS, higher };
