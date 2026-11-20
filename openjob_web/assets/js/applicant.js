"use strict";
// Dasbor pelamar: lamaran, lowongan tersimpan, dokumen, dan profil.
async function account(section, params = new URLSearchParams()) {
  if (section === "account/profile")
    return workspace(
      heading(
        "Profil Saya",
        state.user.role === "user"
          ? "Kelola informasi akun Anda."
          : "Informasi orang yang mengelola akun ini. Identitas perusahaan diatur di Profil Perusahaan.",
      ) +
        '<section class="panel"><h2>Informasi pribadi</h2><form data-form="profile"><div class="form-grid">' +
        field(
          "name",
          "Nama lengkap",
          "text",
          state.user.name,
          'required maxlength="255" autocomplete="name"',
        ) +
        field(
          "email",
          "Alamat email",
          "email",
          state.user.email,
          'required autocomplete="email"',
        ) +
        "</div>" +
        field(
          "current_password",
          "Password saat ini (untuk mengganti email atau password)",
          "password",
          "",
          'autocomplete="current-password"',
        ) +
        field(
          "password",
          "Password baru (opsional)",
          "password",
          "",
          'minlength="8" maxlength="72" autocomplete="new-password"',
        ) +
        '<p class="tiny muted">Kosongkan password jika tidak ingin mengubahnya.</p>' +
        formError +
        '<button class="btn">Simpan Perubahan</button></form></section>',
      section,
      state.user.role !== "user",
    );
  if (section === "account/saved") {
    const d = await api("/bookmarks");
    return workspace(
      heading(
        "Lowongan Tersimpan",
        "Kembali ke lowongan pilihan saat Anda siap melamar.",
      ) +
        '<div class="job-grid">' +
        (d.bookmarks.length
          ? d.bookmarks.map((b, i) => card({ ...b, id: b.job_id }, i)).join("")
          : empty(
              "Belum ada lowongan tersimpan",
              "Klik ikon simpan pada lowongan yang menarik perhatian Anda.",
              link("#/jobs", "Jelajahi Lowongan"),
            )) +
        "</div>",
      section,
    );
  }
  if (section === "account/documents") {
    const d = await api("/documents");
    return workspace(
      heading(
        "Dokumen CV",
        "Unggah CV Anda dan pilih dokumen yang sesuai untuk setiap lamaran.",
      ) +
        (params.get("job") && d.documents.length
          ? '<div class="notice">CV sudah tersedia. ' +
            link(
              "#/jobs/" + encodeURIComponent(params.get("job")),
              "Lanjutkan lamaran",
              "btn secondary",
            ) +
            "</div>"
          : "") +
        '<section class="panel"><h2>Unggah CV</h2><form data-form="upload" class="upload-zone"><div class="field"><label for="document">Pilih berkas PDF</label><input type="file" id="document" name="document" accept=".pdf,application/pdf" required><small>Maksimal 5 MB. CV hanya tersedia untuk Anda dan perekrut yang menerima lamaran Anda.</small></div>' +
        formError +
        '<button class="btn">Unggah Dokumen ' +
        icon("plus") +
        '</button></form></section><section class="panel"><h2>Dokumen saya</h2>' +
        (d.documents.length
          ? d.documents
              .map(
                (x) =>
                  '<div class="document-row"><div class="mini-icon">' +
                  icon("file") +
                  '</div><div class="document-info"><strong>' +
                  esc(x.originalName) +
                  "</strong><small>" +
                  Math.ceil(x.size / 1024) +
                  " KB, diunggah " +
                  date(x.createdAt) +
                  (x.inUse ? ", dipakai dalam lamaran" : "") +
                  '</small></div><div class="actions"><button class="btn secondary small" data-action="download" data-id="' +
                  esc(x.id) +
                  '" data-name="' +
                  esc(x.originalName) +
                  '">Unduh</button><button class="btn danger small" data-action="delete-document" data-id="' +
                  esc(x.id) +
                  '" ' +
                  (x.inUse
                    ? 'disabled title="CV disimpan sebagai riwayat lamaran"'
                    : "") +
                  ">Hapus</button></div></div>",
              )
              .join("")
          : '<p class="muted tiny">Belum ada dokumen. Unggah CV pertama Anda di atas.</p>') +
        "</section>",
      section,
    );
  }
  const d = await api("/profile/applications");
  state.applications = d.applications;
  return workspace(
    heading("Lamaran Saya", "Pantau status dan pembaruan lamaran Anda.") +
      (d.applications.length
        ? '<div class="stats">'
        : '<div class="stats" hidden>') +
      stat("Total lamaran", d.applications.length) +
      stat(
        "Dalam proses",
        d.applications.filter((a) =>
          ["pending", "reviewing", "interview"].includes(a.status),
        ).length,
      ) +
      stat(
        "Diterima",
        d.applications.filter((a) => a.status === "accepted").length,
      ) +
      "</div>" +
      (d.applications.length
        ? '<div class="section-head"><h2>Riwayat lamaran</h2>' +
          link("#/jobs", "Cari Lowongan " + icon("arrow"), "text-link") +
          "</div>"
        : "") +
      applicationsTable(d.applications, false),
    section,
  );
}
