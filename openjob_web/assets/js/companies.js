"use strict";
// Daftar dan profil publik perusahaan.
async function companies(id, params = new URLSearchParams()) {
  if (id) {
    const q = new URLSearchParams({
      page: params.get("page") || "1",
      limit: "12",
    });
    const [c, d] = await Promise.all([
      api("/companies/" + encodeURIComponent(id)),
      api("/jobs/company/" + encodeURIComponent(id) + "?" + q),
    ]);
    const p = d.pagination;
    const pagination =
      p.pages > 1
        ? '<div class="pagination"><button class="btn secondary small" data-action="company-jobs-page" data-page="' +
          (p.page - 1) +
          '" ' +
          (p.page <= 1 ? "disabled" : "") +
          ">Sebelumnya</button><span>" +
          p.page +
          " / " +
          p.pages +
          '</span><button class="btn secondary small" data-action="company-jobs-page" data-page="' +
          (p.page + 1) +
          '" ' +
          (p.page >= p.pages ? "disabled" : "") +
          ">Berikutnya</button></div>"
        : "";
    return (
      '<div class="container">' +
      heading(c.name, c.location, "KENALI PERUSAHAAN") +
      '<section class="panel"><h2>Tentang perusahaan</h2><p class="detail-description">' +
      esc(c.description || "Belum ada deskripsi perusahaan.") +
      '</p></section><div class="section-head"><h2>Lowongan aktif</h2></div><div class="job-grid">' +
      (d.jobs.length
        ? d.jobs.map(card).join("")
        : empty(
            "Belum ada lowongan aktif",
            "Perusahaan ini belum membuka posisi baru.",
          )) +
      "</div>" +
      pagination +
      '<div class="section"></div></div>'
    );
  }
  const q = new URLSearchParams(params);
  if (!q.has("limit")) q.set("limit", "12");
  const d = await api("/companies?" + q),
    p = d.pagination || {
      page: 1,
      limit: 12,
      total: d.companies.length,
      pages: 1,
    };
  const search =
    '<form class="searchbar listing-search" data-form="company-search"><label class="search-field">' +
    icon("search") +
    '<input name="name" aria-label="Nama perusahaan" placeholder="Nama perusahaan" value="' +
    esc(params.get("name") || "") +
    '"></label><label class="search-field">' +
    icon("pin") +
    '<input name="location" aria-label="Kota atau lokasi" placeholder="Kota atau lokasi" value="' +
    esc(params.get("location") || "") +
    '"></label><button class="btn" type="submit">Cari Perusahaan</button></form>';
  const pagination =
    p.pages > 1
      ? '<div class="pagination"><button class="btn secondary small" data-action="company-page" data-page="' +
        (p.page - 1) +
        '" ' +
        (p.page === 1 ? "disabled" : "") +
        ">Sebelumnya</button><span>" +
        p.page +
        " / " +
        p.pages +
        '</span><button class="btn secondary small" data-action="company-page" data-page="' +
        (p.page + 1) +
        '" ' +
        (p.page >= p.pages ? "disabled" : "") +
        ">Berikutnya</button></div>"
      : "";
  return (
    '<div class="container">' +
    heading(
      "Kenali tempat Anda bertumbuh.",
      "Jelajahi perusahaan dan temukan tim yang sejalan dengan Anda.",
      "PERUSAHAAN",
    ) +
    search +
    '<div class="results-head spaced"><span><strong>' +
    p.total +
    "</strong> perusahaan ditemukan</span>" +
    (params.get("name") || params.get("location")
      ? link("#/companies", "Reset pencarian", "text-link")
      : "") +
    '</div><div class="company-list">' +
    (d.companies.length
      ? d.companies
          .map(
            (c, i) =>
              '<article class="panel">' +
              avatar(c.name, i, c.id, c.logo_updated_at) +
              "<h3>" +
              esc(c.name) +
              "</h3><p>" +
              esc(c.location) +
              '</p><p class="description">' +
              esc(
                c.description || "Temukan informasi lowongan perusahaan ini.",
              ) +
              "</p>" +
              link(
                "#/companies/" + c.id,
                "Lihat perusahaan " + icon("arrow"),
                "text-link",
              ) +
              "</article>",
          )
          .join("")
      : empty(
          "Perusahaan tidak ditemukan",
          "Coba kata kunci lain atau periksa kembali filter pencarian.",
          link("#/companies", "Semua perusahaan", "btn secondary"),
        )) +
    "</div>" +
    pagination +
    "</div>"
  );
}
