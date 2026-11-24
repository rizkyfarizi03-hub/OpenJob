"use strict";
// Halaman admin untuk kategori lowongan.
async function adminCategories() {
  const d = await api("/categories");
  state.categories = d.categories;
  return workspace(
    heading(
      "Kelola kategori",
      "Atur kategori bidang pekerjaan untuk lowongan.",
    ) +
      '<div class="section-head"><h2>Daftar Kategori (' +
      d.categories.length +
      ')</h2><button class="btn" data-action="category-form">' +
      icon("plus") +
      'Tambah Kategori</button></div><div class="table-wrap"><table><thead><tr><th>Nama kategori</th><th>ID</th><th>Aksi</th></tr></thead><tbody>' +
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
      "Lowongan yang dilaporkan pengguna. Buka lowongannya untuk menilai, lalu turunkan bila terbukti menipu. Lowongan yang diturunkan ditutup dan tidak bisa dibuka kembali oleh perekrut.",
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
