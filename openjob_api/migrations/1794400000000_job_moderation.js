// Admin bisa menurunkan lowongan; pemiliknya tidak bisa membukanya kembali sampai dipulihkan.
exports.up = (pgm) =>
  pgm.sql(`ALTER TABLE jobs
    ADD COLUMN moderated_at timestamptz,
    ADD COLUMN moderated_by varchar(50) REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN moderation_note text NOT NULL DEFAULT '';`);
exports.down = (pgm) =>
  pgm.sql(`ALTER TABLE jobs DROP COLUMN moderated_at, DROP COLUMN moderated_by,
    DROP COLUMN moderation_note;`);
