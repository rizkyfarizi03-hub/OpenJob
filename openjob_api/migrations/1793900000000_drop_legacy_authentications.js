// Tabel token versi lama. Sesi login sudah dipindah ke auth_sessions dan tabel ini
// dikosongkan oleh migrasi sessions, jadi tidak ada data yang hilang.
exports.up = (pgm) => pgm.sql("DROP TABLE IF EXISTS authentications;");
exports.down = (pgm) =>
  pgm.sql(`CREATE TABLE IF NOT EXISTS authentications (
    token text PRIMARY KEY,
    user_id varchar(50) NOT NULL REFERENCES users(id) ON DELETE CASCADE
  );`);
