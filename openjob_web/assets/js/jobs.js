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
const RISK_LABELS = {
  tinggi: ["Bahaya", "risk"],
  sedang: ["Sedang", "warn"],
  rendah: ["Tidak ada tanda bahaya", "safe"],
};
const riskTag = (j) => {
  const found = RISK_LABELS[j.risk_level];
  return found
    ? '<span class="tag ' + found[1] + '">' + found[0] + "</span>"
    : "";
};
// Di kartu hanya label Bahaya dan Sedang yang tampil; "Tidak ada tanda bahaya"
// cukup di halaman detail supaya kartu tidak penuh label.
const cardRiskTag = (j) => (j.risk_level === "rendah" ? "" : riskTag(j));
const riskSource = (j) =>
  j.risk_source === "ai" ? "AI dan aturan kata kunci" : "aturan kata kunci";
// Ajakan memeriksa sendiri, tampil di setiap lowongan apa pun hasil pemeriksaannya.
const riskAdvice =
  "Sebelum melamar, pastikan lowongan ini resmi: cocokkan dengan situs dan email resmi perusahaan. Perusahaan yang sah tidak meminta biaya apa pun dari pelamar. Jangan transfer uang atau mengirim data pribadi sebelum yakin.";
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
  return (
    '<div class="notice risk ' +
    (flagged ? j.risk_level : "rendah") +
    '"><strong>' +
    title +
    "</strong>" +
    (flagged && reasons.length
      ? "<ul>" +
        reasons.map((r) => "<li>" + esc(r) + "</li>").join("") +
        "</ul>"
      : "") +
    "<small>" +
    riskAdvice +
    (j.risk_level ? " Diperiksa otomatis dengan " + riskSource(j) + "." : "") +
    "</small></div>"
  );
}
// Penjelasan hasil pemeriksaan untuk perekrut di dasbor.
function riskDetail(j) {
  if (!RISK_LABELS[j.risk_level])
    return '<small class="muted">Sedang diperiksa…</small>';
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
  '<li><span class="tag risk">Bahaya</span> Ada tanda penipuan yang kuat, misalnya meminta biaya, transfer, deposit, atau berkaitan dengan judi online. Pelamar melihat peringatan merah dan lowongan tidak menerima lamaran.</li>' +
  '<li><span class="tag warn">Sedang</span> Ada hal yang perlu diperjelas, misalnya deskripsi terlalu singkat, janji penghasilan tidak wajar, tautan ke luar situs, atau tawaran kerja luar negeri. Pelamar melihat peringatan kuning.</li>' +
  '<li><span class="tag safe">Tidak ada tanda bahaya</span> Pemeriksaan tidak menemukan tanda penipuan. Ini bukan jaminan; pelamar tetap diminta mengecek sendiri.</li>' +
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
function card(j, i = 0) {
  // Pada bookmark, created_at adalah waktu menyimpan; waktu publikasi ada di job_created_at.
  const posted = j.job_created_at || j.created_at;
  const b =
    !state.user || state.user.role === "user"
      ? '<button class="icon-btn ' +
        (state.bookmarks.has(j.id) ? "saved" : "") +
        '" data-action="bookmark" data-id="' +
        esc(j.id) +
        '" aria-label="Simpan lowongan" aria-pressed="' +
        state.bookmarks.has(j.id) +
        '">' +
        icon("bookmark") +
        "</button>"
      : "";
  const flags =
    (posted && isNew(posted) ? '<span class="tag new">Baru</span>' : "") +
    cardRiskTag(j);
  return (
    '<article class="job-card"><div class="card-top">' +
    avatar(j.company_name, i, j.company_id, j.company_logo_updated_at) +
    '<div class="company-meta">' +
    link("#/companies/" + j.company_id, esc(j.company_name), "") +
    "<small>" +
    esc(j.location_city || label(j.location_type)) +
    (posted
      ? ', <time datetime="' +
        esc(new Date(posted).toISOString()) +
        '" title="' +
        esc(date(posted)) +
        '">' +
        ago(posted) +
        "</time>"
      : "") +
    "</small></div>" +
    b +
    "</div><h3>" +
    link("#/jobs/" + j.id, esc(j.title), "") +
    "</h3>" +
    // Label berwarna hanya untuk hal yang perlu diperhatikan: baru, Bahaya, Sedang.
    (flags ? '<div class="tags">' + flags + "</div>" : "") +
    '<p class="job-facts">' +
    esc(
      [
        label(j.job_type),
        label(j.experience_level),
        label(j.location_type),
        j.openings ? "butuh " + openingsText(j) : "",
      ]
        .filter(Boolean)
        .join(", "),
    ) +
    '</p><div class="card-bottom"><span class="salary">' +
    esc(salary(j)) +
    "</span>" +
    link("#/jobs/" + j.id, "Lihat detail", "text-link") +
    "</div></article>"
  );
}
function searchForm(p = new URLSearchParams(), cls = "") {
  return (
    '<form class="searchbar ' +
    cls +
    '" data-form="search"><label class="search-field">' +
    icon("search") +
    '<input name="title" aria-label="Posisi atau kata kunci" placeholder="Posisi atau kata kunci" value="' +
    esc(p.get("title") || "") +
    '"></label><label class="search-field">' +
    icon("pin") +
    '<input name="location" aria-label="Kota" placeholder="Kota atau lokasi" value="' +
    esc(p.get("location") || "") +
    '"></label><button class="btn" type="submit">Cari Lowongan</button></form>'
  );
}
// Contoh hasil pemeriksaan di beranda: menunjukkan apa yang dicek sebelum pelamar melamar.
const checkSample =
  '<figure class="check-sample" aria-label="Contoh hasil pemeriksaan lowongan"><figcaption>Contoh hasil pemeriksaan</figcaption>' +
  '<div class="sample flagged"><div class="sample-head"><strong>Admin Online, kerja dari rumah</strong><span class="tag risk">Bahaya</span></div>' +
  "<ul><li>Meminta biaya pendaftaran Rp150.000</li><li>Meminta transfer ke rekening koordinator</li></ul>" +
  "<small>Pelamar melihat peringatan merah, dan lowongan ini tidak menerima lamaran.</small></div>" +
  '<div class="sample clear"><div class="sample-head"><strong>Staf Akuntansi</strong><span class="tag safe">Tidak ada tanda bahaya</span></div>' +
  "<small>Tetap cocokkan dengan situs dan email resmi perusahaan sebelum melamar.</small></div></figure>";
async function home() {
  const d = await api("/jobs?limit=6"),
    ci = ["code", "design", "chart", "bag", "coin", "chat"];
  return (
    '<section class="hero"><div class="hero-inner"><div class="hero-copy"><h1>Lowongan kerja yang diperiksa dulu sebelum Anda melamar</h1><p>Setiap lowongan dicek otomatis dari tanda penipuan: meminta biaya, transfer ke rekening, janji gaji yang tidak wajar, atau tautan ke luar situs.</p>' +
    searchForm() +
    '<div class="popular"><span>Pencarian populer:</span><a href="#/jobs?title=Designer">Designer</a><a href="#/jobs?title=Developer">Developer</a><a href="#/jobs?title=Marketing">Marketing</a></div></div>' +
    checkSample +
    '</div></section><div class="container"><section class="section"><div class="section-head"><h2>Bidang pekerjaan</h2>' +
    link("#/jobs", "Semua lowongan " + icon("arrow"), "text-link") +
    '</div><div class="categories">' +
    // Enam bidang dengan lowongan terbuka terbanyak; semua bidang ada di filter pencarian.
    [...state.categories]
      .sort((a, b) => (b.open_jobs || 0) - (a.open_jobs || 0))
      .slice(0, 6)
      .map(
        (c, i) =>
          '<a class="category" href="#/jobs?category=' +
          encodeURIComponent(c.id) +
          '"><div class="mini-icon">' +
          icon(ci[i]) +
          "</div><div><strong>" +
          esc(c.name) +
          "</strong><span>" +
          (c.open_jobs
            ? Number(c.open_jobs) + " lowongan"
            : "Belum ada lowongan") +
          "</span></div></a>",
      )
      .join("") +
    '</div></section><section class="section"><div class="section-head"><h2>Lowongan terbaru</h2>' +
    link("#/jobs", "Lihat semua lowongan " + icon("arrow"), "text-link") +
    '</div><div class="job-grid">' +
    (d.jobs.length
      ? d.jobs.map(card).join("")
      : empty(
          "Belum ada lowongan aktif",
          "Lowongan yang tayang akan muncul di sini.",
        )) +
    '</div></section><section class="cta"><div><h2>Pasang lowongan gratis</h2><p>Lengkapi profil perusahaan dan verifikasi email resmi supaya pelamar tahu lowongan Anda asli.</p></div>' +
    link(
      state.user && state.user.role !== "user"
        ? "#/employer"
        : "#/register?role=employer",
      "Pasang lowongan",
      "btn lime",
    ) +
    "</section></div>"
  );
}

async function listing(params) {
  const q = new URLSearchParams(params);
  q.set("limit", "8");
  const d = await api("/jobs?" + q),
    p = d.pagination;
  return (
    '<div class="container">' +
    heading(
      "Cari lowongan",
      "Setiap lowongan diperiksa otomatis dari tanda penipuan sebelum Anda melamar.",
    ) +
    searchForm(params, "listing-search") +
    '<button class="btn secondary filter-toggle" data-action="filters">' +
    icon("filter") +
    'Filter lowongan</button><div class="listing-layout"><aside class="filter-panel"><h3>Filter lowongan</h3><form data-form="filters">' +
    field("title", "Kata kunci", "text", params.get("title") || "") +
    field("location", "Kota", "text", params.get("location") || "") +
    select(
      "category",
      "Bidang pekerjaan",
      state.categories.map((c) => [c.id, c.name]),
      params.get("category"),
      "Semua bidang",
    ) +
    select(
      "job_type",
      "Tipe pekerjaan",
      ["full-time", "part-time", "contract", "internship", "freelance"],
      params.get("job_type"),
      "Semua tipe",
    ) +
    select(
      "location_type",
      "Sistem kerja",
      ["remote", "hybrid", "on-site"],
      params.get("location_type"),
      "Semua sistem",
    ) +
    select(
      "experience_level",
      "Pengalaman",
      ["entry", "junior", "mid", "senior", "lead"],
      params.get("experience_level"),
      "Semua level",
    ) +
    field(
      "min_salary",
      "Gaji minimum / bulan (Rp)",
      "text",
      money(params.get("min_salary")),
      'inputmode="numeric" autocomplete="off" data-money placeholder="Contoh: 5.000.000"',
    ) +
    select(
      "posted",
      "Waktu tayang",
      [
        ["1", "24 jam terakhir"],
        ["7", "7 hari terakhir"],
        ["30", "30 hari terakhir"],
      ],
      params.get("posted"),
      "Semua waktu",
    ) +
    '<button class="btn full">Terapkan filter</button>' +
    link("#/jobs", "Reset filter", "btn ghost full") +
    '</form></aside><section><div class="results-head"><span><strong>' +
    p.total +
    '</strong> lowongan ditemukan</span><label class="sort">Urutkan<select id="job-sort"><option value="newest">Terbaru</option><option value="salary" ' +
    (params.get("sort") === "salary" ? "selected" : "") +
    '>Gaji tertinggi</option></select></label></div><div class="job-grid">' +
    (d.jobs.length
      ? d.jobs.map(card).join("")
      : empty(
          "Belum ada yang cocok",
          "Coba kata kunci lain atau kurangi filter pencarian.",
          link("#/jobs", "Lihat semua lowongan", "btn secondary"),
        )) +
    "</div>" +
    (p.pages > 1
      ? '<div class="pagination"><button class="btn secondary small" data-action="page" data-page="' +
        (p.page - 1) +
        '" ' +
        (p.page === 1 ? "disabled" : "") +
        ">Sebelumnya</button><span>" +
        p.page +
        " / " +
        p.pages +
        '</span><button class="btn secondary small" data-action="page" data-page="' +
        (p.page + 1) +
        '" ' +
        (p.page >= p.pages ? "disabled" : "") +
        ">Berikutnya</button></div>"
      : "") +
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
    link("#/jobs", "Cari Lowongan", "") +
    " / " +
    esc(j.title) +
    '</div></div><div class="detail-layout"><div><article class="panel"><div class="card-top">' +
    avatar(j.company_name, 0, j.company_id, j.company_logo_updated_at) +
    '<div class="company-meta">' +
    link("#/companies/" + j.company_id, esc(j.company_name), "") +
    "<small>" +
    esc(j.location_city || label(j.location_type)) +
    "</small></div>" +
    statusTag(j.status) +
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
    '</div><div class="detail-summary"><div><span>Gaji per bulan</span><strong>' +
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
    riskNotice(j) +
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
    '</section></div><aside class="sticky"><div class="panel"><h2>Lamar posisi ini</h2><p class="muted tiny">Lamaran dikirim lewat akun OpenJob bersama CV pilihan Anda.</p>' +
    (j.status === "open" && j.applicant_count != null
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
        ? '<div class="notice">Lamaran Anda: ' +
          esc(label(a.status)) +
          "</div>" +
          link("#/account", "Lihat lamaran saya")
        : j.status !== "open"
          ? '<button class="btn full" disabled>Lowongan ditutup</button>'
          : j.risk_level === "tinggi"
            ? '<button class="btn full" disabled>Tidak menerima lamaran</button><p class="muted tiny">Lowongan berlabel Bahaya tidak menerima lamaran demi keamanan Anda.</p>'
            : state.user && state.user.role !== "user"
              ? '<div class="notice">Gunakan akun pelamar untuk mengirim lamaran.</div>'
              : '<button class="btn full" data-action="apply" data-id="' +
                esc(j.id) +
                '">Lamar Sekarang</button>') +
    (!state.user || state.user.role === "user"
      ? '<button class="btn secondary full" data-action="bookmark" data-id="' +
        esc(j.id) +
        '">' +
        icon("bookmark") +
        (state.bookmarks.has(j.id) ? "Tersimpan" : "Simpan Lowongan") +
        "</button>"
      : "") +
    '</div></div><div class="notice">Jaga informasi pribadi Anda. Proses lamaran dilakukan melalui akun OpenJob.</div>' +
    (state.user?.id === j.owner_id
      ? ""
      : '<p class="report-link"><button type="button" class="text-link" data-action="report-job" data-id="' +
        esc(j.id) +
        '">Laporkan lowongan ini</button></p>') +
    "</aside></div></div>"
  );
}
