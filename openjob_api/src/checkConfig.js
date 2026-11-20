// Pemeriksaan .env sebelum server menyala, supaya situs tidak berjalan dengan secret
// kosong, terlalu pendek, atau masih berisi contoh dari .env.example.
function weakness(name, value) {
  if (!value) return name + " belum diisi.";
  if (/^(GANTI_|ISI_)/.test(value))
    return name + " masih berisi nilai contoh dari .env.example.";
  if (Buffer.byteLength(value, "utf8") < 32)
    return name + " terlalu pendek (minimal 32 karakter acak).";
  return null;
}

function problems(env = process.env) {
  const found = [
    weakness("ACCESS_TOKEN_KEY", env.ACCESS_TOKEN_KEY),
    weakness("REFRESH_TOKEN_KEY", env.REFRESH_TOKEN_KEY),
  ];
  if (env.ACCESS_TOKEN_KEY && env.ACCESS_TOKEN_KEY === env.REFRESH_TOKEN_KEY)
    found.push("ACCESS_TOKEN_KEY dan REFRESH_TOKEN_KEY harus berbeda.");
  // Kosong berarti email verifikasi dan reset password dimatikan.
  if (env.PASSWORD_RESET_KEY)
    found.push(weakness("PASSWORD_RESET_KEY", env.PASSWORD_RESET_KEY));
  return found.filter(Boolean);
}

module.exports = { problems };
