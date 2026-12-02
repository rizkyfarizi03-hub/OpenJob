"use strict";
// Lowongan: umur tayang, hasil pemeriksaan, kartu, beranda, pencarian, dan halaman detail.
// Umur lowongan dalam bahasa sehari-hari, dihitung dari waktu publikasi.
function ago(v) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(v)) / 60000));
  if (minutes < 5) return "Baru saja";
  if (minutes < 60) return minutes + " menit lalu";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " jam lalu";
  const days = Math.floor(hours / 24);
  if (days < 7) return days + " hari lalu";
  if (days < 30) return Math.floor(days / 7) + " minggu lalu";
  if (days < 365) return Math.floor(days / 30) + " bulan lalu";
  return "Lebih dari setahun lalu";
}
// Hasil pemeriksaan otomatis lowongan. Sistem hanya menilai tanda yang terlihat,
// jadi label terendah berbunyi "Tidak ada tanda bahaya", bukan jaminan aman.
// Satu kosakata di semua tempat: kartu, detail, dasbor, dan papan rambu beranda.
const RISK_LABELS = {
  tinggi: ["Bahaya", "risk"],
  sedang: ["Perlu diperjelas", "warn"],
  rendah: ["Tidak ada tanda bahaya", "safe"],
};
// Label berbentuk rambu; pembaca layar mendengar "Hasil pemeriksaan: Bahaya".
const riskTag = (j) => {
  const found = RISK_LABELS[j.risk_level];
  return found
    ? '<span class="tag sign-tag ' +
        found[1] +
        '">' +
        sign(found[1]) +
        '<span class="visually-hidden">Hasil pemeriksaan: </span>' +
        found[0] +
        "</span>"
    : "";
};
const riskSource = (j) =>
  j.risk_source === "ai" ? "AI dan aturan kata kunci" : "aturan kata kunci";
// Ajakan memeriksa sendiri, tampil di setiap lowongan apa pun hasil pemeriksaannya.
const riskAdvice = [
  "Perusahaan yang sah tidak meminta biaya apa pun dari pelamar.",
  "Cocokkan lowongan dengan situs dan email resmi perusahaan.",
  "Jangan transfer uang atau mengirim data pribadi sebelum yakin.",
];
const adviceList = () =>
  '<ul class="advice">' +
  riskAdvice.map((t) => "<li>" + icon("check") + t + "</li>").join("") +
  "</ul>";
// Peringatan dan hasil pemeriksaan di halaman detail lowongan.
function riskNotice(j) {
  const reasons = Array.isArray(j.risk_reasons) ? j.risk_reasons : [];
  const flagged = j.risk_level === "tinggi" || j.risk_level === "sedang";
  const title =
    j.risk_level === "tinggi"
      ? "Waspada: lowongan ini menunjukkan tanda penipuan"
      : j.risk_level === "sedang"
        ? "Periksa lagi sebelum melamar"
        : j.risk_level === "rendah"
          ? "Pemeriksaan otomatis tidak menemukan tanda bahaya"
          : "Lowongan ini belum selesai diperiksa";
  const kind = (RISK_LABELS[j.risk_level] || ["", "pending"])[1];
  return (
    '<section class="notice risk ' +
    (flagged ? j.risk_level : "rendah") +
    '" aria-label="Hasil pemeriksaan lowongan"><div class="risk-head">' +
    (kind === "pending" ? icon("clock") : sign(kind)) +
    "<strong>" +
    title +
    "</strong></div>" +
    (flagged && reasons.length
      ? '<ul class="risk-reasons">' +
        reasons.map((r) => "<li>" + esc(r) + "</li>").join("") +
        "</ul>"
      : "") +
    adviceList() +
    (j.risk_level
      ? '<p class="risk-source">Diperiksa otomatis dengan ' +
        riskSource(j) +
        ".</p>"
      : "") +
    "</section>"
  );
}
// Penjelasan hasil pemeriksaan untuk perekrut di dasbor.
function riskDetail(j) {
  if (!RISK_LABELS[j.risk_level])
    return '<small class="muted">Belum selesai diperiksa…</small>';
  const reasons = Array.isArray(j.risk_reasons) ? j.risk_reasons : [];
  // Lowongan tanpa tanda bahaya cukup labelnya; alasan hanya untuk Bahaya dan Sedang.
  if (j.risk_level === "rendah" || !reasons.length) return riskTag(j);
  return (
    riskTag(j) +
    '<ul class="risk-reasons">' +
    reasons.map((r) => "<li>" + esc(r) + "</li>").join("") +
    "</ul>" +
    '<small class="muted">Diperiksa dengan ' +
    riskSource(j) +
    "</small>"
  );
}
// Penjelasan label untuk perekrut: satu baris, rinciannya dibuka bila perlu.
const riskLegend =
  '<details class="risk-legend"><summary>Setiap lowongan diperiksa otomatis dari tanda penipuan. Apa arti labelnya?</summary><ul>' +
  "<li>" +
  riskTag({ risk_level: "tinggi" }) +
  " Ada tanda penipuan yang kuat, misalnya meminta biaya, transfer, deposit, atau berkaitan dengan judi online. Pelamar melihat peringatan merah dan lowongan tidak menerima lamaran.</li>" +
  "<li>" +
  riskTag({ risk_level: "sedang" }) +
  " Ada hal yang perlu diperjelas, misalnya deskripsi terlalu singkat, janji penghasilan tidak wajar, tautan ke luar situs, atau tawaran kerja luar negeri. Pelamar melihat peringatan kuning.</li>" +
  "<li>" +
  riskTag({ risk_level: "rendah" }) +
  " Pemeriksaan tidak menemukan tanda penipuan. Ini bukan jaminan; pelamar tetap diminta mengecek sendiri.</li>" +
  "</ul><p>Setiap kali isi lowongan diubah, lowongan diperiksa ulang.</p></details>";
// Deskripsi lowongan: baris pendek yang berdiri sendiri dan diikuti isi (misalnya
// "Tanggung jawab") ditebalkan sebagai sub-judul. Semua teks tetap di-escape.
function descriptionHtml(text) {
  const lines = String(text || "").split("\n");
  return lines
    .map((line, i) => {
      const t = line.trim(),
        next = (lines[i + 1] || "").trim(),
        prev = i ? lines[i - 1].trim() : "";
      const isHeading =
        t.length > 0 &&
        t.length <= 40 &&
        !/^[-•*\d]/.test(t) &&
        !/[.,;:!?]$/.test(t) &&
        next.length > 0 &&
        prev.length === 0;
      return isHeading
        ? '<strong class="desc-heading">' + esc(t) + "</strong>"
        : esc(line);
    })
    .join("\n");
}
// Jumlah orang yang dibutuhkan, bila perekrut mengisinya.
const openingsText = (j) => Number(j.openings) + " orang";
const isNew = (v) => Date.now() - new Date(v) < 3 * 86400000;
// Rambu di kartu memakai label yang sama dengan halaman detail.
const cardRisk = riskTag;
// Lowongan Bahaya tidak ditawarkan untuk disimpan; yang terlanjur disimpan tetap bisa dilepas.
const bookmarkButton = (j) =>
  (!state.user || state.user.role === "user") &&
  (j.risk_level !== "tinggi" || state.bookmarks.has(j.id))
    ? '<button class="icon-btn ' +
      (state.bookmarks.has(j.id) ? "saved" : "") +
      '" data-action="bookmark" data-id="' +
      esc(j.id) +
      '" aria-label="' +
      (state.bookmarks.has(j.id) ? "Hapus dari simpanan" : "Simpan lowongan") +
      '" aria-pressed="' +
      state.bookmarks.has(j.id) +
      '">' +
      icon("bookmark") +
      "</button>"
    : "";
// Ajakan di kartu: lowongan Bahaya tidak bisa dilamar, akun perekrut hanya melihat detail.
const cardAction = (j) =>
  j.risk_level === "tinggi"
    ? '<span class="cant-apply">Tidak bisa dilamar</span>'
    : link(
        "#/jobs/" + j.id,
        state.user && state.user.role !== "user" ? "Lihat detail" : "Lamar",
        "btn small",
      );
const jobMeta = (j, withLevel) =>
  '<p class="job-meta"><span>' +
  icon("pin") +
  esc(j.location_city || label(j.location_type)) +
  "</span><span>" +
  icon("bag") +
  esc(
    [label(j.job_type), j.location_city ? label(j.location_type) : ""]
      .filter(Boolean)
      .join(", "),
  ) +
  "</span>" +
  (withLevel
    ? "<span>" + icon("chart") + esc(label(j.experience_level)) + "</span>"
    : "") +
  "</p>";
// Kartu lowongan. "row" dipakai di halaman cari: satu lowongan per baris.
// Alasan rekomendasi dari GET /api/jobs/recommended, ditulis sebagai satu kalimat.
const listWords = (items) =>
  items.length < 2
    ? items.join("")
    : items.slice(0, -1).join(", ") + " dan " + items[items.length - 1];
function matchWhy(j) {
  if (!j.match || !j.match.reasons.length) return "";
  // Tiga alasan terkuat saja; API sudah mengurutkannya.
  const parts = j.match.reasons.slice(0, 3).map((r) => {
    if (r.type === "skills") return "keahlian " + listWords(r.skills);
    if (r.type === "level") return "level " + labels[r.level];
    if (r.type === "remote") return "bisa kerja dari rumah";
    if (r.type === "city") return "lokasi di " + r.city;
    if (r.type === "location_type")
      return labels[r.location_type].toLowerCase() + " sesuai preferensi";
    if (r.type === "job_type")
      return labels[r.job_type].toLowerCase() + " sesuai preferensi";
    return "gaji sesuai harapan Anda";
  });
  return (
    '<p class="match-why">' +
    icon("check") +
    "<span>Cocok karena " +
    esc(listWords(parts)) +
    ".</span></p>"
  );
}
function card(j, i = 0, layout = "grid") {
  // Pada bookmark, created_at adalah waktu menyimpan; waktu publikasi ada di job_created_at.
  const posted = j.job_created_at || j.created_at;
  const time = posted
    ? '<time datetime="' +
      esc(new Date(posted).toISOString()) +
      '" title="' +
      esc(date(posted)) +
      '">' +
      ago(posted) +
      "</time>"
    : "";
  const fresh =
    posted && isNew(posted) ? '<span class="tag new">Baru</span>' : "";
  const verified = j.company_email_verified_at
    ? '<span class="verified">' + icon("check") + "Terverifikasi</span>"
    : "";
  const company =
    '<p class="company-line">' +
    link("#/companies/" + j.company_id, esc(j.company_name), "") +
    verified +
    "</p>";
  const title = "<h3>" + link("#/jobs/" + j.id, esc(j.title), "") + "</h3>";
  const cls =
    "job-card " + layout + (j.risk_level === "tinggi" ? " flagged" : "");
  if (layout === "row")
    return (
      '<article class="' +
      cls +
      '">' +
      avatar(j.company_name, i, j.company_id, j.company_logo_updated_at) +
      '<div class="row-main"><div class="row-title">' +
      title +
      cardRisk(j) +
      fresh +
      "</div>" +
      company +
      jobMeta(j, true) +
      matchWhy(j) +
      '</div><div class="row-side"><span class="salary">' +
      esc(salary(j)) +
      '</span><small class="muted">' +
      time +
      '</small><div class="row-actions">' +
      bookmarkButton(j) +
      cardAction(j) +
      "</div></div></article>"
    );
  return (
    '<article class="' +
    cls +
    '"><div class="card-top">' +
    avatar(j.company_name, i, j.company_id, j.company_logo_updated_at) +
    '<div class="company-meta">' +
    title +
    company +
    "</div>" +
    bookmarkButton(j) +
    "</div>" +
    jobMeta(j, false) +
    '<div class="tags">' +
    cardRisk(j) +
    fresh +
    (time ? '<small class="muted">' + time + "</small>" : "") +
    '</div><div class="card-bottom"><span class="salary">' +
    esc(salary(j)) +
    "</span>" +
    cardAction(j) +
    "</div></article>"
  );
}
function searchForm(p = new URLSearchParams(), cls = "") {
  return (
    '<form class="searchbar ' +
    cls +
    '" data-form="search" role="search"><label class="search-field">' +
    icon("search") +
    '<input name="title" aria-label="Posisi atau kata kunci" placeholder="Posisi atau kata kunci" value="' +
    esc(p.get("title") || "") +
    '"></label><label class="search-field city">' +
    icon("pin") +
    '<input name="location" aria-label="Kota" placeholder="Kota" value="' +
    esc(p.get("location") || "") +
    '"></label><button class="btn" type="submit">Cari</button></form>'
  );
}
// Rambu di beranda: tiga hasil pemeriksaan yang akan dilihat pelamar di setiap lowongan.
const signBoard =
  '<figure class="sign-board" aria-label="Tiga hasil pemeriksaan lowongan">' +
  '<div class="sign safe">' +
  sign("safe") +
  "<div><strong>Tidak ada tanda bahaya</strong><small>Pemeriksaan tidak menemukan tanda penipuan</small></div></div>" +
  '<div class="sign warn">' +
  sign("warn") +
  "<div><strong>Perlu diperjelas</strong><small>Deskripsi minim atau gaji tak wajar</small></div></div>" +
  '<div class="sign risk">' +
  sign("risk") +
  "<div><strong>Bahaya</strong><small>Meminta biaya atau transfer, tidak bisa dilamar</small></div></div>" +
  "</figure>";
// Saring cepat di beranda memakai filter yang sudah ada di pencarian.
const quickFilters = [
  ["experience_level=entry", "Tanpa pengalaman"],
  ["location_type=remote", "Kerja dari rumah"],
  ["job_type=part-time", "Paruh waktu"],
  ["job_type=internship", "Magang"],
];
const checkLayers = [
  [
    "shield",
    "Aturan kata kunci",
    "Pola penipuan yang umum di Indonesia, seperti biaya pendaftaran dan setor deposit, langsung ditandai.",
  ],
  [
    "clock",
    "Pemeriksaan AI",
    "Membaca lowongan secara utuh. Hasil AI hanya bisa menaikkan tingkat risiko, tidak pernah menurunkannya.",
  ],
  [
    "flag",
    "Laporan pengguna",
    "Pelamar bisa melapor. Admin meninjau dan menurunkan lowongan yang terbukti menipu.",
  ],
];
async function home() {
  const d = await api("/jobs?limit=6");
  const fields = state.categories.filter((c) => c.open_jobs > 0).length;
  return (
    '<section class="hero"><div class="hero-inner"><div class="hero-copy"><h1>Tumbuh di tempat kerja yang benar</h1><p>Lowongan dicek dulu dari tanda penipuan, perusahaan dinilai keterbukaannya. Anda tinggal memilih yang cocok.</p>' +
    searchForm() +
    '<div class="quick-filters"><span>Saring cepat:</span>' +
    quickFilters.map(([q, t]) => link("#/jobs?" + q, t, "chip")).join("") +
    "</div>" +
    (d.pagination.total
      ? '<p class="hero-stats">' +
        currency(d.pagination.total) +
        " lowongan aktif" +
        (fields ? " di " + fields + " bidang pekerjaan" : "") +
        ", semuanya sudah diperiksa.</p>"
      : "") +
    "</div>" +
    signBoard +
    '</div><div class="hero-fields"><h2>Bidang pekerjaan</h2><div class="field-chips">' +
    // Bidang dengan lowongan terbuka terbanyak lebih dulu; semua bidang ada di filter pencarian.
    [...state.categories]
      .filter((c) => c.open_jobs > 0)
      .sort((a, b) => b.open_jobs - a.open_jobs)
      .map((c) =>
        link(
          "#/jobs?category=" + encodeURIComponent(c.id),
          esc(c.name) + "<span>" + Number(c.open_jobs) + "</span>",
          "chip",
        ),
      )
      .join("") +
    link("#/jobs", "Semua bidang", "text-link more-fields") +
    '</div></div></section><section class="latest"><div class="container"><div class="section-head"><h2>Lowongan terbaru</h2>' +
    link("#/jobs", "Lihat semua lowongan", "text-link") +
    '</div><div class="job-grid">' +
    (d.jobs.length
      ? d.jobs.map((j, i) => card(j, i)).join("")
      : empty(
          "Belum ada lowongan aktif",
          "Lowongan yang tayang akan muncul di sini.",
          "",
          "bag",
        )) +
    '</div></div></section><div class="container"><section class="section"><h2 class="section-title">Tiga lapis pemeriksaan</h2><div class="layers">' +
    checkLayers
      .map(
        ([ic, t, m]) =>
          '<div class="layer">' +
          icon(ic) +
          "<h3>" +
          t +
          "</h3><p>" +
          m +
          "</p></div>",
      )
      .join("") +
    '</div></section><section class="cta"><div><h2>Merekrut? Pasang lowongan gratis</h2><p>Verifikasi email resmi perusahaan Anda supaya pelamar lebih percaya.</p></div>' +
    link(
      state.user && state.user.role !== "user"
        ? "#/employer"
        : "#/register?role=employer",
      "Pasang lowongan",
      "btn sand",
    ) +
    "</section></div>"
  );
}
// Pilihan filter sebagai daftar radio; berubah langsung menerapkan pencarian.
function choices(name, title, items, value) {
  return (
    '<fieldset class="choices"><legend>' +
    title +
    "</legend>" +
    [["", "Semua"], ...items.map((x) => (Array.isArray(x) ? x : [x, label(x)]))]
      .map(
        ([k, t]) =>
          '<label><input type="radio" name="' +
          name +
          '" value="' +
          esc(k) +
          '" ' +
          ((value || "") === k ? "checked" : "") +
          ">" +
          esc(t) +
          "</label>",
      )
      .join("") +
    "</fieldset>"
  );
}
const postedLabels = {
  1: "24 jam terakhir",
  7: "7 hari terakhir",
  30: "30 hari terakhir",
};
// Filter aktif sebagai chip yang bisa dihapus satu per satu.
function activeFilters(params) {
  const shown = [
    [
      "category",
      (v) => state.categories.find((c) => c.id === v)?.name || "Bidang",
    ],
    ["job_type", label],
    ["location_type", label],
    ["experience_level", label],
    ["min_salary", (v) => "Gaji min. Rp" + currency(v)],
    ["posted", (v) => postedLabels[v] || v],
    ["hide_flagged", () => "Tanpa label Bahaya/Perlu diperjelas"],
  ].filter(([k]) => params.get(k));
  if (!shown.length) return "";
  const without = (keys) => {
    const p = new URLSearchParams(params);
    for (const k of keys) p.delete(k);
    p.delete("page");
    return "#/jobs" + (p.size ? "?" + p : "");
  };
  return (
    '<div class="active-filters"><span>Filter aktif:</span>' +
    shown
      .map(([k, f]) =>
        link(
          without([k]),
          esc(f(params.get(k))) + icon("close"),
          "chip on",
        ).replace(
          "<a ",
          '<a aria-label="Hapus filter ' + esc(f(params.get(k))) + '" ',
        ),
      )
      .join("") +
    link(without(shown.map(([k]) => k)), "Hapus semua", "text-link") +
    "</div>"
  );
}
// Arti rambu untuk pencari kerja, satu baris di atas hasil pencarian.
const riskKey =
  '<ul class="risk-key" aria-label="Arti rambu pemeriksaan">' +
  "<li>" +
  riskTag({ risk_level: "rendah" }) +
  "</li><li>" +
  riskTag({ risk_level: "sedang" }) +
  "<span>baca catatannya dulu</span></li><li>" +
  riskTag({ risk_level: "tinggi" }) +
  "<span>tidak bisa dilamar</span></li></ul>";
// Nomor halaman: halaman pertama, terakhir, dan dua di sekitar halaman sekarang.
function pageNumbers(p) {
  const nums = [...new Set([1, p.page - 1, p.page, p.page + 1, p.pages])]
    .filter((n) => n >= 1 && n <= p.pages)
    .sort((a, b) => a - b);
  const btn = (n, text, cls, disabled) =>
    '<button class="' +
    cls +
    '" data-action="page" data-page="' +
    n +
    '" ' +
    (disabled ? "disabled" : "") +
    (n === p.page && cls === "page-num" ? ' aria-current="page"' : "") +
    ">" +
    text +
    "</button>";
  return (
    '<nav class="pagination" aria-label="Halaman hasil">' +
    btn(p.page - 1, "Sebelumnya", "btn secondary small", p.page === 1) +
    nums
      .map(
        (n, i) =>
          (i && n - nums[i - 1] > 1 ? '<span class="gap">…</span>' : "") +
          btn(n, n, "page-num", false),
      )
      .join("") +
    btn(p.page + 1, "Berikutnya", "btn secondary small", p.page >= p.pages) +
    "</nav>"
  );
}
async function listing(params) {
  const q = new URLSearchParams(params);
  q.set("limit", "8");
  const d = await api("/jobs?" + q),
    p = d.pagination;
  const title = params.get("title"),
    city = params.get("location");
  return (
    '<div class="container listing-page"><div class="page-head"><h1>Cari lowongan</h1></div>' +
    searchForm(params, "listing-search") +
    activeFilters(params) +
    '<button class="btn secondary filter-toggle" data-action="filters">' +
    icon("filter") +
    'Filter</button><div class="listing-layout"><aside class="filter-panel"><form data-form="filters">' +
    // Kata kunci dan kota ikut terkirim supaya tidak hilang saat filter diubah.
    '<input type="hidden" name="title" value="' +
    esc(title || "") +
    '"><input type="hidden" name="location" value="' +
    esc(city || "") +
    '"><input type="hidden" name="sort" value="' +
    esc(params.get("sort") || "") +
    '">' +
    choices(
      "experience_level",
      "Pengalaman",
      ["entry", "junior", "mid", "senior", "lead"],
      params.get("experience_level"),
    ) +
    choices(
      "job_type",
      "Tipe pekerjaan",
      ["full-time", "part-time", "contract", "internship", "freelance"],
      params.get("job_type"),
    ) +
    choices(
      "location_type",
      "Sistem kerja",
      ["on-site", "hybrid", "remote"],
      params.get("location_type"),
    ) +
    select(
      "category",
      "Bidang pekerjaan",
      state.categories.map((c) => [c.id, c.name]),
      params.get("category"),
      "Semua bidang",
    ) +
    field(
      "min_salary",
      "Gaji minimal per bulan (Rp)",
      "text",
      money(params.get("min_salary")),
      'inputmode="numeric" autocomplete="off" data-money placeholder="Contoh: 5.000.000"',
    ) +
    select(
      "posted",
      "Waktu tayang",
      Object.entries(postedLabels),
      params.get("posted"),
      "Semua waktu",
    ) +
    '<label class="check hide-flagged"><input type="checkbox" name="hide_flagged" value="1" ' +
    (params.get("hide_flagged") ? "checked" : "") +
    "> Hanya tampilkan lowongan tanpa tanda bahaya</label>" +
    '<button class="btn full">Terapkan filter</button></form></aside><section>' +
    riskKey +
    '<div class="results-head"><h2>' +
    p.total +
    " lowongan" +
    (title ? " untuk “" + esc(title) + "”" : "") +
    (city ? " di " + esc(city) : "") +
    '</h2><label class="sort">Urutkan<select id="job-sort"><option value="newest">Terbaru</option><option value="salary" ' +
    (params.get("sort") === "salary" ? "selected" : "") +
    '>Gaji tertinggi</option></select></label></div><div class="job-list">' +
    (d.jobs.length
      ? d.jobs.map((j, i) => card(j, i, "row")).join("")
      : empty(
          "Belum ada yang cocok",
          "Coba kata kunci lain atau kurangi filter pencarian.",
          link("#/jobs", "Lihat semua lowongan", "btn secondary"),
          "search",
        )) +
    "</div>" +
    (p.pages > 1 ? pageNumbers(p) : "") +
    "</section></div></div>"
  );
}
// Jumlah kecil dibulatkan agar tidak menebak siapa pelamarnya dan tidak mematahkan semangat.
const applicantCount = (n) =>
  n === 0
    ? "Belum ada pelamar. Jadilah yang pertama."
    : n < 5
      ? "Kurang dari 5 pelamar sejauh ini."
      : currency(n) + " pelamar sejauh ini.";
async function jobDetail(id) {
  const j = await api("/jobs/" + encodeURIComponent(id));
  let a;
  if (state.user?.role === "user")
    a = (await api("/profile/applications")).applications.find(
      (x) => x.job_id === id,
    );
  return (
    '<div class="container"><div class="page-head"><div class="breadcrumb">' +
    link("#/jobs", "Cari lowongan", "") +
    " / " +
    esc(j.title) +
    '</div></div><div class="detail-layout"><div><article class="panel"><div class="card-top">' +
    avatar(j.company_name, 0, j.company_id, j.company_logo_updated_at) +
    '<div class="company-meta">' +
    link("#/companies/" + j.company_id, esc(j.company_name), "") +
    "<small>" +
    esc(j.location_city || label(j.location_type)) +
    "</small></div>" +
    // Pil hijau "Aktif" menyesatkan di lowongan Bahaya.
    (j.risk_level === "tinggi" && j.status === "open"
      ? ""
      : statusTag(j.status)) +
    '</div><h1 class="detail-title">' +
    esc(j.title) +
    '</h1><div class="tags"><span class="tag">' +
    esc(label(j.job_type)) +
    '</span><span class="tag">' +
    esc(label(j.experience_level)) +
    '</span><span class="tag green">' +
    esc(label(j.location_type)) +
    "</span>" +
    riskTag(j) +
    "</div>" +
    // Hasil pemeriksaan dibaca sebelum rincian lowongan: cek dulu, baru melamar.
    riskNotice(j) +
    '<div class="detail-summary"><div><span>Gaji per bulan</span><strong>' +
    esc(salary(j)) +
    "</strong></div><div><span>Bidang pekerjaan</span><strong>" +
    esc(j.category_name) +
    "</strong></div><div><span>Lokasi</span><strong>" +
    esc(j.location_city || label(j.location_type)) +
    "</strong></div>" +
    (j.openings
      ? "<div><span>Dibutuhkan</span><strong>" +
        openingsText(j) +
        "</strong></div>"
      : "") +
    "<div><span>Dipublikasikan</span><strong>" +
    ago(j.created_at) +
    " (" +
    date(j.created_at) +
    ")" +
    "</strong></div></div>" +
    '<div class="divider"></div><h2>Tentang pekerjaan ini</h2><div class="detail-description">' +
    descriptionHtml(j.description) +
    '</div></article><section class="panel"><h2>Tentang ' +
    esc(j.company_name) +
    "</h2>" +
    (j.company_risk_level && j.company_risk_level !== "rendah"
      ? '<p class="company-risk">Penilaian perusahaan: ' +
        riskTag({ risk_level: j.company_risk_level }) +
        "</p>"
      : "") +
    '<p class="detail-description">' +
    esc(j.company_description || "Informasi perusahaan belum ditambahkan.") +
    "</p>" +
    companyContact({
      website: j.company_website,
      email: j.company_email,
      email_verified_at: j.company_email_verified_at,
    }) +
    link(
      "#/companies/" + j.company_id,
      "Lihat profil perusahaan " + icon("arrow"),
      "text-link",
    ) +
    "</section></div>" +
    detailAside(j, a) +
    "</div>" +
    applyBar(j, a)
  );
}
// Lowongan yang bisa dilamar oleh pengunjung ini.
const canApply = (j, a) =>
  !j.moderated_at &&
  !a &&
  j.status === "open" &&
  j.risk_level !== "tinggi" &&
  (!state.user || state.user.role === "user");
const bookmarkWide = (j) =>
  '<button class="btn secondary full" data-action="bookmark" data-id="' +
  esc(j.id) +
  '">' +
  icon("bookmark") +
  (state.bookmarks.has(j.id) ? "Tersimpan" : "Simpan lowongan") +
  "</button>";
// Panel samping detail lowongan: lamar, status lamaran, atau penjelasan bila tidak bisa dilamar.
function detailAside(j, a) {
  const seeker = !state.user || state.user.role === "user";
  const blocked = j.risk_level === "tinggi" && !j.moderated_at && !a;
  let panel;
  if (blocked)
    // Lowongan Bahaya: tidak ada ajakan melamar, jumlah pelamar, atau tombol simpan baru.
    panel =
      '<div class="panel blocked-panel">' +
      sign("risk") +
      "<h2>Lowongan ini tidak menerima lamaran</h2><p>Pemeriksaan menandainya <strong>Bahaya</strong>. Alasannya ada di bagian hasil pemeriksaan.</p>" +
      link(
        "#/jobs?category=" + encodeURIComponent(j.category_id),
        "Cari lowongan serupa",
        "btn full",
      ) +
      '<div class="already-contacted"><h3>Sudah terlanjur dihubungi atau transfer?</h3><ol>' +
      "<li>Hentikan komunikasi dan jangan kirim uang atau data lagi.</li>" +
      "<li>Simpan bukti: tangkapan layar chat, nomor rekening, dan bukti transfer.</li>" +
      "<li>Laporkan lowongan ini di bawah, lalu hubungi bank Anda bila sudah transfer.</li>" +
      "</ol></div>" +
      (seeker && state.bookmarks.has(j.id)
        ? '<div class="stack">' + bookmarkWide(j) + "</div>"
        : "") +
      "</div>";
  else
    panel =
      '<div class="panel"><h2>Lamar posisi ini</h2><p class="muted tiny">Lamaran dikirim lewat akun OpenJob bersama CV pilihan Anda.</p>' +
      (j.status === "open" &&
      j.applicant_count != null &&
      j.risk_level !== "sedang"
        ? '<p class="applicant-count">' +
          icon("users") +
          applicantCount(j.applicant_count) +
          "</p>"
        : "") +
      '<div class="stack">' +
      (j.moderated_at
        ? '<div class="notice moderated"><strong>Lowongan ini diturunkan admin OpenJob</strong>' +
          (j.moderation_note
            ? "<small>Alasan: " + esc(j.moderation_note) + "</small>"
            : "") +
          "</div>"
        : a
          ? '<div class="notice applied">' +
            icon("check") +
            "<div><strong>Lamaran Anda sudah terkirim</strong><small>Status sekarang: " +
            esc(label(a.status)) +
            "." +
            (state.demo ? "" : " Perubahan tahap juga dikirim ke email Anda.") +
            "</small></div></div>" +
            link("#/account", "Lihat lamaran saya", "btn secondary full")
          : j.status !== "open"
            ? '<button class="btn full" disabled>Lowongan ditutup</button>'
            : !seeker
              ? '<div class="notice">Gunakan akun pelamar untuk mengirim lamaran.</div>'
              : '<button class="btn full" data-action="apply" data-id="' +
                esc(j.id) +
                '">Lamar sekarang</button>') +
      (seeker ? bookmarkWide(j) : "") +
      "</div></div>";
  return (
    '<aside class="sticky">' +
    panel +
    '<div class="notice">Jaga informasi pribadi Anda. Proses lamaran dilakukan melalui akun OpenJob.</div>' +
    (state.user?.id === j.owner_id
      ? ""
      : '<p class="report-link"><button type="button" class="text-link" data-action="report-job" data-id="' +
        esc(j.id) +
        '">Laporkan lowongan ini</button></p>') +
    "</aside></div></div>"
  );
}
// Di HP tombol lamar menempel di bawah layar, dalam jangkauan jempol.
function applyBar(j, a) {
  if (!canApply(j, a)) return "";
  return (
    '<div class="apply-bar"><div><strong>' +
    esc(j.title) +
    "</strong>" +
    (j.risk_level === "sedang"
      ? '<small class="warn-line">' + sign("warn") + "Baca catatan dulu</small>"
      : "<small>" + esc(salary(j)) + "</small>") +
    '</div><button class="btn" data-action="apply" data-id="' +
    esc(j.id) +
    '">Lamar sekarang</button></div>'
  );
}
