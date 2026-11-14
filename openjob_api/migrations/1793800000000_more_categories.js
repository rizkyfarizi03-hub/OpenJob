// Bidang pekerjaan yang lebih lengkap, mengikuti pengelompokan umum situs lowongan.
// ID kategori lama tetap dipakai, hanya namanya diperjelas.
const renamed = [
  ["category-design", "Desain & Kreatif", "Desain"],
  ["category-marketing", "Pemasaran", "Marketing"],
  ["category-finance", "Keuangan & Akuntansi", "Keuangan"],
  ["category-customer", "Layanan Pelanggan", "Customer Service"],
];
const added = [
  ["category-health", "Kesehatan & Medis"],
  ["category-education", "Pendidikan & Pelatihan"],
  ["category-media", "Media, Penulisan & Editor"],
  ["category-sales", "Penjualan"],
  ["category-hr", "Sumber Daya Manusia"],
  ["category-admin", "Administrasi & Perkantoran"],
  ["category-legal", "Hukum"],
  ["category-engineering", "Teknik & Konstruksi"],
  ["category-manufacturing", "Manufaktur & Produksi"],
  ["category-logistics", "Logistik & Transportasi"],
  ["category-retail", "Ritel"],
  ["category-hospitality", "Perhotelan, Restoran & Pariwisata"],
  ["category-agriculture", "Pertanian & Perikanan"],
  ["category-property", "Properti & Real Estat"],
  ["category-government", "Pemerintahan & Nirlaba"],
  ["category-security", "Keamanan"],
  ["category-beauty", "Kecantikan & Kebugaran"],
  ["category-other", "Lainnya"],
];
const quote = (text) => "'" + text.replace(/'/g, "''") + "'";
exports.up = (pgm) => {
  for (const [id, name, old] of renamed)
    pgm.sql(
      `UPDATE categories SET name=${quote(name)}, updated_at=NOW() WHERE id=${quote(id)} AND name=${quote(old)}`,
    );
  pgm.sql(
    "INSERT INTO categories(id,name) VALUES " +
      added.map(([id, name]) => `(${quote(id)},${quote(name)})`).join(",") +
      " ON CONFLICT (id) DO NOTHING",
  );
};
// Kategori tambahan tidak dihapus saat rollback karena mungkin sudah dipakai lowongan.
exports.down = (pgm) => {
  for (const [id, name, old] of renamed)
    pgm.sql(
      `UPDATE categories SET name=${quote(old)} WHERE id=${quote(id)} AND name=${quote(name)}`,
    );
};
