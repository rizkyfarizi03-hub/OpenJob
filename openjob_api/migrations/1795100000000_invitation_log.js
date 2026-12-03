// Catatan undangan per perusahaan untuk batas harian. Tidak terhubung ke lowongan,
// jadi menghapus lowongan (yang ikut menghapus undangannya) tidak mengembalikan jatah.
exports.up = (pgm) =>
  pgm.sql(`
  CREATE TABLE company_invitation_log (
    id uuid PRIMARY KEY,
    company_id varchar(50) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT NOW()
  );
  CREATE INDEX company_invitation_log_recent ON company_invitation_log(company_id, created_at);
  INSERT INTO company_invitation_log(id, company_id, created_at)
    SELECT gen_random_uuid(), company_id, created_at FROM candidate_invitations
    WHERE created_at > NOW() - INTERVAL '1 day';`);
exports.down = (pgm) => pgm.sql("DROP TABLE company_invitation_log;");
