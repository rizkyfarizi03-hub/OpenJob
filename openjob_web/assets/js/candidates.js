"use strict";
// Cari kandidat dan shortlist untuk perekrut, serta Undangan untuk pelamar.
// Perusahaan hanya melihat kartu kandidat (nama depan + inisial); identitas
// lengkap baru terlihat setelah kandidat melamar.

const INVITE_STATUS = {
  pending: "Belum dijawab",
  declined: "Ditolak",
  applied: "Sudah melamar",
};

// Lowongan yang boleh dipakai mengundang: aktif, tidak diturunkan, tanpa tanda bahaya.
const invitableJobs = (jobs) =>
  jobs.filter(
    (j) => j.status === "open" && !j.moderated_at && j.risk_level === "rendah",
  );

function candidateResult(c) {
  const invited = (c.invitations || [])
    .map(
      (i) =>
        "<li>Diundang ke " +
        esc(i.job_title) +
        ": " +
        esc(INVITE_STATUS[i.status]) +
        "</li>",
    )
    .join("");
  const canInvite = state.candidateJobs.some(
    (j) => !(c.invitations || []).some((i) => i.job_id === j.id),
  );
  return (
    '<article class="panel candidate-card candidate-result"><div class="candidate-head"><p class="candidate-name">' +
    esc(c.display_name) +
    '</p><div class="actions">' +
    (c.shortlisted
      ? '<button class="btn secondary small" data-action="shortlist-remove" data-id="' +
        esc(c.candidate_id) +
        '">' +
        icon("bookmark") +
        "Tersimpan</button>"
      : '<button class="btn secondary small" data-action="shortlist-add" data-id="' +
        esc(c.candidate_id) +
        '">' +
        icon("bookmark") +
        "Simpan ke shortlist</button>") +
    '<button class="btn small" data-action="invite-candidate" data-id="' +
    esc(c.candidate_id) +
    '" ' +
    (canInvite
      ? ""
      : 'disabled title="Tidak ada lowongan aktif tanpa tanda bahaya yang belum dipakai untuk mengundang kandidat ini"') +
    ">Undang melamar</button></div></div>" +
    (c.match ? matchWhy(c) : "") +
    applicantSummary(c) +
    (invited ? '<ul class="invite-status">' + invited + "</ul>" : "") +
    "</article>"
  );
}

// Halaman yang ditolak karena syarat perusahaan: jelaskan cara membukanya.
function candidatesLocked(section, message) {
  return workspace(
    heading(
      section === "employer/shortlist" ? "Shortlist" : "Cari kandidat",
      "Temukan pelamar Open to Work dan undang mereka melamar.",
    ) +
      empty(
        "Pencarian kandidat belum terbuka",
        message,
        link("#/employer/company", "Buka profil perusahaan", "btn"),
        "shield",
      ),
    section,
    true,
  );
}

async function candidatesPage(params) {
  const section = "employer/candidates";
  const q = new URLSearchParams();
  for (const k of ["skill", "city", "level", "job_id"])
    if (params.get(k)) q.set(k, params.get(k));
  let d,
    lostJob = false;
  try {
    d = await api("/candidates?" + q);
  } catch (e) {
    if (e.status === 403) return candidatesLocked(section, e.message);
    // Lowongan untuk pencocokan sudah tidak ada: tampilkan tanpa pencocokan.
    if (e.status !== 404 || !q.has("job_id")) throw e;
    q.delete("job_id");
    params.delete("job_id");
    lostJob = true;
    d = await api("/candidates?" + q);
  }
  state.candidateJobs = invitableJobs((await api("/jobs/mine")).jobs);
  state.candidates = d.candidates;
  const form =
    '<form class="panel candidate-filters" data-form="candidate-search"><div class="form-grid">' +
    field(
      "skill",
      "Keahlian",
      "text",
      params.get("skill") || "",
      'maxlength="40" placeholder="Contoh: SQL"',
    ) +
    field("city", "Kota", "text", params.get("city") || "", 'maxlength="100"') +
    select(
      "level",
      "Level pengalaman",
      ["entry", "junior", "mid", "senior", "lead"],
      params.get("level") || "",
      "Semua level",
    ) +
    select(
      "job_id",
      "Cocokkan dengan lowongan",
      state.candidateJobs.map((j) => [j.id, j.title]),
      params.get("job_id") || "",
      "Tanpa pencocokan",
    ) +
    '</div><button class="btn">Cari kandidat</button></form>';
  return workspace(
    heading(
      "Cari kandidat",
      "Pelamar yang mengaktifkan Open to Work. Anda melihat nama depan dan profil publiknya; nama lengkap, email, dan CV baru terlihat setelah ia melamar.",
    ) +
      form +
      (lostJob
        ? '<p class="notice">Lowongan untuk pencocokan tidak ditemukan, jadi kandidat ditampilkan tanpa pencocokan.</p>'
        : "") +
      (d.candidates.length
        ? '<p class="muted tiny result-count">' +
          d.candidates.length +
          " kandidat terbuka" +
          (q.get("job_id") ? ", diurutkan dari yang paling cocok" : "") +
          '</p><div class="candidate-list">' +
          d.candidates.map(candidateResult).join("") +
          "</div>"
        : empty(
            "Belum ada kandidat yang cocok",
            "Coba kurangi filter. Hanya pelamar yang sedang Open to Work yang tampil di sini.",
            "",
            "users",
          )),
    section,
    true,
  );
}

function inviteForm(candidateId) {
  const c = (state.candidates || []).find(
    (x) => x.candidate_id === candidateId,
  );
  if (!c) return;
  const jobs = state.candidateJobs.filter(
    (j) => !(c.invitations || []).some((i) => i.job_id === j.id),
  );
  showDialog(
    "Undang " + c.display_name + " melamar",
    '<form data-form="invite" data-id="' +
      esc(candidateId) +
      '">' +
      select(
        "invite_job",
        "Lowongan",
        jobs.map((j) => [j.id, j.title]),
        jobs.length === 1 ? jobs[0].id : "",
        "Pilih lowongan",
      ) +
      area(
        "message",
        "Pesan (opsional)",
        "",
        'maxlength="500" rows="4" placeholder="Ceritakan singkat kenapa profilnya cocok."',
      ) +
      '<p class="muted tiny">Tanpa tautan atau nomor kontak. Pelamar melihat lowongan dan melamar lewat OpenJob.</p>' +
      formError +
      '<button class="btn">Kirim undangan</button></form>',
  );
  $("#invite_job").required = true;
}

async function shortlistPage() {
  const section = "employer/shortlist";
  let d;
  try {
    d = await api("/candidates/shortlist");
  } catch (e) {
    if (e.status === 403) return candidatesLocked(section, e.message);
    throw e;
  }
  const remove = (id) =>
    '<button class="btn secondary small" data-action="shortlist-remove" data-id="' +
    esc(id) +
    '">Hapus dari shortlist</button>';
  const note = (c) =>
    '<form class="shortlist-note" data-form="shortlist-note" data-id="' +
    esc(c.candidate_id) +
    '">' +
    area(
      "note",
      "Catatan pribadi (hanya untuk perusahaan Anda)",
      c.note,
      'maxlength="500" rows="2"',
    ) +
    formError +
    '<button class="btn secondary small">Simpan catatan</button></form>';
  const item = (c) =>
    c.available
      ? '<article class="panel candidate-card"><div class="candidate-head"><p class="candidate-name">' +
        esc(c.display_name) +
        '</p><div class="actions">' +
        remove(c.candidate_id) +
        "</div></div>" +
        applicantSummary(c) +
        note(c) +
        "</article>"
      : '<article class="panel candidate-card unavailable"><div class="candidate-head"><p class="candidate-name">Kandidat ini sedang tidak terbuka</p><div class="actions">' +
        remove(c.candidate_id) +
        '</div></div><p class="muted tiny">Profilnya disembunyikan sejak ia mematikan Open to Work.' +
        (c.note ? " Catatan Anda: " + esc(c.note) : "") +
        "</p></article>";
  return workspace(
    heading(
      "Shortlist",
      "Kandidat yang Anda simpan, dengan catatan yang hanya terlihat oleh perusahaan Anda.",
    ) +
      (d.candidates.length
        ? '<div class="candidate-list">' +
          d.candidates.map(item).join("") +
          "</div>"
        : empty(
            "Shortlist masih kosong",
            "Simpan kandidat dari halaman Cari kandidat untuk membandingkannya nanti.",
            link("#/employer/candidates", "Cari kandidat", "btn"),
            "bookmark",
          )),
    section,
    true,
  );
}

// Undangan untuk pelamar.
function invitationItem(i) {
  const closed = i.job_status !== "open" || i.job_moderated_at;
  const risk = i.job_risk_level !== "rendah" && RISK_LABELS[i.job_risk_level];
  const verified = i.company_email_verified_at
    ? '<span class="verified">' + icon("check") + "Terverifikasi</span>"
    : "";
  let answer;
  if (i.status === "applied")
    answer =
      '<p class="invite-answer">Anda sudah melamar lowongan ini. ' +
      link("#/account", "Lihat lamaran saya", "text-link") +
      "</p>";
  else if (i.status === "declined")
    answer = '<p class="invite-answer muted">Anda menolak undangan ini.</p>';
  else if (closed)
    answer = '<p class="invite-answer muted">Lowongan ini sudah ditutup.</p>';
  else
    answer =
      '<div class="actions">' +
      link("#/jobs/" + encodeURIComponent(i.job_id), "Lihat lowongan", "btn") +
      '<button class="btn secondary" data-action="decline-invitation" data-id="' +
      esc(i.id) +
      '">Tolak</button></div>';
  return (
    '<article class="panel invitation' +
    (i.seen ? "" : " unseen") +
    '"><p class="company-line">' +
    link("#/companies/" + i.company_id, esc(i.company_name), "") +
    verified +
    "</p><h3>" +
    link("#/jobs/" + encodeURIComponent(i.job_id), esc(i.job_title), "") +
    "</h3>" +
    jobMeta(i, true) +
    '<p class="muted tiny">Diundang ' +
    esc(date(i.created_at)) +
    "</p>" +
    (i.message
      ? '<blockquote class="invite-message">' + esc(i.message) + "</blockquote>"
      : "") +
    (risk && !closed && i.status === "pending"
      ? '<p class="notice warn">Lowongan ini sekarang berlabel ' +
        esc(risk[0]) +
        ". Baca catatannya di halaman lowongan sebelum melamar.</p>"
      : "") +
    answer +
    "</article>"
  );
}

async function invitationsPage() {
  const d = await api("/invitations");
  // Daftar sudah ditandai dibaca oleh server.
  state.inviteCount = 0;
  return workspace(
    heading(
      "Undangan melamar",
      "Perusahaan terverifikasi yang menemukan profil Open to Work Anda dan mengajak Anda melamar.",
    ) +
      '<p class="notice">OpenJob tidak pernah meminta biaya. Lamar hanya lewat tombol Lamar di halaman lowongan, bukan lewat kontak di luar OpenJob.</p>' +
      (d.invitations.length
        ? '<div class="invitation-list">' +
          d.invitations.map(invitationItem).join("") +
          "</div>"
        : empty(
            "Belum ada undangan",
            "Aktifkan Open to Work di Profil saya supaya perusahaan terverifikasi bisa menemukan dan mengundang Anda.",
            link("#/account/profile", "Buka profil saya", "btn"),
            "chat",
          )),
    "account/invitations",
  );
}
