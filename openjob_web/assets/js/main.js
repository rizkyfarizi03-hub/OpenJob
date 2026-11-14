"use strict";
// Titik mulai: memuat sesi, status server, lalu halaman pertama.
window.addEventListener("hashchange", route);
async function loadBookmarks() {
  if (state.user && state.user.role === "user") {
    try {
      state.bookmarks = new Set(
        (await api("/bookmarks")).bookmarks.map((b) => b.job_id),
      );
    } catch {
      state.bookmarks = new Set();
    }
  } else {
    state.bookmarks = new Set();
  }
}
async function start() {
  try {
    const health = await api("/health");
    state.demo = health.demo;
    state.publicDemo = health.publicDemo;
    state.features = health.features || {};
    if (health.publicDemo)
      $("#demo-banner").textContent =
        "PROYEK PORTOFOLIO · Semua perusahaan dan lowongan di sini fiktif. Jangan unggah CV atau data pribadi asli.";
    else if (health.localQa)
      $("#demo-banner").textContent =
        "PENGUJIAN LOKAL · Data tersimpan setelah restart. Gunakan akun dan CV buatan. Email masuk ke Mailpit lokal (port 8025), bukan ke inbox asli.";
    else if (state.demo)
      $("#demo-banner").textContent =
        "MODE DEMO · Data contoh di database sementara. Tidak menggunakan data PostgreSQL Anda." +
        (health.features?.demoMail
          ? " Email demo masuk ke Mailpit lokal (port 8025), bukan ke inbox email asli."
          : "");
  } catch {}
  if (state.token) {
    try {
      state.user = await api("/profile");
      await loadBookmarks();
    } catch {
      clearSession();
    }
  }
  await route();
}
start();
