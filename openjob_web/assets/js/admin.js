"use strict";
// Halaman admin untuk kategori lowongan.
async function adminCategories() {
  const d = await api("/categories");
  state.categories = d.categories;
  return workspace(
    heading(
      "Kelola Kategori",
      "Atur kategori bidang pekerjaan untuk lowongan.",
      "ADMINISTRATOR",
    ) +
      '<div class="section-head"><h2>Daftar Kategori (' +
      d.categories.length +
      ')</h2><button class="btn" data-action="category-form">' +
      icon("plus") +
      'Tambah Kategori</button></div><div class="table-wrap"><table><thead><tr><th>Nama Kategori</th><th>ID</th><th>Aksi</th></tr></thead><tbody>' +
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
