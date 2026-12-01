"use strict";
// Dasar: pemilih elemen, ikon, label, sesi, klien API, komponen formulir, dan header.
const $ = (s, r = document) => r.querySelector(s),
  main = $("#main"),
  dialog = $("#dialog");
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  leaf: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15Z"/><path d="M5 19 13 11"/>',
  shield:
    '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/>',
  bag: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V3h8v4M3 12h18M10 12v3h4v-3"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  design: '<path d="m4 17 1-5L16 1l6 6-11 11-5 1ZM13 4l6 6M3 22h18"/>',
  chart: '<path d="M4 20V4m0 16h17M8 16v-4m5 4V8m5 8V4"/>',
  users:
    '<circle cx="9" cy="7" r="4"/><path d="M2 21v-3a7 7 0 0 1 14 0v3m1-18a4 4 0 0 1 0 8m3 10v-3a7 7 0 0 0-2-5"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v12"/>',
  chat: '<path d="M21 11a9 9 0 0 1-9 9H4l-2 2V11a9 9 0 1 1 19 0Z"/><path d="M7 9h9M7 13h6"/>',
  file: '<path d="M14 2H5v20h14V7Zm0 0v5h5M8 12h8m-8 4h6"/>',
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  building: '<path d="M4 22V3h12v19m0-13h4v13M1 22h22M8 7h4m-4 4h4m-4 4h4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  filter: '<path d="M3 6h18M6 12h12M9 18h6"/>',
  tag: '<path d="M12 2H2v10l10 10 10-10L12 2Zm-5 5a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="m3 3 18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.5 6.6C3.7 8.5 2 12 2 12s4 7 10 7a9.7 9.7 0 0 0 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
};
// Rambu hasil pemeriksaan: lingkaran centang, belah ketupat, dan segi delapan.
const signShapes = {
  safe: '<circle cx="10" cy="10" r="9"/><path d="m6 10.4 2.7 2.6L14 7.6"/>',
  warn: '<path d="M10 1 19 10 10 19 1 10Z"/><path d="M10 6v5"/><circle cx="10" cy="14" r="1.1"/>',
  risk: '<path d="M6.3 1h7.4L19 6.3v7.4L13.7 19H6.3L1 13.7V6.3Z"/><path d="M10 5.5v5.5"/><circle cx="10" cy="14" r="1.1"/>',
};
const sign = (kind) =>
  '<svg class="sign-glyph ' +
  kind +
  '" viewBox="0 0 20 20" aria-hidden="true">' +
  signShapes[kind] +
  "</svg>";
const icon = (n) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true">' +
  (icons[n] || icons.bag) +
  "</svg>";
const labels = {
  "full-time": "Penuh waktu",
  "part-time": "Paruh waktu",
  contract: "Kontrak",
  internship: "Magang",
  freelance: "Lepas (freelance)",
  remote: "Kerja dari rumah",
  hybrid: "Hybrid",
  "on-site": "Di kantor",
  entry: "Lulusan baru",
  junior: "Junior",
  mid: "Menengah",
  senior: "Senior",
  lead: "Ketua tim",
  pending: "Terkirim",
  reviewing: "Ditinjau",
  interview: "Wawancara",
  accepted: "Diterima",
  rejected: "Ditolak",
  withdrawn: "Ditarik",
  open: "Aktif",
  close: "Ditutup",
};
const label = (v) => labels[v] || v || "—",
  date = (v) =>
    new Date(v).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
  currency = (v) => new Intl.NumberFormat("id-ID").format(Number(v));
const salary = (j) =>
  j.is_salary_visible && j.salary_min != null
    ? "Rp" +
      currency(j.salary_min) +
      (j.salary_max != null ? " – " + currency(j.salary_max) : "")
    : "Gaji tidak ditampilkan";
const statusTag = (s) =>
  '<span class="status ' + esc(s) + '">' + esc(label(s)) + "</span>";
// Logo perusahaan bila ada; kalau tidak, inisial berwarna.
const avatar = (name, i = 0, companyId, logoAt) =>
  companyId && logoAt
    ? '<img class="company-avatar logo" alt="" loading="lazy" src="/api/companies/' +
      encodeURIComponent(companyId) +
      "/logo?v=" +
      new Date(logoAt).getTime() +
      '">'
    : '<div class="company-avatar tone-' +
      (i % 5) +
      '" aria-hidden="true">' +
      esc((name || "O").slice(0, 2).toUpperCase()) +
      "</div>";
const state = {
  candidateJobs: [],
  inviteCount: 0,
  user: null,
  token: sessionStorage.getItem("openjob.access"),
  refresh: sessionStorage.getItem("openjob.refresh"),
  categories: [],
  bookmarks: new Set(),
  jobs: [],
  companies: [],
  applications: [],
  demo: false,
};
let version = 0,
  toastTimer,
  refreshPromise,
  resetToken = "",
  verificationToken = "";
function clearSession() {
  state.user = null;
  state.token = null;
  state.refresh = null;
  state.bookmarks.clear();
  sessionStorage.removeItem("openjob.access");
  sessionStorage.removeItem("openjob.refresh");
}
function saveSession(d) {
  state.token = d.accessToken;
  if (d.refreshToken) state.refresh = d.refreshToken;
  sessionStorage.setItem("openjob.access", state.token);
  sessionStorage.setItem("openjob.refresh", state.refresh);
}
async function api(path, options = {}, retry = true) {
  const headers = { ...(options.headers || {}) };
  if (state.token) headers.Authorization = "Bearer " + state.token;
  if (options.body && !(options.body instanceof FormData))
    headers["Content-Type"] = "application/json";
  let r;
  try {
    r = await fetch("/api" + path, { ...options, headers });
  } catch {
    throw Error(
      "Server tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    );
  }
  if (
    r.status === 401 &&
    state.refresh &&
    retry &&
    !path.startsWith("/authentications")
  ) {
    if (!refreshPromise)
      refreshPromise = fetch("/api/authentications", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: state.refresh }),
      })
        .then(async (r) => {
          if (!r.ok) throw Error("expired");
          saveSession((await r.json()).data);
        })
        .finally(() => {
          refreshPromise = null;
        });
    try {
      await refreshPromise;
      return api(path, options, false);
    } catch {
      clearSession();
      renderHeader();
      throw Error("Sesi berakhir. Silakan masuk kembali.");
    }
  }
  if (options.blob) {
    if (!r.ok) throw Error("Dokumen tidak tersedia atau akses ditolak");
    const blob = await r.blob(),
      disp = r.headers.get("content-disposition") || "",
      utf8 = disp.match(/filename\*=UTF-8''([^;]+)/i),
      m = disp.match(/filename="?([^";]+)"?/i);
    // filename* membawa nama asli (UTF-8); filename hanya cadangan ASCII.
    let filename = m ? m[1].trim() : "cv.pdf";
    try {
      if (utf8) filename = decodeURIComponent(utf8[1]);
    } catch {}
    return { blob, filename };
  }
  const result = await r
    .json()
    .catch(() => ({ message: "Respons server tidak valid" }));
  if (!r.ok)
    throw Object.assign(Error(result.message || "Permintaan tidak berhasil"), {
      status: r.status,
    });
  return result.data ?? result;
}
const send = (p, m, b) => api(p, { method: m, body: JSON.stringify(b) });
function toast(t) {
  const el = $("#toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
}
const link = (href, text, cls = "btn") =>
  '<a class="' + cls + '" href="' + esc(href) + '">' + text + "</a>";
// Halaman kosong: ikon mengikuti isinya (lowongan, lamaran, dokumen, laporan, dan lainnya).
const empty = (t, m, a = "", ic = "bag") =>
  '<div class="empty">' +
  icon(ic) +
  "<h3>" +
  esc(t) +
  "</h3><p>" +
  esc(m) +
  "</p>" +
  a +
  "</div>";
const heading = (t, d) =>
  '<div class="page-head"><h1>' + esc(t) + "</h1><p>" + esc(d) + "</p></div>";
const field = (n, t, type = "text", v = "", extra = "") =>
  '<div class="field"><label for="' +
  n +
  '">' +
  t +
  "</label>" +
  (type === "password" ? '<div class="password-wrap">' : "") +
  '<input id="' +
  n +
  '" name="' +
  n +
  '" type="' +
  type +
  '" value="' +
  esc(v) +
  '" ' +
  extra +
  ">" +
  (type === "password"
    ? '<button type="button" class="password-toggle" data-action="toggle-password" aria-label="Tampilkan password" aria-pressed="false">' +
      icon("eye") +
      '</button></div><small class="caps-warning" role="status" hidden>Caps Lock menyala.</small>'
    : "") +
  "</div>";
function select(n, t, items, v = "", all = "Pilih…") {
  return (
    '<div class="field"><label for="' +
    n +
    '">' +
    t +
    '</label><select id="' +
    n +
    '" name="' +
    n +
    '"><option value="">' +
    all +
    "</option>" +
    items
      .map((x) => {
        const [key, text] = Array.isArray(x) ? x : [x, label(x)];
        return (
          '<option value="' +
          esc(key) +
          '" ' +
          (key === v ? "selected" : "") +
          ">" +
          esc(text) +
          "</option>"
        );
      })
      .join("") +
    "</select></div>"
  );
}
const area = (n, t, v = "", extra = "") =>
  '<div class="field"><label for="' +
  n +
  '">' +
  t +
  '</label><textarea id="' +
  n +
  '" name="' +
  n +
  '" ' +
  extra +
  ">" +
  esc(v) +
  "</textarea></div>";
const formError = '<p class="form-error" role="alert"></p>';
function renderHeader() {
  const r = location.hash || "#/";
  $("#header").innerHTML =
    '<nav class="nav" aria-label="Navigasi utama"><a class="brand" href="#/" aria-label="OpenJob beranda">' +
    icon("leaf") +
    'openjob</a><div class="nav-links">' +
    [
      ["#/jobs", "Cari lowongan"],
      ["#/companies", "Perusahaan"],
    ]
      .map(([p, t]) =>
        link(p, t, r.split("?")[0].startsWith(p) ? "active" : ""),
      )
      .join("") +
    '</div><div class="nav-actions">' +
    (state.user
      ? '<span class="user-name">Halo, ' +
        esc(state.user.name.split(" ")[0]) +
        "</span>" +
        link(
          state.user.role === "user"
            ? "#/account"
            : state.user.role === "admin"
              ? "#/admin/reports"
              : "#/employer",
          "Dashboard",
          "btn secondary",
        ) +
        '<button class="btn ghost user-logout" data-action="logout">Keluar</button>'
      : link("#/login", "Masuk", "text-link") +
        link("#/register?role=employer", "Pasang lowongan", "btn light")) +
    "</div></nav>";
}
