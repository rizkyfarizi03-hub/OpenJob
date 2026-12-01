"use strict";
// Pemetaan alamat (#/...) ke halaman.
async function route() {
  const mine = ++version;
  if (dialog.open) dialog.close();
  renderHeader();
  main.innerHTML = '<div class="loading">Menyiapkan peluang untuk Anda…</div>';
  const [path, query = ""] = (location.hash.slice(1) || "/").split("?"),
    params = new URLSearchParams(query),
    parts = path.split("/").filter(Boolean);
  if (parts[0] === "reset-password" && params.get("token")) {
    resetToken = params.get("token");
    history.replaceState(null, "", "#/reset-password");
  }
  if (parts[0] === "verify-email" && params.get("token")) {
    verificationToken = params.get("token");
    history.replaceState(null, "", "#/verify-email");
  }
  try {
    if (!state.categories.length)
      state.categories = (await api("/categories")).categories;
    let html;
    if (["account", "employer", "admin"].includes(parts[0]) && !state.user) {
      location.hash =
        "#/login?next=" + encodeURIComponent(path + (query ? "?" + query : ""));
      return;
    }
    if (parts[0] === "admin") {
      if (state.user.role !== "admin")
        html = workspace(
          empty(
            "Akses dibatasi",
            "Halaman ini hanya dapat diakses oleh administrator.",
            link("#/account", "Kembali ke dashboard"),
            "shield",
          ),
          "account",
        );
      else {
        // Jumlah antrean ditampilkan di menu admin pada setiap halaman admin.
        const flagged = (await api("/jobs/flagged")).jobs;
        state.flaggedCount = flagged.length;
        html =
          parts[1] === "reports"
            ? await adminReports()
            : parts[1] === "flagged"
              ? adminFlagged(flagged)
              : await adminCategories();
      }
    } else if (parts[0] === "employer" && state.user.role === "user")
      html = workspace(
        empty(
          "Area khusus perekrut",
          "Akun Anda adalah akun pencari kerja.",
          link("#/account", "Kembali ke dashboard"),
          "shield",
        ),
        "account",
      );
    else if (
      parts[0] === "account" &&
      state.user.role !== "user" &&
      parts[1] !== "profile"
    ) {
      location.hash =
        state.user.role === "admin" ? "#/admin/reports" : "#/employer";
      return;
    } else if (!parts.length) html = await home();
    else if (parts[0] === "jobs")
      html = parts[1] ? await jobDetail(parts[1]) : await listing(params);
    else if (parts[0] === "companies") html = await companies(parts[1], params);
    else if (parts[0] === "login" || parts[0] === "register")
      html = auth(parts[0] === "register", params);
    else if (parts[0] === "forgot-password" || parts[0] === "reset-password")
      html = passwordRecovery(parts[0] === "reset-password");
    else if (parts[0] === "verify-email") html = verificationPage();
    else if (parts[0] === "account")
      html = await account(parts.join("/"), params);
    else if (parts[0] === "employer")
      html = await employer(parts.join("/"), params);
    else
      html = empty(
        "Halaman tidak ditemukan",
        "Kembali ke beranda untuk melanjutkan.",
        link("#/", "Ke beranda"),
        "search",
      );
    if (mine !== version) return;
    main.innerHTML = html;
    document.title =
      (parts[0] === "jobs"
        ? "Lowongan"
        : parts[0] === "employer"
          ? "Dasbor perekrut"
          : parts[0] === "admin"
            ? "Dasbor admin"
            : parts[0] === "account"
              ? "Akun saya"
              : "Lowongan kerja yang diperiksa") + " — OpenJob";
    window.scrollTo(0, 0);
  } catch (e) {
    if (mine === version)
      main.innerHTML =
        '<div class="container section">' +
        // Data yang memang tidak ada tidak perlu dicoba ulang.
        (e.status === 404
          ? empty(
              parts[0] === "jobs"
                ? "Lowongan ini sudah tidak tersedia"
                : "Halaman tidak ditemukan",
              parts[0] === "jobs"
                ? "Mungkin lowongannya sudah dihapus perekrut atau tautannya salah. Cari lowongan lain yang masih aktif."
                : "Tautannya mungkin salah atau isinya sudah dihapus.",
              link("#/jobs", "Cari lowongan") +
                link("#/", "Ke beranda", "btn secondary"),
              "search",
            )
          : empty(
              "Halaman belum dapat dimuat",
              e.message,
              '<button class="btn" data-action="retry">Coba lagi</button>',
              "clock",
            )) +
        "</div>";
  }
}
