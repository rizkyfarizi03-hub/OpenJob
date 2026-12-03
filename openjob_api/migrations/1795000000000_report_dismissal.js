// Admin bisa menolak laporan lowongan yang tidak berdasar. Laporan yang ditolak
// disimpan sebagai riwayat (pelapor tidak bisa melapor ulang lowongan yang sama),
// tapi tidak lagi dihitung dalam penilaian lowongan maupun perusahaan.
exports.up = (pgm) =>
  pgm.sql(`
  ALTER TABLE job_reports
    ADD COLUMN dismissed_at timestamptz,
    ADD COLUMN dismissed_by varchar(50) REFERENCES users(id) ON DELETE SET NULL;
  CREATE INDEX job_reports_active ON job_reports(job_id) WHERE dismissed_at IS NULL;`);
exports.down = (pgm) =>
  pgm.sql(`
  DROP INDEX job_reports_active;
  ALTER TABLE job_reports DROP COLUMN dismissed_by, DROP COLUMN dismissed_at;`);
