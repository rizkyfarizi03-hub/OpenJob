// Tinjauan admin atas lowongan yang ditandai otomatis. Labelnya tidak diubah;
// lowongan kembali ke antrean bila diperiksa ulang setelah ditinjau.
exports.up = (pgm) =>
  pgm.sql(`ALTER TABLE jobs
    ADD COLUMN risk_reviewed_at timestamptz,
    ADD COLUMN risk_reviewed_by varchar(50) REFERENCES users(id) ON DELETE SET NULL;`);
exports.down = (pgm) =>
  pgm.sql(
    `ALTER TABLE jobs DROP COLUMN risk_reviewed_by, DROP COLUMN risk_reviewed_at;`,
  );
