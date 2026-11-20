// Akun admin ditentukan lewat ADMIN_EMAILS di .env (dipisah koma), bukan dipilih saat daftar.
// Email harus sudah terverifikasi. Bila ADMIN_EMAILS diisi, email yang dikeluarkan dari
// daftar kehilangan hak admin pada permintaan berikutnya.
function list() {
  return String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

// Menyamakan peran akun dengan ADMIN_EMAILS dan mengembalikan peran yang berlaku.
async function syncRole(db, account) {
  const admins = list();
  const listed =
    !!account.email_verified_at &&
    admins.includes(String(account.email).toLowerCase());
  let role = account.role;
  if (listed && role !== "admin") role = "admin";
  else if (!listed && role === "admin" && admins.length) role = "user";
  if (role !== account.role)
    await db.query("UPDATE users SET role=$1 WHERE id=$2", [role, account.id]);
  account.role = role;
  return role;
}

module.exports = { list, syncRole };
