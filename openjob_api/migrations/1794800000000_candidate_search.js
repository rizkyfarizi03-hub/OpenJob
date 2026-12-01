// Paket 4: perusahaan mencari kandidat Open to Work, mengundang melamar, dan
// menyimpan shortlist. candidate_id adalah ID acak untuk perusahaan, supaya
// ID akun pelamar tidak pernah terlihat.
exports.up = (pgm) =>
  pgm.sql(`
  ALTER TABLE applicant_profiles
    ADD COLUMN candidate_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE;

  CREATE TABLE candidate_invitations (
    id varchar(50) PRIMARY KEY,
    company_id varchar(50) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    job_id varchar(50) NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    user_id varchar(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    invited_by varchar(50) REFERENCES users(id) ON DELETE SET NULL,
    message text NOT NULL DEFAULT '',
    status varchar(10) NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','declined','applied')),
    created_at timestamptz NOT NULL DEFAULT NOW(),
    seen_at timestamptz,
    responded_at timestamptz,
    UNIQUE (job_id, user_id)
  );
  CREATE INDEX candidate_invitations_user ON candidate_invitations(user_id, created_at DESC);
  CREATE INDEX candidate_invitations_company ON candidate_invitations(company_id, created_at DESC);

  CREATE TABLE candidate_shortlists (
    company_id varchar(50) NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    user_id varchar(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT NOW(),
    PRIMARY KEY (company_id, user_id)
  );`);
exports.down = (pgm) =>
  pgm.sql(`
  DROP TABLE candidate_shortlists;
  DROP TABLE candidate_invitations;
  ALTER TABLE applicant_profiles DROP COLUMN candidate_id;`);
