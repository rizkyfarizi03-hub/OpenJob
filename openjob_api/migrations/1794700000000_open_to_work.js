// Open to Work: kosong berarti tidak aktif; terisi berarti aktif sampai waktu itu (90 hari).
exports.up = (pgm) =>
  pgm.sql(
    `ALTER TABLE applicant_profiles ADD COLUMN open_to_work_until timestamptz;`,
  );
exports.down = (pgm) =>
  pgm.sql(`ALTER TABLE applicant_profiles DROP COLUMN open_to_work_until;`);
