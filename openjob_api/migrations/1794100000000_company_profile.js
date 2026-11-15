// Satu akun perekrut hanya mengelola satu perusahaan, dan profil perusahaan
// mendapat website serta email resmi yang bisa diverifikasi.
exports.up = (pgm) =>
  pgm.sql(`
  -- Bila satu akun terlanjur punya beberapa perusahaan, yang paling lama dipertahankan.
  -- Perusahaan lainnya tetap ada beserta lowongannya, hanya dilepas dari akun itu.
  UPDATE companies c SET owner_id=NULL
   WHERE owner_id IS NOT NULL AND EXISTS (
     SELECT 1 FROM companies o WHERE o.owner_id=c.owner_id
       AND (o.created_at, o.id) < (c.created_at, c.id));
  CREATE UNIQUE INDEX companies_one_per_owner ON companies(owner_id) WHERE owner_id IS NOT NULL;
  ALTER TABLE companies
    ADD COLUMN website varchar(255),
    ADD COLUMN email varchar(255),
    ADD COLUMN email_verified_at timestamptz;`);
exports.down = (pgm) =>
  pgm.sql(`DROP INDEX companies_one_per_owner;
  ALTER TABLE companies DROP COLUMN website, DROP COLUMN email, DROP COLUMN email_verified_at;`);
