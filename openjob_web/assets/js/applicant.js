"use strict";
// Dasbor pelamar: lamaran, lowongan tersimpan, dokumen, dan profil.
async function account(section, params = new URLSearchParams()) {
  if (state.user.role === "user") {
    if (section === "account/invitations") return invitationsPage();
    // Jumlah undangan yang belum dibaca tampil di menu pelamar.
    state.inviteCount = (await api("/invitations/count")).unseen;
  }
  if (section === "account/profile") {
    const mine =
      state.user.role === "user" ? await api("/profile/applicant") : null;
    if (mine) {
      state.experiences = mine.experiences;
      state.openToWork = mine.profile.open_to_work;
      // CV wajib untuk melamar, jadi ikut dihitung dalam kelengkapan profil.
      mine.hasCv = (await api("/documents")).documents.length > 0;
    }
    return workspace(
      heading(
        "Profil saya",
        state.user.role === "user"
          ? "Profil ini dilihat perekrut di setiap lamaran yang Anda kirim."
          : "Informasi orang yang mengelola akun ini. Identitas perusahaan diatur di Profil perusahaan.",
      ) +
        (mine
          ? applicantProfileForm(mine.profile, mine.experiences, mine.hasCv)
          : "") +
        '<section class="panel"><h2>Data akun</h2><form data-form="profile"><div class="form-grid">' +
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
        '<button class="btn">Simpan perubahan</button></form></section>',
      section,
      state.user.role !== "user",
    );
  }
  if (section === "account/recommended") {
    const d = await api("/jobs/recommended");
    return workspace(
      heading(
        "Rekomendasi untuk Anda",
        "Dipilih dari keahlian, level, lokasi, dan preferensi di profil Anda. Lowongan berlabel Bahaya atau Perlu diperjelas tidak pernah direkomendasikan.",
      ) +
        (d.missing.length
          ? empty(
              "Tambahkan keahlian dulu",
              "Rekomendasi dicari dari keahlian yang disebut di lowongan. Isi keahlian Anda di profil, lalu kembali ke sini.",
              link("#/account/profile", "Lengkapi profil", "btn"),
              "users",
            )
          : d.jobs.length
            ? '<div class="job-list">' +
              d.jobs.map((j, i) => card(j, i, "row")).join("") +
              "</div>"
            : empty(
                "Belum ada lowongan yang cocok",
                "Belum ada lowongan tanpa tanda bahaya yang menyebut keahlian Anda. Coba tambah keahlian di profil, atau cari lowongan sendiri.",
                link("#/jobs", "Cari lowongan", "btn"),
                "search",
              )),
      section,
    );
  }
  if (section === "account/saved") {
    const d = await api("/bookmarks");
    return workspace(
      heading(
        "Lowongan tersimpan",
        "Kembali ke lowongan pilihan saat Anda siap melamar.",
      ) +
        '<div class="job-grid">' +
        (d.bookmarks.length
          ? d.bookmarks.map((b, i) => card({ ...b, id: b.job_id }, i)).join("")
          : empty(
              "Belum ada lowongan tersimpan",
              "Klik ikon simpan pada lowongan yang menarik perhatian Anda.",
              link("#/jobs", "Jelajahi lowongan"),
              "bookmark",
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
    heading("Lamaran saya", "Pantau status dan pembaruan lamaran Anda.") +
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

// Profil pelamar: isi profil, riwayat kerja, dan kelengkapannya.
const EDUCATION_LABELS = [
  ["sma", "SMA/SMK"],
  ["d3", "D3"],
  ["d4", "D4"],
  ["s1", "S1"],
  ["s2", "S2"],
  ["s3", "S3"],
];
const educationLabel = (v) =>
  (EDUCATION_LABELS.find(([k]) => k === v) || [])[1] || "";
// Lulusan baru tanpa riwayat kerja tidak dianggap kurang lengkap.
function profileChecklist(p, exps, hasCv) {
  return [
    ["CV (PDF)", hasCv],
    ["Judul singkat", !!p.headline],
    ["Tentang saya", !!p.about],
    ["Kota domisili", !!p.city],
    ["Level pengalaman", !!p.experience_level],
    ["Pendidikan terakhir", !!(p.education_level && p.school)],
    ["Keahlian", p.skills.length > 0],
    ["Riwayat kerja", exps.length > 0 || p.experience_level === "entry"],
    ["Preferensi kerja", p.preferred_job_types.length > 0],
  ];
}
const monthText = (m) =>
  m
    ? new Date(m + "-01T00:00:00").toLocaleDateString("id-ID", {
        month: "short",
        year: "numeric",
      })
    : "";
const experiencePeriod = (e) =>
  monthText(e.start_month) +
  " – " +
  (e.is_current ? "sekarang" : monthText(e.end_month));
const checks = (name, items, chosen) =>
  '<div class="check-row">' +
  items
    .map(
      (k) =>
        '<label class="check"><input type="checkbox" name="' +
        name +
        '" value="' +
        k +
        '" ' +
        (chosen.includes(k) ? "checked" : "") +
        ">" +
        esc(label(k)) +
        "</label>",
    )
    .join("") +
  "</div>";
// Syarat minimum Open to Work, sama dengan pengecekan di server.
const openToWorkMissing = (p) =>
  [
    [!p.headline, "judul singkat"],
    [!p.city, "kota"],
    [!p.experience_level, "level pengalaman"],
    [!p.skills.length, "minimal satu keahlian"],
  ]
    .filter(([gone]) => gone)
    .map(([, name]) => name);
// Panel Open to Work: status, apa yang terlihat, siapa yang melihat, dan tombolnya.
function openToWorkPanel(p) {
  const missing = openToWorkMissing(p);
  const until = p.open_to_work
    ? new Date(p.open_to_work_until).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
  return (
    '<section class="panel otw' +
    (p.open_to_work ? " on" : "") +
    '"><div class="otw-head"><div><h2>Open to Work</h2><p class="otw-status">' +
    (p.open_to_work
      ? icon("check") + "Aktif sampai " + esc(until)
      : "Tidak aktif") +
    "</p></div>" +
    (p.open_to_work
      ? '<div class="actions"><button class="btn secondary small" data-action="open-to-work" data-enabled="true">Perpanjang 90 hari</button><button class="btn secondary small" data-action="open-to-work" data-enabled="false">Matikan</button></div>'
      : missing.length
        ? ""
        : '<button class="btn" data-action="open-to-work" data-enabled="true">Aktifkan</button>') +
    "</div><p>Saat aktif, perusahaan dengan email resmi terverifikasi bisa menemukan profil Anda dan mengundang Anda melamar. Undangan masuk ke menu Undangan.</p>" +
    '<div class="otw-grid"><div><h3>Yang terlihat</h3><ul><li>Nama depan dan inisial nama belakang</li><li>Judul singkat, tentang saya, kota, dan level pengalaman</li><li>Pendidikan, keahlian, riwayat kerja, dan tautan</li></ul></div><div><h3>Tidak pernah terlihat</h3><ul><li>Email dan nama lengkap</li><li>CV, kecuali Anda melamar</li><li>Gaji harapan dan preferensi kerja</li></ul></div></div>' +
    (missing.length
      ? '<p class="notice">Untuk mengaktifkan, lengkapi dulu ' +
        esc(missing.join(", ")) +
        " di bawah.</p>"
      : "") +
    '<p class="otw-foot"><button class="text-link" data-action="otw-preview">Lihat pratinjau profil Anda</button><span>Aktif 90 hari, lalu mati otomatis.</span></p></section>'
  );
}
// Pratinjau kartu kandidat, diambil dari server supaya sama persis dengan yang dilihat perusahaan.
async function openToWorkPreview() {
  const { candidate } = await api("/profile/open-to-work/preview");
  showDialog(
    "Pratinjau profil untuk perusahaan",
    '<p class="muted tiny">Begini profil Anda tampil di pencarian kandidat.</p><div class="candidate-card"><p class="candidate-name">' +
      esc(candidate.display_name) +
      "</p>" +
      applicantSummary(candidate) +
      "</div>",
  );
}
function applicantProfileForm(p, exps, hasCv) {
  const list = profileChecklist(p, exps, hasCv),
    done = list.filter(([, ok]) => ok).length,
    percent = Math.round((done / list.length) * 100),
    missing = list.filter(([, ok]) => !ok).map(([t]) => t);
  return (
    '<section class="panel completeness"><div class="completeness-head"><h2>Profil ' +
    percent +
    "% lengkap</h2><span>" +
    done +
    " dari " +
    list.length +
    '</span></div><progress max="100" value="' +
    percent +
    '" aria-label="Kelengkapan profil">' +
    percent +
    '%</progress><p class="muted tiny">' +
    (missing.length
      ? "Masih kosong: " +
        esc(missing.join(", ")) +
        "." +
        (hasCv
          ? ""
          : " " + link("#/account/documents", "Unggah CV", "text-link"))
      : "Semua bagian sudah terisi. Perbarui bila ada pengalaman baru.") +
    "</p></section>" +
    openToWorkPanel(p) +
    '<form data-form="applicant-profile"><section class="panel"><h2>Tentang Anda</h2>' +
    field(
      "headline",
      "Judul singkat",
      "text",
      p.headline,
      'maxlength="120" placeholder="Contoh: Fresh graduate Sistem Informasi"',
    ) +
    area(
      "about",
      "Tentang saya",
      p.about,
      'maxlength="1000" placeholder="Ceritakan singkat keahlian dan pekerjaan yang Anda cari."',
    ) +
    '<div class="form-grid">' +
    field(
      "city",
      "Kota domisili",
      "text",
      p.city,
      'maxlength="100" autocomplete="address-level2"',
    ) +
    select(
      "experience_level",
      "Level pengalaman",
      ["entry", "junior", "mid", "senior", "lead"],
      p.experience_level || "",
      "Pilih level",
    ) +
    '</div></section><section class="panel"><h2>Pendidikan terakhir</h2><div class="form-grid">' +
    select(
      "education_level",
      "Jenjang",
      EDUCATION_LABELS,
      p.education_level || "",
      "Pilih jenjang",
    ) +
    field("major", "Jurusan", "text", p.major, 'maxlength="120"') +
    '<div class="span-2">' +
    field(
      "school",
      "Sekolah atau kampus",
      "text",
      p.school,
      'maxlength="160"',
    ) +
    '</div></div></section><section class="panel"><h2>Keahlian dan tautan</h2>' +
    field(
      "skills",
      "Keahlian",
      "text",
      p.skills.join(", "),
      'maxlength="900" placeholder="Contoh: Excel, SQL, Customer service" aria-describedby="skills-hint"',
    ) +
    '<p class="field-hint" id="skills-hint">Pisahkan dengan koma, paling banyak 20.</p><div class="form-grid">' +
    field(
      "linkedin_url",
      "LinkedIn",
      "url",
      p.linkedin_url,
      'maxlength="255" pattern="https://.*" title="Diawali https://" placeholder="https://www.linkedin.com/in/…"',
    ) +
    field(
      "github_url",
      "GitHub",
      "url",
      p.github_url,
      'maxlength="255" pattern="https://.*" title="Diawali https://" placeholder="https://github.com/…"',
    ) +
    '<div class="span-2">' +
    field(
      "portfolio_url",
      "Portofolio",
      "url",
      p.portfolio_url,
      'maxlength="255" pattern="https://.*" title="Diawali https://" placeholder="https://…"',
    ) +
    '</div></div></section><section class="panel"><h2>Preferensi kerja</h2><p class="notice private">Bagian ini hanya dipakai untuk mencocokkan lowongan. Perekrut tidak melihat preferensi dan gaji harapan Anda.</p><fieldset class="plain"><legend>Tipe pekerjaan</legend>' +
    checks(
      "preferred_job_types",
      ["full-time", "part-time", "contract", "internship", "freelance"],
      p.preferred_job_types,
    ) +
    '</fieldset><fieldset class="plain"><legend>Sistem kerja</legend>' +
    checks(
      "preferred_location_types",
      ["on-site", "hybrid", "remote"],
      p.preferred_location_types,
    ) +
    '</fieldset><div class="form-grid">' +
    field(
      "preferred_city",
      "Kota yang diinginkan",
      "text",
      p.preferred_city,
      'maxlength="100"',
    ) +
    field(
      "expected_salary",
      "Gaji harapan per bulan (Rp)",
      "text",
      money(p.expected_salary),
      'inputmode="numeric" autocomplete="off" data-money placeholder="Contoh: 6.000.000"',
    ) +
    "</div>" +
    formError +
    '<button class="btn">Simpan profil</button></section></form>' +
    '<section class="panel"><div class="section-head"><h2>Riwayat kerja</h2><button class="btn secondary small" data-action="experience-form">' +
    icon("plus") +
    "Tambah</button></div>" +
    (exps.length
      ? '<ul class="experience-list">' +
        exps
          .map(
            (e) =>
              "<li><div><strong>" +
              esc(e.title) +
              "</strong><span>" +
              esc(e.company) +
              "</span><small>" +
              esc(experiencePeriod(e)) +
              "</small>" +
              (e.description ? "<p>" + esc(e.description) + "</p>" : "") +
              '</div><div class="actions"><button class="btn secondary small" data-action="experience-form" data-id="' +
              esc(e.id) +
              '">Ubah</button><button class="btn danger small" data-action="experience-delete" data-id="' +
              esc(e.id) +
              '">Hapus</button></div></li>',
          )
          .join("") +
        "</ul>"
      : '<p class="muted tiny">Belum ada riwayat kerja. Lulusan baru boleh mengosongkan bagian ini dan memilih level Fresh graduate.</p>') +
    "</section>"
  );
}
function experienceForm(id) {
  const e = (state.experiences || []).find((x) => x.id === id) || {
    title: "",
    company: "",
    start_month: "",
    end_month: "",
    is_current: false,
    description: "",
  };
  const now = new Date().toISOString().slice(0, 7);
  showDialog(
    id ? "Ubah riwayat kerja" : "Tambah riwayat kerja",
    '<form data-form="experience"' +
      (id ? ' data-id="' + esc(id) + '"' : "") +
      ">" +
      field("title", "Posisi", "text", e.title, 'required maxlength="120"') +
      field(
        "company",
        "Perusahaan atau tempat kerja",
        "text",
        e.company,
        'required maxlength="160"',
      ) +
      '<div class="form-grid">' +
      field(
        "start_month",
        "Mulai",
        "month",
        e.start_month,
        'required max="' + now + '"',
      ) +
      field(
        "end_month",
        "Selesai",
        "month",
        e.end_month,
        'max="' + now + '"' + (e.is_current ? " disabled" : ""),
      ) +
      '</div><label class="check"><input type="checkbox" name="is_current" ' +
      (e.is_current ? "checked" : "") +
      ">Masih bekerja di sini</label>" +
      area(
        "description",
        "Keterangan singkat (opsional)",
        e.description,
        'maxlength="1000"',
      ) +
      formError +
      '<div class="dialog-actions"><button type="button" class="btn secondary" data-action="close-dialog">Batal</button><button class="btn">Simpan</button></div></form>',
  );
}
// Ringkasan profil pelamar di detail lamaran milik perekrut.
function applicantSummary(p) {
  if (!p) return "";
  const facts = [
    p.city,
    p.experience_level ? label(p.experience_level) : "",
    [educationLabel(p.education_level), p.major, p.school]
      .filter(Boolean)
      .join(" "),
  ].filter(Boolean);
  const links = [
    ["LinkedIn", p.linkedin_url],
    ["GitHub", p.github_url],
    ["Portofolio", p.portfolio_url],
  ].filter(([, u]) => /^https:\/\//.test(u || ""));
  const filled =
    p.headline ||
    p.about ||
    facts.length ||
    p.skills.length ||
    p.experiences.length ||
    links.length;
  if (!filled)
    return '<div class="applicant-summary"><p class="muted tiny">Pelamar belum mengisi profil.</p></div>';
  return (
    '<div class="applicant-summary">' +
    (p.headline ? "<strong>" + esc(p.headline) + "</strong>" : "") +
    (facts.length
      ? '<p class="muted tiny">' + esc(facts.join(", ")) + "</p>"
      : "") +
    (p.about ? '<p class="about">' + esc(p.about) + "</p>" : "") +
    (p.skills.length
      ? '<div class="tags">' +
        p.skills
          .map((k) => '<span class="tag">' + esc(k) + "</span>")
          .join("") +
        "</div>"
      : "") +
    (p.experiences.length
      ? '<h4>Riwayat kerja</h4><ul class="experience-list compact">' +
        p.experiences
          .map(
            (e) =>
              "<li><div><strong>" +
              esc(e.title) +
              "</strong><span>" +
              esc(e.company) +
              "</span><small>" +
              esc(experiencePeriod(e)) +
              "</small></div></li>",
          )
          .join("") +
        "</ul>"
      : "") +
    (links.length
      ? '<p class="profile-links">' +
        links
          .map(
            ([t, u]) =>
              '<a class="text-link" href="' +
              esc(u) +
              '" target="_blank" rel="noopener noreferrer nofollow">' +
              t +
              "</a>",
          )
          .join("") +
        "</p>"
      : "") +
    "</div>"
  );
}
