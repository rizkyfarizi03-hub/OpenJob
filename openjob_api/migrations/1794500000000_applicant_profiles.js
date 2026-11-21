// Profil pelamar yang lebih lengkap dan riwayat kerjanya. Tabel users tidak diubah.
// Gaji harapan dan preferensi kerja hanya dipakai untuk pencocokan, tidak ditampilkan ke perekrut.
exports.up = (pgm) =>
  pgm.sql(`CREATE TABLE applicant_profiles (
    user_id varchar(50) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    headline varchar(120) NOT NULL DEFAULT '',
    about text NOT NULL DEFAULT '',
    city varchar(100) NOT NULL DEFAULT '',
    experience_level varchar(20)
      CHECK (experience_level IN ('entry','junior','mid','senior','lead')),
    education_level varchar(10)
      CHECK (education_level IN ('sma','d3','d4','s1','s2','s3')),
    major varchar(120) NOT NULL DEFAULT '',
    school varchar(160) NOT NULL DEFAULT '',
    skills jsonb NOT NULL DEFAULT '[]',
    preferred_job_types jsonb NOT NULL DEFAULT '[]',
    preferred_location_types jsonb NOT NULL DEFAULT '[]',
    preferred_city varchar(100) NOT NULL DEFAULT '',
    expected_salary integer CHECK (expected_salary >= 0),
    linkedin_url varchar(255) NOT NULL DEFAULT '',
    github_url varchar(255) NOT NULL DEFAULT '',
    portfolio_url varchar(255) NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT NOW()
  );
  CREATE TABLE applicant_experiences (
    id uuid PRIMARY KEY,
    user_id varchar(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title varchar(120) NOT NULL,
    company varchar(160) NOT NULL,
    start_month date NOT NULL,
    end_month date,
    is_current boolean NOT NULL DEFAULT false,
    description text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT NOW(),
    CHECK (end_month IS NULL OR end_month >= start_month),
    CHECK (NOT (is_current AND end_month IS NOT NULL))
  );
  CREATE INDEX applicant_experiences_user ON applicant_experiences(user_id);`);
exports.down = (pgm) =>
  pgm.sql(`DROP TABLE applicant_experiences; DROP TABLE applicant_profiles;`);
