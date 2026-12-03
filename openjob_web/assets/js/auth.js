"use strict";
// Masuk, daftar, lupa password, dan verifikasi email.
function auth(register, p) {
  return (
    '<div class="auth-layout"><aside class="auth-aside"><h2>Yang dijaga OpenJob untuk Anda</h2><ul>' +
    "<li>Setiap lowongan dicek dari tanda penipuan sebelum Anda melamar.</li>" +
    "<li>Lowongan berlabel Bahaya tidak menerima lamaran.</li>" +
    "<li>CV Anda hanya bisa dibuka perekrut lowongan yang Anda lamar.</li>" +
    '</ul></aside><section class="auth-form"><h2>' +
    (register ? "Buat akun" : "Masuk ke akun") +
    "</h2><p>" +
    (register
      ? "Satu akun untuk melamar kerja atau memasang lowongan."
      : "Gunakan email dan password akun OpenJob Anda.") +
    '</p><form data-form="' +
    (register ? "register" : "login") +
    '"><input type="hidden" name="next" value="' +
    esc(p.get("next") || "") +
    '">' +
    (register
      ? '<div class="role-options"><label><input type="radio" name="role" value="user" ' +
        (p.get("role") !== "employer" ? "checked" : "") +
        '> Saya mencari kerja</label><label><input type="radio" name="role" value="employer" ' +
        (p.get("role") === "employer" ? "checked" : "") +
        "> Saya merekrut</label></div>" +
        field(
          "name",
          "Nama lengkap",
          "text",
          "",
          'required maxlength="255" autocomplete="name"',
        )
      : "") +
    field(
      "email",
      "Alamat email",
      "email",
      "",
      'required autocomplete="email"',
    ) +
    field(
      "password",
      "Password",
      "password",
      "",
      // Saat masuk, password pendek cukup dijawab "Email atau password salah" oleh server.
      (register ? 'required minlength="8"' : "required") +
        ' maxlength="72" autocomplete="' +
        (register ? "new-password" : "current-password") +
        '"',
    ) +
    (register
      ? '<p class="tiny muted">Minimal 8 karakter. Jenis akun menentukan akses pelamar atau perekrut.</p>'
      : "") +
    formError +
    '<button class="btn full" type="submit">' +
    (register ? "Buat akun" : "Masuk") +
    "</button></form>" +
    (!register
      ? "<p>" +
        link("#/forgot-password", "Lupa password?", "text-link") +
        "</p>"
      : "") +
    '<p class="form-note">' +
    (register
      ? "Sudah punya akun? " +
        link(
          "#/login" +
            (p.get("next") ? "?next=" + encodeURIComponent(p.get("next")) : ""),
          "Masuk di sini",
          "",
        )
      : "Belum punya akun? " +
        link(
          "#/register" +
            (p.get("next") ? "?next=" + encodeURIComponent(p.get("next")) : ""),
          "Daftar sekarang",
          "",
        )) +
    "</p>" +
    (state.demo
      ? '<div class="notice">Akun contoh, password <strong>DemoOpenJob123!</strong><br>Pelamar: pelamar@example.com<br>Perekrut: perekrut@example.com<br>Admin: admin@example.com<br>Data demo hilang saat server dihentikan.</div>'
      : "") +
    "</section></div>"
  );
}
function passwordRecovery(reset) {
  if (reset && !resetToken)
    return (
      '<div class="container section">' +
      empty(
        "Tautan reset belum tersedia",
        "Buka tautan dari email Anda, atau minta tautan baru.",
        link("#/forgot-password", "Minta tautan baru"),
        "clock",
      ) +
      "</div>"
    );
  return (
    '<div class="container section"><section class="panel recovery-panel"><h1>' +
    (reset ? "Ganti password" : "Lupa password") +
    "</h1><p>" +
    (reset
      ? "Buat password baru untuk akun Anda. Setelah berhasil, seluruh sesi lama akan dikeluarkan."
      : "Masukkan email akun Anda. Kami akan mengirim tautan untuk mengganti password.") +
    '</p><form data-form="' +
    (reset ? "reset-password" : "forgot-password") +
    '">' +
    (reset
      ? field(
          "password",
          "Password baru",
          "password",
          "",
          'required minlength="8" maxlength="72" autocomplete="new-password"',
        ) +
        field(
          "confirmation",
          "Ulangi password baru",
          "password",
          "",
          'required minlength="8" maxlength="72" autocomplete="new-password"',
        )
      : field(
          "email",
          "Alamat email",
          "email",
          "",
          'required autocomplete="email"',
        )) +
    formError +
    '<button class="btn full">' +
    (reset ? "Simpan password baru" : "Kirim tautan reset") +
    "</button></form><p>" +
    link("#/login", "Kembali ke login", "text-link") +
    "</p></section></div>"
  );
}
function verificationPage() {
  let content;
  if (verificationToken)
    content =
      '<p>Konfirmasikan bahwa alamat email pada tautan ini milik Anda.</p><form data-form="verify-email">' +
      formError +
      '<button class="btn full">Verifikasi email saya</button></form>';
  else if (!state.user)
    content =
      "<p>Masuk ke akun Anda untuk meminta tautan verifikasi baru.</p>" +
      link("#/login?next=" + encodeURIComponent("/verify-email"), "Masuk");
  else if (state.user.email_verified_at)
    content =
      '<div class="notice">Email Anda sudah terverifikasi.</div>' +
      link(
        state.user.role === "user" ? "#/account" : "#/employer",
        "Kembali ke dashboard",
      );
  else
    content =
      "<p>Periksa email verifikasi yang dikirim ke <strong>" +
      esc(state.user.email) +
      '</strong>. Tautan berlaku 24 jam.</p><form data-form="send-verification">' +
      formError +
      '<button class="btn full">Kirim ulang email verifikasi</button><div class="verification-result" role="status"></div></form><p>' +
      link("#/account/profile", "Perbaiki alamat email", "text-link") +
      "</p>";
  return (
    '<div class="container section"><section class="panel recovery-panel"><h1>Verifikasi email</h1>' +
    content +
    "</section></div>"
  );
}
const needsVerification = () => state.user?.email_verified_at === null;
// Demo tidak mengirim email, jadi akun baru tidak bisa diverifikasi.
const mailUnavailable = () => state.demo;
const demoMailNote =
  "Mode demo ini tidak mengirim email, jadi akun baru tidak bisa diverifikasi. Untuk mencoba alur lengkap, masuk dengan akun contoh di halaman Masuk.";
function verificationNotice() {
  if (!needsVerification()) return "";
  return (
    '<div class="notice warn" role="status"><strong>Email belum diverifikasi.</strong> ' +
    (state.user.role === "user"
      ? "Anda sudah bisa melengkapi profil. Verifikasi diperlukan sebelum mengunggah CV dan mengirim lamaran. "
      : "Anda sudah bisa membuat profil perusahaan. Verifikasi diperlukan sebelum menerbitkan lowongan. ") +
    (mailUnavailable()
      ? demoMailNote
      : link("#/verify-email", "Verifikasi email", "text-link")) +
    "</div>"
  );
}
