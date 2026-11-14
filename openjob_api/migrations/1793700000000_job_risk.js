// Hasil pemeriksaan lowongan mencurigakan. NULL berarti lowongan belum diperiksa.
exports.up = (pgm) =>
  pgm.sql(`ALTER TABLE jobs
    ADD COLUMN risk_level varchar(10) CHECK (risk_level IN ('rendah','sedang','tinggi')),
    ADD COLUMN risk_reasons jsonb NOT NULL DEFAULT '[]',
    ADD COLUMN risk_source varchar(10),
    ADD COLUMN risk_checked_at timestamptz;`);
exports.down = (pgm) =>
  pgm.sql(`ALTER TABLE jobs DROP COLUMN risk_level, DROP COLUMN risk_reasons,
    DROP COLUMN risk_source, DROP COLUMN risk_checked_at;`);
