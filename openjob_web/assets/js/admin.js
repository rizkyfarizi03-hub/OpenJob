"use strict";
// Halaman admin: kategori, laporan pengguna, dan lowongan yang ditandai otomatis.
async function adminCategories() {
  const d = await api("/categories");
  state.categories = d.categories;
  return workspace(
    heading(
      "Kelola kategori",
      "Atur kategori bidang pekerjaan untuk lowongan.",
    ) +
      '<div class="section-head"><h2>Daftar kategori (' +
      d.categories.length +
      ')</h2><button class="btn" data-action="category-form">' +
      icon("plus") +
      'Tambah kategori</button></div><div class="table-wrap"><table><thead><tr><th>Nama kategori</th><th>ID</th><th>Aksi</th></tr></thead><tbody>' +
      (d.categories.length
        ? d.categories
            .map(
              (c) =>
                "<tr><td><strong>" +
                esc(c.name) +
                "</strong></td><td><small>" +
                esc(c.id) +
                '</small></td><td><div class="actions"><button class="btn secondary small" data-action="category-form" data-id="' +
                esc(c.id) +
                '" data-name="' +
                esc(c.name) +
                '">Edit</button><button class="btn danger small" data-action="delete-category" data-id="' +
                esc(c.id) +
                '">Hapus</button></div></td></tr>',
            )
            .join("")
        : '<tr><td colspan="3"><p class="muted tiny">Belum ada kategori.</p></td></tr>') +
      "</tbody></table></div>",
    "admin/categories",
    true,
  );
}
// Laporan lowongan dari pengguna, terbaru di atas.
async function adminReports() {
  const d = await api("/jobs/reports");
  const reasonText = Object.fromEntries(REPORT_REASONS);
  return workspace(
    heading(
      "Laporan lowongan",
      "Lowongan yang dilaporkan pengguna. Buka lowongannya untuk menilai, lalu turunkan bila terbukti menipu, atau tolak laporannya bila tidak berdasar. Laporan yang ditolak tidak lagi memengaruhi label lowongan dan perusahaan.",
    ) +
      (d.reports.length
        ? '<div class="table-wrap"><table><thead><tr><th>Lowongan</th><th>Alasan</th><th>Keterangan</th><th>Pelapor</th><th>Waktu</th><th>Tindakan</th></tr></thead><tbody>' +
          d.reports
            .map(
              (r) =>
                "<tr><td><strong>" +
                link("#/jobs/" + r.job_id, esc(r.job_title), "") +
                "</strong><small>" +
                esc(r.company_name) +
                ", " +
                r.job_report_count +
                " laporan</small>" +
                riskTag(r) +
                '</td><td data-label="Alasan">' +
                esc(reasonText[r.reason] || r.reason) +
                '</td><td data-label="Keterangan">' +
                esc(r.note || "—") +
                '</td><td data-label="Pelapor">' +
                esc(r.reporter_name) +
                '</td><td data-label="Waktu">' +
                dateTime(r.created_at) +
                "</td><td>" +
                (r.moderated_at
                  ? '<span class="tag risk">Diturunkan</span><button class="btn secondary small" data-action="restore-job" data-id="' +
                    esc(r.job_id) +
                    '">Pulihkan</button>'
                  : '<button class="btn danger small" data-action="moderate-job" data-id="' +
                    esc(r.job_id) +
                    '">Turunkan</button>') +
                '<button class="btn secondary small" data-action="dismiss-reports" data-id="' +
                esc(r.job_id) +
                '">Tolak laporan</button>' +
                "</td></tr>",
            )
            .join("") +
          "</tbody></table></div>"
        : empty(
            "Belum ada laporan",
            "Saat pengguna melaporkan lowongan, laporannya muncul di sini untuk Anda tinjau. Lowongan berlabel Bahaya sudah otomatis tidak bisa dilamar.",
            "",
            "flag",
          )),
    "admin/reports",
    true,
  );
}

// Lowongan yang ditandai pemeriksaan otomatis dan belum ditinjau admin. Bahaya di atas.
function adminFlagged(jobs) {
  return workspace(
    heading(
      "Ditandai otomatis",
      "Lowongan tayang yang diberi label Bahaya atau Perlu diperjelas oleh pemeriksaan otomatis. Turunkan bila terbukti menipu. Tandai sudah ditinjau bila wajar: labelnya tetap tampil untuk pelamar, dan lowongan kembali ke sini bila diperiksa ulang.",
    ) +
      (jobs.length
        ? '<div class="table-wrap"><table><thead><tr><th>Lowongan</th><th>Alasan</th><th>Diperiksa</th><th>Laporan</th><th>Tindakan</th></tr></thead><tbody>' +
          jobs
            .map(
              (j) =>
                "<tr><td><strong>" +
                link("#/jobs/" + j.id, esc(j.title), "") +
                "</strong><small>" +
                esc(j.company_name) +
                ", " +
                j.applicant_count +
                ' pelamar</small><span class="flag-tag">' +
                riskTag(j) +
                '</span></td><td data-label="Alasan"><ul class="flag-reasons">' +
                (j.risk_reasons || [])
                  .map((r) => "<li>" + esc(r) + "</li>")
                  .join("") +
                '</ul></td><td data-label="Diperiksa" class="flag-checked">' +
                dateTime(j.risk_checked_at) +
                "<small>Dengan " +
                riskSource(j) +
                '</small></td><td data-label="Laporan">' +
                (j.report_count
                  ? link(
                      "#/admin/reports",
                      j.report_count + " laporan",
                      "text-link",
                    )
                  : "Belum ada") +
                '</td><td><div class="actions"><button class="btn secondary small" data-action="risk-review" data-id="' +
                esc(j.id) +
                '">Sudah ditinjau</button><button class="btn danger small" data-action="moderate-job" data-id="' +
                esc(j.id) +
                '">Turunkan</button></div></td></tr>',
            )
            .join("") +
          "</tbody></table></div>"
        : empty(
            "Tidak ada yang menunggu tinjauan",
            "Lowongan yang diberi label Bahaya atau Perlu diperjelas oleh pemeriksaan otomatis akan muncul di sini. Yang sudah ditinjau kembali bila perekrut mengubahnya dan labelnya muncul lagi.",
            "",
            "shield",
          )),
    "admin/flagged",
    true,
  );
}
