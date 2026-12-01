"use strict";
// Kerangka dasbor dan tabel lamaran yang dipakai pelamar dan perekrut.
function workspace(content, section, employer = false, notice = true) {
  const isAdmin = state.user?.role === "admin";
  // Admin hanya melihat tugasnya sendiri: laporan lebih dulu, lalu kategori.
  const links = isAdmin
    ? [
        ["admin/reports", "flag", "Laporan lowongan"],
        [
          "admin/flagged",
          "shield",
          "Ditandai otomatis" +
            (state.flaggedCount
              ? '<span class="menu-count" aria-label="' +
                state.flaggedCount +
                ' menunggu tinjauan">' +
                state.flaggedCount +
                "</span>"
              : ""),
        ],
        ["admin/categories", "tag", "Kategori lowongan"],
        ["account/profile", "users", "Profil saya"],
      ]
    : employer
      ? [
          ["employer", "grid", "Ringkasan"],
          ["employer/jobs", "bag", "Lowongan saya"],
          ["employer/applicants", "users", "Pelamar"],
          ["employer/candidates", "search", "Cari kandidat"],
          ["employer/shortlist", "bookmark", "Shortlist"],
          ["employer/company", "building", "Profil perusahaan"],
          ["account/profile", "file", "Profil saya"],
        ]
      : [
          ["account", "grid", "Lamaran saya"],
          ["account/recommended", "check", "Rekomendasi"],
          [
            "account/invitations",
            "chat",
            "Undangan" +
              (state.inviteCount
                ? '<span class="menu-count" aria-label="' +
                  state.inviteCount +
                  ' belum dibaca">' +
                  state.inviteCount +
                  "</span>"
                : ""),
          ],
          ["account/saved", "bookmark", "Tersimpan"],
          ["account/documents", "file", "Dokumen CV"],
          ["account/profile", "users", "Profil saya"],
        ];
  return (
    '<div class="workspace"><aside class="sidebar" aria-label="Menu dashboard"><p class="sidebar-label">' +
    (isAdmin ? "Menu admin" : employer ? "Menu perekrut" : "Menu pelamar") +
    "</p>" +
    links
      .map(([p, i, t]) =>
        link("#/" + p, icon(i) + t, section === p ? "active" : ""),
      )
      .join("") +
    '</aside><div class="workspace-main">' +
    (notice ? verificationNotice() : "") +
    content +
    "</div></div>"
  );
}
const dateTime = (v) =>
  new Date(v).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const stat = (t, v) =>
  '<div class="stat"><span>' + t + "</span><strong>" + v + "</strong></div>";
function applicationsTable(items, employer) {
  if (!items.length)
    return empty(
      employer ? "Belum ada lamaran masuk" : "Perjalanan Anda dimulai di sini",
      employer
        ? "Lamaran akan muncul ketika kandidat melamar lowongan Anda."
        : "Temukan pekerjaan yang cocok dan kirim lamaran pertama Anda.",
      link(
        employer ? "#/employer/jobs" : "#/jobs",
        employer ? "Kelola lowongan" : "Cari lowongan",
      ),
    );
  return (
    '<div class="table-wrap"><table><thead><tr><th>' +
    (employer ? "Pelamar" : "Posisi & perusahaan") +
    "</th>" +
    (employer ? "<th>Posisi</th>" : "") +
    "<th>Tanggal</th><th>Status</th><th>Aksi</th></tr></thead><tbody>" +
    items
      .map(
        (a) =>
          "<tr><td><strong>" +
          (employer
            ? esc(a.applicant_name)
            : link("#/jobs/" + a.job_id, esc(a.title), "")) +
          "</strong><small>" +
          esc(employer ? a.applicant_email : a.company_name) +
          "</small></td>" +
          (employer
            ? '<td data-label="Posisi">' + esc(a.title) + "</td>"
            : "") +
          '<td data-label="Tanggal">' +
          date(a.created_at) +
          '</td><td data-label="Status">' +
          statusTag(a.status) +
          '<small class="status-updated">Diperbarui ' +
          esc(dateTime(a.updated_at || a.created_at)) +
          '</small></td><td><button class="btn secondary small" data-action="application-detail" data-id="' +
          esc(a.id) +
          '">Lihat detail</button></td></tr>',
      )
      .join("") +
    "</tbody></table></div>"
  );
}
