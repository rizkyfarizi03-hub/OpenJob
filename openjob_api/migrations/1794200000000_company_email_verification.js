// Permintaan verifikasi email resmi perusahaan memakai tabel dan antrean yang sama
// dengan verifikasi email akun. company_id terisi berarti yang diverifikasi adalah
// email perusahaan, bukan email akun.
exports.up = (pgm) =>
  pgm.sql(`ALTER TABLE email_verification_requests
    ADD COLUMN company_id varchar(50) REFERENCES companies(id) ON DELETE CASCADE;
  CREATE INDEX email_verification_company ON email_verification_requests(company_id)
    WHERE company_id IS NOT NULL;`);
exports.down = (pgm) =>
  pgm.sql(`DROP INDEX email_verification_company;
  ALTER TABLE email_verification_requests DROP COLUMN company_id;`);
