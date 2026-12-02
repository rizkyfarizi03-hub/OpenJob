// Email notifikasi undangan melamar, memakai pola outbox yang sama dengan
// notifikasi lamaran: dicatat bersama undangan, lalu dikirim publisher ke RabbitMQ.
exports.up = (pgm) =>
  pgm.sql(`
  CREATE TABLE invitation_outbox (
    id uuid PRIMARY KEY,
    invitation_id varchar(50) NOT NULL REFERENCES candidate_invitations(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    published_at timestamptz,
    notified_at timestamptz,
    failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count >= 0),
    next_attempt_at timestamptz NOT NULL DEFAULT NOW(),
    failed_at timestamptz,
    last_error varchar(100)
  );
  CREATE INDEX invitation_outbox_retry_ready ON invitation_outbox(next_attempt_at)
    WHERE published_at IS NULL AND notified_at IS NULL AND failed_at IS NULL;`);
exports.down = (pgm) => pgm.sql("DROP TABLE invitation_outbox;");
