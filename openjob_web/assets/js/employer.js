"use strict";
// Dasbor perekrut: ringkasan, lowongan, pelamar, perusahaan, dan langkah awal.
function applicantPagination(p) {
  if (p.pages <= 1 && p.page === 1) return "";
  return (
    '<nav class="pagination" aria-label="Halaman pelamar"><button class="btn secondary small" data-action="applicant-page" data-page="' +
    (p.page - 1) +
    '" ' +
    (p.page <= 1 ? "disabled" : "") +
    ">Sebelumnya</button><span>Halaman " +
    p.page +
    ", total " +
    p.total +
    ' lamaran</span><button class="btn secondary small" data-action="applicant-page" data-page="' +
    (p.page + 1) +
    '" ' +
    (p.page >= p.pages ? "disabled" : "") +
    ">Berikutnya</button></nav>"
  );
}
async function employer(section, params = new URLSearchParams()) {
  const editor = section.match(/^employer\/jobs\/(?:new|([^/]+)\/edit)$/);
  if (editor) return jobPage(editor[1] && decodeURIComponent(editor[1]));
  if (section === "employer/candidates") return candidatesPage(params);
  if (section === "employer/shortlist") return shortlistPage();
  const companyOnly = section === "employer/company",
    needsApplicants =
      section === "employer" || section === "employer/applicants";
  const applicantQuery = new URLSearchParams({
    limit: section === "employer/applicants" ? "20" : "1",
    page: section === "employer/applicants" ? params.get("page") || "1" : "1",
  });
  if (section === "employer/applicants")
    for (const key of ["job_id", "status"])
      if (params.get(key)) applicantQuery.set(key, params.get(key));
  const [j, c, a] = await Promise.all([
    companyOnly ? Promise.resolve({ jobs: [] }) : api("/jobs/mine"),
    section === "employer/applicants"
      ? Promise.resolve({ companies: [] })
      : api("/companies/mine"),
    needsApplicants
      ? api("/applications?" + applicantQuery)
      : Promise.resolve({ applications: [] }),
  ]);
  if (needsApplicants && (!a.summary || !a.pagination))
    throw Error(
      "Server masih memakai versi sebelumnya. Hentikan server OpenJob, jalankan kembali, lalu muat ulang halaman ini.",
    );
  state.jobs = j.jobs;
  state.companies = c.companies;
  state.applications = a.applications;
  if (section === "employer/company")
    return workspace(
      heading(
        "Profil perusahaan",
        "Identitas perusahaan yang tampil di setiap lowongan Anda: nama, logo, deskripsi, website, dan email resmi.",
      ) +
        (c.companies.length
          ? c.companies
              .map(
                (x) =>
                  '<section class="panel"><div class="section-head"><div><h2>' +
                  esc(x.name) +
                  "</h2><p>" +
                  esc(x.location) +
                  '</p></div><button class="btn secondary small" data-action="company-form" data-id="' +
                  esc(x.id) +
                  '">Edit profil</button></div><div class="logo-row">' +
                  avatar(x.name, 0, x.id, x.logo_updated_at) +
                  '<form data-form="company-logo" data-id="' +
                  esc(x.id) +
                  '"><label class="btn secondary small" for="logo-' +
                  esc(x.id) +
                  '">' +
                  (x.logo_updated_at ? "Ganti logo" : "Unggah logo") +
                  '</label><input class="visually-hidden" type="file" id="logo-' +
                  esc(x.id) +
                  '" name="logo" accept="image/png,image/jpeg,image/webp">' +
                  formError +
                  "</form>" +
                  (x.logo_updated_at
                    ? '<button class="btn danger small" data-action="delete-logo" data-id="' +
                      esc(x.id) +
                      '">Hapus logo</button>'
                    : "") +
                  '<small class="muted">PNG, JPG, atau WebP. Maksimal 512 KB.</small></div><p class="detail-description">' +
                  esc(x.description || "Belum ada deskripsi perusahaan.") +
                  "</p>" +
                  companyContact(x, true) +
                  '<h3 class="sub-title">Penilaian otomatis</h3><div class="risk-cell">' +
                  riskDetail(x) +
                  '</div><p class="tiny muted">Lengkapi deskripsi, website, dan email resmi yang terverifikasi agar perusahaan lebih dipercaya pelamar. Penilaian diperbarui setiap kali profil diubah.</p>' +
                  link(
                    "#/companies/" + x.id,
                    "Lihat profil publik " + icon("arrow"),
                    "text-link",
                  ) +
                  "</section>",
              )
              .join("")
          : empty(
              "Profil perusahaan belum dibuat",
              "Satu akun perekrut mengelola satu perusahaan. Buat profilnya sebelum memasang lowongan.",
              '<button class="btn" data-action="company-form">' +
                icon("plus") +
                "Buat profil perusahaan</button>",
              "building",
            )),
      section,
      true,
    );
  if (section === "employer/applicants")
    return workspace(
      heading(
        "Pelamar masuk",
        "Tinjau CV dan kelola proses seleksi kandidat.",
      ) +
        '<div class="applicant-filters">' +
        select(
          "applicant-filter",
          "Filter posisi",
          j.jobs.map((x) => [x.id, x.title]),
          params.get("job_id") || "",
          "Semua lowongan",
        ) +
        select(
          "applicant-status-filter",
          "Tahap seleksi",
          [
            ["pending", "Menunggu ditinjau"],
            ["reviewing", "Sedang ditinjau"],
            ["interview", "Tahap wawancara"],
            ["accepted", "Diterima"],
            ["rejected", "Belum sesuai"],
            ["withdrawn", "Ditarik"],
          ],
          params.get("status") || "",
          "Semua status",
        ) +
        '</div><div class="results-head"><span><strong>' +
        a.pagination.total +
        "</strong> lamaran sesuai filter</span>" +
        (params.get("job_id") || params.get("status")
          ? link("#/employer/applicants", "Reset filter", "text-link")
          : "") +
        '</div><div id="applicant-table">' +
        (a.applications.length
          ? applicationsTable(a.applications, true)
          : empty(
              "Tidak ada lamaran di halaman ini",
              "Ubah filter atau kembali ke halaman sebelumnya.",
              "",
              "users",
            )) +
        "</div>" +
        applicantPagination(a.pagination),
      section,
      true,
    );
  const table = j.jobs.length
    ? '<div class="table-wrap"><table><thead><tr><th>Lowongan</th><th>Status</th><th>Pemeriksaan</th><th>Pelamar</th><th>Aksi</th></tr></thead><tbody>' +
      j.jobs
        .map(
          (x) =>
            "<tr><td><strong>" +
            esc(x.title) +
            "</strong><small>" +
            esc(x.company_name) +
            ", " +
            esc(x.location_city || label(x.location_type)) +
            '</small></td><td data-label="Status">' +
            (x.moderated_at
              ? '<span class="tag risk">Diturunkan admin</span>'
              : statusTag(x.status)) +
            '</td><td class="risk-cell" data-label="Pemeriksaan">' +
            riskDetail(x) +
            '</td><td data-label="Pelamar">' +
            x.applicant_count +
            '</td><td><div class="actions"><button class="btn secondary small" data-action="job-form" data-id="' +
            esc(x.id) +
            '">Edit</button>' +
            (x.moderated_at
              ? ""
              : '<button class="btn secondary small" data-action="toggle-job" data-id="' +
                esc(x.id) +
                '">' +
                (x.status === "open" ? "Tutup" : "Buka") +
                "</button>") +
            '<button class="btn danger small" data-action="delete-job" data-id="' +
            esc(x.id) +
            '">Hapus</button>' +
            link("#/jobs/" + x.id, "Lihat", "text-link") +
            "</div></td></tr>",
        )
        .join("") +
      "</tbody></table></div>"
    : "";
  const guide = onboarding(c, j);
  return workspace(
    heading(
      section === "employer" ? "Ringkasan rekrutmen" : "Lowongan saya",
      section === "employer"
        ? "Semua aktivitas rekrutmen Anda, dalam satu tempat."
        : "Kelola posisi yang sedang dibuka untuk tim Anda.",
    ) +
      guide +
      (section === "employer" && (j.jobs.length || a.summary.total)
        ? '<div class="stats">' +
          stat(
            "Lowongan aktif",
            j.jobs.filter((x) => x.status === "open").length,
          ) +
          stat("Total lamaran", a.summary.total) +
          stat("Menunggu ditinjau", a.summary.pending) +
          "</div>"
        : "") +
      (j.jobs.length
        ? '<div class="section-head"><h2>' +
          (section === "employer" ? "Lowongan saya" : "Daftar lowongan") +
          '</h2><button class="btn" data-action="job-form">' +
          icon("plus") +
          "Pasang lowongan</button></div>" +
          riskLegend +
          table
        : guide
          ? ""
          : empty(
              "Belum ada lowongan",
              "Pasang lowongan pertama Anda.",
              '<button class="btn" data-action="job-form">' +
                icon("plus") +
                "Pasang lowongan</button>",
              "bag",
            )),
    section,
    true,
    !guide,
  );
}
// Tiga langkah awal perekrut; hilang setelah lowongan pertama terpasang.
function onboarding(c, j) {
  const unverified = needsVerification();
  const steps = [
    [
      !unverified,
      "Verifikasi email",
      !unverified
        ? "Email Anda sudah terverifikasi."
        : mailUnavailable()
          ? demoMailNote
          : "Buka tautan yang dikirim ke " + esc(state.user.email) + ".",
      mailUnavailable()
        ? ""
        : link("#/verify-email", "Verifikasi", "btn secondary small"),
    ],
    [
      c.companies.length > 0,
      "Buat profil perusahaan",
      "Lowongan dipasang atas nama perusahaan Anda.",
      '<button class="btn secondary small" data-action="company-form">Buat profil</button>',
    ],
    [
      j.jobs.length > 0,
      "Pasang lowongan pertama",
      "Lowongan tampil di pencarian setelah diterbitkan.",
      '<button class="btn secondary small" data-action="job-form">Pasang lowongan</button>',
    ],
  ];
  if (steps.every(([done]) => done)) return "";
  // Langkah yang disorot adalah yang pertama bisa dikerjakan sekarang.
  const next = steps.findIndex(([done, , , action]) => !done && action);
  return (
    '<section class="panel onboarding" aria-label="Langkah memulai"><h2>Mulai merekrut dalam tiga langkah</h2><ol class="steps">' +
    steps
      .map(
        ([done, title, text, action], i) =>
          '<li class="step' +
          (done ? " done" : i === next ? " current" : "") +
          '"><span class="step-mark" aria-hidden="true">' +
          (done ? icon("check") : i + 1) +
          "</span><div><strong>" +
          title +
          "</strong><p>" +
          text +
          "</p></div>" +
          (done
            ? '<span class="step-state">Selesai</span>'
            : i === next
              ? action.replace("btn secondary small", "btn small")
              : action) +
          "</li>",
      )
      .join("") +
    "</ol></section>"
  );
}
