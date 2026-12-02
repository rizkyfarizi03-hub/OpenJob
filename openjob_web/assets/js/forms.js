"use strict";
// Dialog dan formulir: kategori, perusahaan, lowongan, lamaran, dan detail lamaran.
function showDialog(t, html) {
  dialog.innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(t) +
    '</h2><button class="icon-btn" data-action="close-dialog" aria-label="Tutup dialog">' +
    icon("close") +
    "</button></div>" +
    html;
  if (!dialog.open) dialog.showModal();
}
// Alasan laporan lowongan; kuncinya sama dengan yang diterima server.
const REPORT_REASONS = [
  ["minta_bayaran", "Meminta biaya, transfer, atau deposit"],
  ["data_pribadi", "Meminta data pribadi berlebihan"],
  ["perusahaan_palsu", "Mengatasnamakan perusahaan atau instansi lain"],
  [
    "pekerjaan_ilegal",
    "Pekerjaan ilegal (judi online, pinjol ilegal, dan sejenisnya)",
  ],
  ["tidak_sesuai", "Isi lowongan tidak sesuai atau menyesatkan"],
  ["lainnya", "Lainnya"],
];
function reportForm(id) {
  showDialog(
    "Laporkan lowongan",
    '<p class="muted">Laporan Anda membantu melindungi pencari kerja lain. Identitas pelapor tidak ditampilkan ke perekrut.</p><form data-form="report-job" data-id="' +
      esc(id) +
      '">' +
      select("reason", "Alasan", REPORT_REASONS, "", "Pilih alasan…") +
      area(
        "note",
        "Keterangan tambahan (opsional)",
        "",
        'maxlength="1000" placeholder="Contoh: saya diminta transfer biaya seragam lewat WhatsApp."',
      ) +
      formError +
      '<button class="btn full">Kirim laporan</button></form>',
  );
}
// Admin menurunkan lowongan; alasannya ditampilkan di halaman lowongan.
function moderateForm(id) {
  showDialog(
    "Turunkan lowongan",
    '<p class="muted">Lowongan akan ditutup dan perekrut tidak bisa membukanya kembali sampai Anda memulihkannya.</p><form data-form="moderate" data-id="' +
      esc(id) +
      '">' +
      area(
        "moderation_note",
        "Alasan (tampil di halaman lowongan)",
        "",
        'maxlength="500" placeholder="Contoh: meminta biaya pelatihan dari pelamar."',
      ) +
      formError +
      '<button class="btn danger full">Turunkan lowongan</button></form>',
  );
}
function categoryForm(id, name = "") {
  showDialog(
    id ? "Edit kategori" : "Tambah kategori baru",
    '<form data-form="category" data-id="' +
      esc(id || "") +
      '">' +
      field("name", "Nama kategori", "text", name, 'required maxlength="100"') +
      formError +
      '<button class="btn full">' +
      (id ? "Simpan perubahan" : "Buat kategori") +
      "</button></form>",
  );
}
function companyForm(id, thenJob = false) {
  const c = state.companies.find((x) => x.id === id) || {};
  showDialog(
    id ? "Edit profil perusahaan" : "Buat profil perusahaan",
    (thenJob
      ? '<p class="muted">Lowongan dipasang atas nama perusahaan. Buat profilnya dulu, setelah itu form lowongan langsung terbuka.</p>'
      : "") +
      '<form data-form="company" data-id="' +
      esc(id || "") +
      '" data-then="' +
      (thenJob ? "job" : "") +
      '">' +
      field(
        "name",
        "Nama perusahaan",
        "text",
        c.name,
        'required maxlength="255"',
      ) +
      field(
        "location",
        "Lokasi",
        "text",
        c.location,
        'required maxlength="255"',
      ) +
      area(
        "description",
        "Tentang perusahaan",
        c.description,
        'maxlength="10000"',
      ) +
      field(
        "website",
        "Website resmi (opsional)",
        "url",
        c.website || "",
        'maxlength="255" placeholder="https://perusahaan.co.id"',
      ) +
      field(
        "email",
        "Email resmi perusahaan (opsional)",
        "email",
        c.email || "",
        'maxlength="255" placeholder="karier@perusahaan.co.id"',
      ) +
      '<p class="tiny muted">Website dan email resmi ditampilkan ke pelamar agar mereka bisa mencocokkan lowongan Anda.</p>' +
      formError +
      '<button class="btn full">' +
      (thenJob ? "Simpan dan Lanjut ke Lowongan" : "Simpan perusahaan") +
      "</button></form>",
  );
}
// Lowongan baru butuh email terverifikasi dan minimal satu perusahaan.
async function openJobForm(id) {
  if (!id) {
    state.user = await api("/profile");
    if (needsVerification()) {
      showDialog(
        "Verifikasi email terlebih dahulu",
        "<p>Lowongan baru bisa diterbitkan setelah email akun Anda diverifikasi.</p>" +
          (mailUnavailable()
            ? '<div class="notice warn">' + demoMailNote + "</div>"
            : link("#/verify-email", "Verifikasi email")),
      );
      return;
    }
    if (!state.companies.length) {
      companyForm(undefined, true);
      return;
    }
  }
  const hash = id
    ? "#/employer/jobs/" + encodeURIComponent(id) + "/edit"
    : "#/employer/jobs/new";
  if (location.hash === hash) await route();
  else location.hash = hash;
}
const money = (v) => (v == null || v === "" ? "" : currency(v));
// Kartu pratinjau memakai tampilan yang sama dengan hasil pencarian.
function jobPreview(j) {
  const company =
    state.companies.find((c) => c.id === j.company_id) ||
    state.companies[0] ||
    {};
  return card({
    ...j,
    id: "pratinjau",
    title: j.title || "Judul posisi",
    company_name: company.name || "Perusahaan",
    company_logo_updated_at: company.logo_updated_at,
    created_at: new Date().toISOString(),
  });
}
function readJobForm(form) {
  const data = Object.fromEntries(new FormData(form));
  data.openings = data.openings ? Number(data.openings) : null;
  for (const k of ["salary_min", "salary_max"]) {
    const digits = data[k].replace(/\D/g, "");
    data[k] = digits === "" ? null : Number(digits);
  }
  data.is_salary_visible = $("[name=is_salary_visible]", form).checked;
  return data;
}
// Pemeriksaan sebelum terbit: label dan kalimat pemicunya dari aturan yang sama
// dengan pemeriksaan setelah terbit (tanpa AI).
function riskCheckHtml(r) {
  if (!r)
    return '<p class="muted tiny">Mulai menulis judul dan deskripsi untuk melihat hasil pemeriksaan.</p>';
  const label = RISK_LABELS[r.level];
  const quoted = new Set(r.matches.map((m) => m.reason));
  const items = [
    ...r.matches.map(
      (m) => "<li>" + esc(m.reason) + "<q>" + esc(m.excerpt) + "</q></li>",
    ),
    ...r.reasons
      .filter((x) => !quoted.has(x))
      .map((x) => "<li>" + esc(x) + "</li>"),
  ];
  return (
    '<p class="risk-check-label ' +
    label[1] +
    '">' +
    sign(label[1]) +
    esc(label[0]) +
    "</p>" +
    (items.length
      ? '<ul class="risk-check-reasons">' + items.join("") + "</ul>"
      : '<p class="tiny">Aturan kata kunci tidak menemukan tanda penipuan.</p>') +
    '<p class="muted tiny">Pemeriksaan AI berjalan setelah lowongan terbit dan bisa menambah catatan. Lowongan tetap bisa diterbitkan; labelnya tampil untuk pelamar.</p>'
  );
}
let riskCheckRun = 0;
async function checkJobRisk(form) {
  const box = $("#risk-check");
  if (!box) return;
  const data = readJobForm(form);
  if (!data.title.trim() && !data.description.trim()) {
    box.innerHTML = riskCheckHtml(null);
    return;
  }
  const run = ++riskCheckRun;
  try {
    const r = await send("/jobs/risk-preview", "POST", {
      title: data.title,
      description: data.description,
      experience_level: data.experience_level,
      salary_max: data.salary_max,
    });
    // Abaikan hasil lama yang datang setelah hasil yang lebih baru.
    if (run === riskCheckRun && box.isConnected)
      box.innerHTML = riskCheckHtml(r);
  } catch {
    if (run === riskCheckRun && box.isConnected)
      box.innerHTML =
        '<p class="muted tiny">Pemeriksaan belum bisa dijalankan. Coba lagi sebentar.</p>';
  }
}
// Halaman pasang/edit lowongan: form di kiri, pratinjau kartu di kanan.
async function jobPage(id) {
  const [mine, owned] = await Promise.all([
    api("/jobs/mine"),
    api("/companies/mine"),
  ]);
  state.jobs = mine.jobs;
  state.companies = owned.companies;
  const back = link("#/employer/jobs", "Kembali ke lowongan", "btn secondary");
  const j = id ? state.jobs.find((x) => x.id === id) : {};
  if (!j)
    return workspace(
      empty(
        "Lowongan tidak ditemukan",
        "Lowongan ini tidak ada atau bukan milik Anda.",
        back,
        "search",
      ),
      "employer/jobs",
      true,
    );
  if (!id && !state.companies.length)
    return workspace(
      empty(
        "Buat profil perusahaan dulu",
        "Lowongan dipasang atas nama perusahaan Anda.",
        '<button class="btn" data-action="job-form">Buat profil perusahaan</button>',
        "building",
      ),
      "employer/jobs",
      true,
    );
  // Lowongan yang diedit langsung diperiksa begitu halamannya tampil.
  if (id)
    setTimeout(() => {
      const form = $("[data-form=job]");
      if (form) checkJobRisk(form);
    }, 0);
  const initial = {
    job_type: "full-time",
    experience_level: "junior",
    location_type: "on-site",
    company_id: state.companies[0]?.id,
    ...j,
  };
  return workspace(
    heading(
      id ? "Edit lowongan" : "Pasang lowongan",
      id
        ? "Perubahan langsung terlihat oleh pelamar setelah disimpan."
        : "Lengkapi detail posisi. Pratinjau di samping mengikuti isian Anda.",
    ) +
      '<div class="job-editor"><section class="panel">' +
      jobForm(id, initial) +
      '</section><aside class="job-preview" aria-label="Pratinjau lowongan"><p class="sidebar-label">Pratinjau</p><div id="job-preview" inert>' +
      jobPreview(initial) +
      '</div><p class="tiny muted">Begini lowongan tampil di hasil pencarian.</p><section class="panel risk-check" aria-labelledby="risk-check-title"><h2 class="risk-check-title" id="risk-check-title">Pemeriksaan sebelum terbit</h2><div id="risk-check" aria-live="polite">' +
      riskCheckHtml(null) +
      "</div></section></aside></div>",
    "employer/jobs",
    true,
  );
}
function jobForm(id, j) {
  return (
    '<form data-form="job" data-id="' +
    esc(id || "") +
    '"><div class="form-grid"><div class="span-2">' +
    field(
      "title",
      "Judul posisi",
      "text",
      j.title,
      'required maxlength="255"',
    ) +
    "</div>" +
    select(
      "category_id",
      "Kategori",
      state.categories.map((c) => [c.id, c.name]),
      j.category_id,
    ) +
    select(
      "job_type",
      "Tipe pekerjaan",
      ["full-time", "part-time", "contract", "internship", "freelance"],
      j.job_type || "full-time",
    ) +
    select(
      "experience_level",
      "Pengalaman",
      ["entry", "junior", "mid", "senior", "lead"],
      j.experience_level || "junior",
    ) +
    select(
      "location_type",
      "Sistem kerja",
      ["remote", "hybrid", "on-site"],
      j.location_type || "on-site",
    ) +
    field("location_city", "Kota", "text", j.location_city, 'maxlength="255"') +
    field(
      "openings",
      "Jumlah orang dibutuhkan (opsional)",
      "number",
      j.openings ?? "",
      'min="1" max="9999" step="1" inputmode="numeric" placeholder="Contoh: 2"',
    ) +
    field(
      "salary_min",
      "Gaji minimum / bulan (Rp)",
      "text",
      money(j.salary_min),
      'inputmode="numeric" autocomplete="off" data-money placeholder="Contoh: 5.000.000"',
    ) +
    field(
      "salary_max",
      "Gaji maksimum / bulan (Rp)",
      "text",
      money(j.salary_max),
      'inputmode="numeric" autocomplete="off" data-money placeholder="Contoh: 8.000.000"',
    ) +
    '</div><p class="salary-hint" role="status"></p><label class="check"><input type="checkbox" name="is_salary_visible" ' +
    (j.is_salary_visible ? "checked" : "") +
    "> Tampilkan gaji di lowongan</label>" +
    area(
      "description",
      "Deskripsi, tanggung jawab & kualifikasi",
      j.description,
      'required maxlength="20000"',
    ) +
    formError +
    '<div class="form-actions">' +
    link("#/employer/jobs", "Batal", "btn secondary") +
    '<button class="btn">' +
    (id ? "Simpan perubahan" : "Publikasikan lowongan") +
    "</button></div></form>"
  );
}
async function apply(id) {
  if (!state.user) {
    location.hash = "#/login?next=" + encodeURIComponent("/jobs/" + id);
    return;
  }
  if (state.user.role !== "user")
    throw Error("Gunakan akun pelamar untuk mengirim lamaran");
  state.user = await api("/profile");
  if (!state.user.email_verified_at) {
    showDialog(
      "Verifikasi email terlebih dahulu",
      "<p>Anda bisa menyiapkan CV sekarang. Verifikasi email diperlukan sebelum mengirim lamaran.</p>" +
        link("#/verify-email", "Verifikasi email"),
    );
    return;
  }
  const d = await api("/documents");
  if (!d.documents.length) {
    showDialog(
      "Siapkan CV Anda",
      empty(
        "Satu langkah sebelum melamar",
        "Unggah CV dalam format PDF. Setelah terunggah, tautan kembali ke lowongan ini muncul di halaman Dokumen CV.",
        link("#/account/documents?job=" + encodeURIComponent(id), "Unggah CV"),
        "file",
      ),
    );
    return;
  }
  // Lowongan Perlu diperjelas: catatannya diulang dan pelamar menyatakan sudah mengecek.
  const job = await api("/jobs/" + encodeURIComponent(id)).catch(() => null);
  const caution = job?.risk_level === "sedang";
  const reasons =
    caution && Array.isArray(job.risk_reasons) ? job.risk_reasons : [];
  showDialog(
    "Kirim lamaran",
    (caution
      ? '<div class="apply-caution">' +
        sign("warn") +
        "<div><strong>Lowongan ini perlu diperjelas</strong>" +
        (reasons.length
          ? "<ul>" +
            reasons.map((r) => "<li>" + esc(r) + "</li>").join("") +
            "</ul>"
          : "") +
        "</div></div>"
      : "") +
      '<p class="muted tiny">Pilih CV yang paling sesuai untuk posisi ini. Dokumen yang dikirim akan disimpan sebagai riwayat lamaran.</p><form data-form="apply" data-id="' +
      esc(id) +
      '">' +
      select(
        "document_id",
        "CV pilihan Anda",
        d.documents.map((x) => [x.id, x.originalName]),
        d.documents[0].id,
      ) +
      area(
        "cover_letter",
        "Pesan untuk perekrut (opsional)",
        "",
        'maxlength="5000"',
      ) +
      // Satu pengingat keamanan tepat sebelum lamaran dikirim.
      '<p class="apply-reminder">' +
      icon("shield") +
      "Perusahaan yang sah tidak meminta biaya. Jangan transfer uang setelah melamar.</p>" +
      (caution
        ? '<label class="check confirm-check"><input type="checkbox" name="checked_official" required>Saya sudah mengecek situs atau email resmi perusahaan ini.</label>'
        : "") +
      formError +
      '<button class="btn full">' +
      (caution ? "Tetap kirim lamaran" : "Kirim lamaran") +
      "</button></form>",
  );
}
const timeline = (history) =>
  '<ol class="timeline">' +
  history
    .map(
      (h, i) =>
        '<li class="' +
        (i === history.length - 1 ? "latest " : "") +
        esc(h.status) +
        '"><strong>' +
        esc(label(h.status)) +
        "</strong><small>" +
        esc(dateTime(h.at)) +
        "</small></li>",
    )
    .join("") +
  "</ol>";
async function applicationDetail(id) {
  const listed = state.applications.find((x) => x.id === id);
  if (!listed) return;
  // Detail memuat riwayat tahap; data daftar dipakai bila detail gagal dimuat.
  const a = await api("/applications/" + encodeURIComponent(id)).catch(
    () => listed,
  );
  const recruiter = state.user.role !== "user",
    active = ["pending", "reviewing", "interview"].includes(a.status);
  showDialog(
    recruiter ? a.applicant_name : "Detail lamaran",
    "<h3>" +
      esc(a.title) +
      '</h3><p class="muted tiny">' +
      esc(a.company_name) +
      ", dikirim " +
      date(a.created_at) +
      "</p>" +
      (a.history
        ? timeline(a.history)
        : statusTag(a.status) +
          '<p class="muted tiny">Pembaruan terakhir: ' +
          esc(dateTime(a.updated_at || a.created_at)) +
          "</p>") +
      (recruiter
        ? '<div class="divider"></div><h3 class="sub-title">Profil pelamar</h3>' +
          applicantSummary(a.applicant_profile)
        : "") +
      '<div class="divider"></div><p class="detail-description">' +
      esc(a.cover_letter || "Tidak ada pesan tambahan.") +
      "</p>" +
      (a.document_id && a.status !== "withdrawn"
        ? '<button class="btn secondary" data-action="download" data-id="' +
          esc(a.document_id) +
          '" data-name="CV-' +
          esc(a.applicant_name) +
          '.pdf">' +
          icon("file") +
          "Unduh CV</button>"
        : "") +
      (recruiter && active
        ? '<div class="divider"></div><form data-form="application-status" data-id="' +
          esc(id) +
          '">' +
          select(
            "status",
            "Tahap seleksi",
            a.status === "interview"
              ? ["interview", "accepted", "rejected"]
              : ["reviewing", "interview", "accepted", "rejected"],
            a.status === "pending" ? "reviewing" : a.status,
          ) +
          formError +
          '<button class="btn full">Perbarui status</button></form>'
        : !recruiter && active
          ? '<div class="divider"></div><button class="btn danger" data-action="withdraw" data-id="' +
            esc(id) +
            '">Tarik lamaran</button>'
          : ""),
  );
}
