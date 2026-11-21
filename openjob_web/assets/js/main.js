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
    if (state.demo)
      $("#demo-banner").textContent =
        "Mode demo: data contoh di database sementara. Tidak menggunakan data PostgreSQL Anda.";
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
