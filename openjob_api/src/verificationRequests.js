const { randomUUID } = require("crypto");
const tokens = require("./resetTokens");
function configured() {
  try {
    tokens.key();
    tokens.baseUrl();
    return true;
  } catch {
    return false;
  }
}
// Email verifikasi akun paling banyak 10 per akun per 24 jam (daftar, kirim ulang,
// dan ganti email digabung), supaya fitur ganti email tidak bisa dipakai untuk
// mengirim email OpenJob ke alamat orang lain berulang-ulang.
const ACCOUNT_MAIL_PER_DAY = 10;
async function dailyLimitReached(db, userId) {
  const { rows } = await db.query(
    "SELECT COUNT(*)::int AS n FROM email_verification_requests WHERE user_id=$1 AND company_id IS NULL AND created_at > NOW() - INTERVAL '1 day'",
    [userId],
  );
  return rows[0].n >= ACCOUNT_MAIL_PER_DAY;
}
async function enqueue(db, user) {
  const id = randomUUID(),
    token = tokens.tokenFor(id, "email-verification");
  await db.query(
    "UPDATE email_verification_requests SET invalidated_at=NOW() WHERE user_id=$1 AND company_id IS NULL AND used_at IS NULL AND invalidated_at IS NULL",
    [user.id],
  );
  await db.query(
    "INSERT INTO email_verification_requests(id,user_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,NOW()+INTERVAL '24 hours')",
    [id, user.id, user.email, tokens.hash(token)],
  );
}
// Penyedia email gratisan tidak membuktikan bahwa alamat itu milik perusahaan.
const FREE_MAIL =
  /@(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|icloud|me|aol|proton|protonmail|pm|gmx|mail|zoho|yandex|tutanota)\.[a-z.]+$/i;
const isFreeMail = (email) => FREE_MAIL.test(String(email || "").trim());
// Permintaan verifikasi untuk email resmi perusahaan; tautannya dikirim ke email itu.
async function enqueueCompany(db, company, userId) {
  const id = randomUUID(),
    token = tokens.tokenFor(id, "email-verification");
  await db.query(
    "UPDATE email_verification_requests SET invalidated_at=NOW() WHERE company_id=$1 AND used_at IS NULL AND invalidated_at IS NULL",
    [company.id],
  );
  await db.query(
    "INSERT INTO email_verification_requests(id,user_id,company_id,email,token_hash,expires_at) VALUES($1,$2,$3,$4,$5,NOW()+INTERVAL '24 hours')",
    [id, userId, company.id, company.email, tokens.hash(token)],
  );
}
module.exports = {
  dailyLimitReached,
  configured,
  enqueue,
  enqueueCompany,
  isFreeMail,
};
