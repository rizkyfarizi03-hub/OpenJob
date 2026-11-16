// Hasil penilaian perusahaan (sama seperti lowongan) dan laporan lowongan dari pengguna.
exports.up = (pgm) =>
  pgm.sql(`ALTER TABLE companies
    ADD COLUMN risk_level varchar(10) CHECK (risk_level IN ('rendah','sedang','tinggi')),
    ADD COLUMN risk_reasons jsonb NOT NULL DEFAULT '[]',
    ADD COLUMN risk_source varchar(10),
    ADD COLUMN risk_checked_at timestamptz;
  CREATE TABLE job_reports (
    id uuid PRIMARY KEY,
    job_id varchar(50) NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    user_id varchar(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason varchar(30) NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT NOW(),
    UNIQUE (job_id, user_id)
  );
  CREATE INDEX job_reports_created ON job_reports(created_at DESC);`);
exports.down = (pgm) =>
  pgm.sql(`DROP TABLE job_reports;
  ALTER TABLE companies DROP COLUMN risk_level, DROP COLUMN risk_reasons,
    DROP COLUMN risk_source, DROP COLUMN risk_checked_at;`);
