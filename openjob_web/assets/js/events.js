"use strict";
// Penanganan submit, klik, perubahan, dan ketikan di seluruh halaman.
document.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const type = form.dataset.form,
    data = Object.fromEntries(new FormData(form)),
    button = $('button[type="submit"],button:not([type])', form),
    error = $(".form-error", form);
  if (error) error.textContent = "";
  if (type === "search" || type === "filters" || type === "company-search") {
    if (type === "company-search") {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(data))
        if (v.trim()) p.set(k, v.trim());
      const hash = "#/companies?" + p;
      if (location.hash === hash) await route();
      else location.hash = hash;
      return;
    }
    const p =
      type === "search" && location.hash.split("?")[0] === "#/jobs"
        ? new URLSearchParams(location.hash.split("?")[1])
        : new URLSearchParams();
    p.delete("page");
    for (const [k, raw] of Object.entries(data)) {
      const v = k === "min_salary" ? raw.replace(/\D/g, "") : raw.trim();
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const hash = "#/jobs?" + p;
    if (location.hash === hash) await route();
    else location.hash = hash;
    return;
  }
  if (button) button.disabled = true;
  try {
    if (type === "send-verification") {
      const result = await send("/email-verifications", "POST", {});
      $(".verification-result", form).textContent = result.message;
    } else if (type === "verify-email") {
      const result = await send("/email-verifications/confirm", "POST", {
        token: verificationToken,
      });
      verificationToken = "";
      if (state.user) state.user = await api("/profile");
      main.innerHTML =
        '<div class="container section">' +
        empty(
          "Email berhasil diverifikasi",
          result.message,
          link(
            state.user
              ? state.user.role === "user"
                ? "#/account"
                : "#/employer"
              : "#/login",
            state.user ? "Kembali ke dashboard" : "Masuk ke akun",
          ),
          "check",
        ) +
        "</div>";
    } else if (type === "forgot-password") {
      const result = await send("/password-resets", "POST", {
        email: data.email,
      });
      form.innerHTML =
        '<div class="notice" role="status">' + esc(result.message) + "</div>";
    } else if (type === "reset-password") {
      if (data.password !== data.confirmation)
        throw Error("Ulangan password harus sama dengan password baru");
      await send("/password-resets/confirm", "POST", {
        token: resetToken,
        password: data.password,
      });
      resetToken = "";
      clearSession();
      location.hash = "#/login";
      toast("Password berhasil diganti. Silakan masuk kembali.");
    } else if (type === "register" || type === "login") {
      if (type === "register")
        await send("/users", "POST", {
          name: data.name,
          email: data.email,
          password: data.password,
          role: data.role,
        });
      saveSession(
        await send("/authentications", "POST", {
          email: data.email,
          password: data.password,
        }),
      );
      state.user = await api("/profile");
      await loadBookmarks();
      location.hash =
        data.next &&
        /^\/(jobs|account|employer|verify-email)(\/|$)/.test(data.next)
          ? "#" + data.next
          : state.user.role === "user"
            ? "#/account"
            : state.user.role === "admin"
              ? "#/admin/reports"
              : "#/employer";
      toast(
        type === "register"
          ? "Akun berhasil dibuat. Selamat datang!"
          : "Selamat datang kembali!",
      );
    } else if (type === "profile") {
      const body = { name: data.name, email: data.email };
      if (data.password) body.password = data.password;
      if (data.current_password) body.current_password = data.current_password;
      const result = await send("/users/" + state.user.id, "PUT", body);
      if (result?.reauthenticate) {
        clearSession();
        location.hash = "#/login";
        toast("Akun diperbarui. Silakan masuk kembali.");
      } else {
        state.user = await api("/profile");
        toast("Profil berhasil diperbarui");
        await route();
      }
    } else if (type === "applicant-profile") {
      const f = new FormData(form);
      const wasOpen = state.openToWork;
      const saved = await send("/profile/applicant", "PUT", {
        ...data,
        experience_level: data.experience_level || null,
        education_level: data.education_level || null,
        skills: data.skills
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean),
        preferred_job_types: f.getAll("preferred_job_types"),
        preferred_location_types: f.getAll("preferred_location_types"),
        expected_salary: data.expected_salary.replace(/\D/g, "")
          ? Number(data.expected_salary.replace(/\D/g, ""))
          : null,
      });
      toast(
        wasOpen && !saved.profile.open_to_work
          ? "Profil disimpan. Open to Work dimatikan karena syarat minimumnya belum lengkap."
          : "Profil disimpan",
      );
      await route();
    } else if (type === "candidate-search") {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(data))
        if (v.trim()) p.set(k, v.trim());
      const hash = "#/employer/candidates" + (p.size ? "?" + p : "");
      if (location.hash === hash) await route();
      else location.hash = hash;
    } else if (type === "invite") {
      await send(
        "/candidates/" + encodeURIComponent(form.dataset.id) + "/invitations",
        "POST",
        { job_id: data.invite_job, message: data.message },
      );
      dialog.close();
      toast("Undangan terkirim");
      await route();
    } else if (type === "shortlist-note") {
      await send(
        "/candidates/" + encodeURIComponent(form.dataset.id) + "/shortlist",
        "PUT",
        { note: data.note },
      );
      toast("Catatan disimpan");
    } else if (type === "experience") {
      const id = form.dataset.id;
      await send(
        "/profile/experiences" + (id ? "/" + encodeURIComponent(id) : ""),
        id ? "PUT" : "POST",
        {
          title: data.title,
          company: data.company,
          start_month: data.start_month,
          end_month: data.end_month || "",
          is_current: data.is_current === "on",
          description: data.description,
        },
      );
      dialog.close();
      toast(id ? "Riwayat kerja diperbarui" : "Riwayat kerja ditambahkan");
      await route();
    } else if (type === "upload") {
      const file = $("input[type=file]", form).files[0];
      if (!file || file.size > 5 * 1024 * 1024)
        throw Error("Pilih PDF dengan ukuran maksimal 5 MB");
      await api("/documents", { method: "POST", body: new FormData(form) });
      toast("CV berhasil diunggah");
      await route();
    } else if (type === "company-logo") {
      const file = $("input[type=file]", form).files[0];
      if (!file) throw Error("Pilih berkas gambar");
      if (file.size > 512 * 1024) throw Error("Ukuran logo maksimal 512 KB");
      await api("/companies/" + form.dataset.id + "/logo", {
        method: "PUT",
        body: new FormData(form),
      });
      toast("Logo disimpan");
      await route();
    } else if (type === "company") {
      await send(
        "/companies" + (form.dataset.id ? "/" + form.dataset.id : ""),
        form.dataset.id ? "PUT" : "POST",
        data,
      );
      const thenJob = form.dataset.then === "job";
      dialog.close();
      toast("Profil perusahaan disimpan");
      await route();
      if (thenJob) await openJobForm();
    } else if (type === "job") {
      data.openings = data.openings ? Number(data.openings) : null;
      if (
        data.openings != null &&
        (!Number.isInteger(data.openings) ||
          data.openings < 1 ||
          data.openings > 9999)
      )
        throw Error("Jumlah orang dibutuhkan harus antara 1 dan 9.999");
      for (const k of ["salary_min", "salary_max"]) {
        const digits = data[k].replace(/\D/g, "");
        data[k] = digits === "" ? null : Number(digits);
        if (data[k] > 2147483647) throw Error("Nilai gaji terlalu besar");
      }
      data.is_salary_visible = $("[name=is_salary_visible]", form).checked;
      if (
        data.salary_min != null &&
        data.salary_max != null &&
        data.salary_min > data.salary_max
      )
        throw Error(
          "Gaji maksimum harus lebih besar dari atau sama dengan minimum",
        );
      for (const k of [
        "category_id",
        "job_type",
        "experience_level",
        "location_type",
      ])
        if (!data[k]) throw Error("Lengkapi semua pilihan lowongan");
      await send(
        "/jobs" + (form.dataset.id ? "/" + form.dataset.id : ""),
        form.dataset.id ? "PUT" : "POST",
        data,
      );
      toast("Lowongan berhasil disimpan");
      if (location.hash === "#/employer/jobs") await route();
      else location.hash = "#/employer/jobs";
    } else if (type === "apply") {
      // Centang konfirmasi hanya untuk pelamar; server tidak menerimanya.
      delete data.checked_official;
      await send("/applications", "POST", { job_id: form.dataset.id, ...data });
      dialog.close();
      toast("Lamaran terkirim. Statusnya bisa dipantau di Lamaran saya.");
      await route();
    } else if (type === "application-status") {
      const result = await send(
        "/applications/" + form.dataset.id,
        "PUT",
        data,
      );
      dialog.close();
      toast(
        result.changed === false
          ? "Status lamaran tidak berubah"
          : "Status lamaran diperbarui",
      );
      await route();
    } else if (type === "report-job") {
      if (!data.reason) throw Error("Pilih alasan laporan");
      const result = await send(
        "/jobs/" + form.dataset.id + "/reports",
        "POST",
        {
          reason: data.reason,
          note: data.note || "",
        },
      );
      dialog.close();
      toast(result.message || "Laporan terkirim");
    } else if (type === "moderate") {
      await send("/jobs/" + form.dataset.id + "/moderation", "PUT", {
        action: "close",
        note: data.moderation_note || "",
      });
      dialog.close();
      toast("Lowongan diturunkan");
      await route();
    } else if (type === "category") {
      await send(
        "/categories" + (form.dataset.id ? "/" + form.dataset.id : ""),
        form.dataset.id ? "PUT" : "POST",
        { name: data.name },
      );
      state.categories = (await api("/categories")).categories;
      dialog.close();
      toast(
        form.dataset.id
          ? "Kategori berhasil diperbarui"
          : "Kategori berhasil dibuat",
      );
      await route();
    }
  } catch (e) {
    if (error) error.textContent = e.message;
    else toast(e.message);
  } finally {
    if (button) button.disabled = false;
  }
});
async function confirmAction(t, m, action) {
  showDialog(
    t,
    '<p class="muted">' +
      esc(m) +
      '</p><div class="dialog-actions"><button class="btn secondary" data-action="close-dialog">Batal</button><button class="btn" id="confirm-action">Ya, lanjutkan</button></div>',
  );
  $("#confirm-action").onclick = async () => {
    const b = $("#confirm-action");
    b.disabled = true;
    try {
      await action();
      dialog.close();
      await route();
    } catch (e) {
      toast(e.message);
      b.disabled = false;
    }
  };
}
document.addEventListener("click", async (event) => {
  if (event.target.closest(".skip-link")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action,
    id = button.dataset.id;
  try {
    if (action === "toggle-password") {
      const input = $("input", button.parentElement),
        show = input.type === "password";
      input.type = show ? "text" : "password";
      button.innerHTML = icon(show ? "eyeOff" : "eye");
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute(
        "aria-label",
        show ? "Sembunyikan password" : "Tampilkan password",
      );
      input.focus();
    } else if (action === "close-dialog") dialog.close();
    else if (action === "retry") await route();
    else if (action === "filters")
      $(".filter-panel").classList.toggle("visible");
    else if (action === "page") {
      const p = new URLSearchParams(location.hash.split("?")[1]);
      p.set("page", button.dataset.page);
      location.hash = "#/jobs?" + p;
    } else if (action === "applicant-page") {
      const p = new URLSearchParams(location.hash.split("?")[1]);
      p.set("page", button.dataset.page);
      location.hash = "#/employer/applicants?" + p;
    } else if (action === "company-jobs-page") {
      const p = new URLSearchParams(location.hash.split("?")[1]);
      p.set("page", button.dataset.page);
      location.hash = location.hash.split("?")[0] + "?" + p;
    } else if (action === "company-page") {
      const p = new URLSearchParams(location.hash.split("?")[1]);
      p.set("page", button.dataset.page);
      location.hash = "#/companies?" + p;
    } else if (action === "logout") {
      await send("/authentications", "DELETE", { refreshToken: state.refresh });
      clearSession();
      location.hash = "#/";
      await route();
      toast("Anda sudah keluar");
    } else if (action === "bookmark") {
      if (!state.user) {
        location.hash = "#/login?next=" + encodeURIComponent("/jobs/" + id);
        return;
      }
      if (state.user.role !== "user") {
        toast("Hanya pencari kerja yang dapat menyimpan lowongan");
        return;
      }
      button.disabled = true;
      const saved = state.bookmarks.has(id);
      await api("/jobs/" + id + "/bookmark", {
        method: saved ? "DELETE" : "POST",
      });
      saved ? state.bookmarks.delete(id) : state.bookmarks.add(id);
      toast(saved ? "Lowongan dihapus dari simpanan" : "Lowongan disimpan");
      if (location.hash.startsWith("#/account/saved")) await route();
      else
        document.querySelectorAll('[data-action="bookmark"]').forEach((el) => {
          if (el.dataset.id === id) {
            const now = state.bookmarks.has(id);
            el.classList.toggle("saved", now);
            el.setAttribute("aria-pressed", String(now));
            el.setAttribute(
              "aria-label",
              now ? "Hapus dari simpanan" : "Simpan lowongan",
            );
            if (!el.classList.contains("icon-btn"))
              el.innerHTML =
                icon("bookmark") + (now ? "Tersimpan" : "Simpan lowongan");
          }
        });
    } else if (action === "apply") await apply(id);
    else if (action === "company-form") companyForm(id);
    else if (action === "category-form") categoryForm(id, button.dataset.name);
    else if (action === "delete-category")
      await confirmAction(
        "Hapus kategori?",
        "Kategori yang masih digunakan oleh lowongan tidak dapat dihapus.",
        async () => {
          await api("/categories/" + id, { method: "DELETE" });
          state.categories = (await api("/categories")).categories;
          toast("Kategori dihapus");
        },
      );
    else if (action === "job-form") await openJobForm(id);
    else if (action === "experience-form") experienceForm(id);
    else if (action === "otw-preview") await openToWorkPreview();
    else if (action === "invite-candidate") inviteForm(id);
    else if (action === "shortlist-add" || action === "shortlist-remove") {
      const adding = action === "shortlist-add";
      button.disabled = true;
      try {
        await send(
          "/candidates/" + encodeURIComponent(id) + "/shortlist",
          adding ? "PUT" : "DELETE",
          adding ? { note: "" } : undefined,
        );
        toast(adding ? "Disimpan ke shortlist" : "Dihapus dari shortlist");
        await route();
      } finally {
        button.disabled = false;
      }
    } else if (action === "decline-invitation") {
      button.disabled = true;
      try {
        await send("/invitations/" + encodeURIComponent(id), "PUT", {
          status: "declined",
        });
        toast("Undangan ditolak");
        await route();
      } finally {
        button.disabled = false;
      }
    } else if (action === "open-to-work") {
      const enabled = button.dataset.enabled === "true";
      button.disabled = true;
      try {
        await send("/profile/open-to-work", "PUT", { enabled });
        toast(
          enabled
            ? "Open to Work aktif selama 90 hari"
            : "Open to Work dimatikan",
        );
        await route();
      } finally {
        button.disabled = false;
      }
    } else if (action === "experience-delete")
      await confirmAction(
        "Hapus riwayat kerja?",
        "Riwayat ini juga hilang dari profil yang dilihat perekrut.",
        async () => {
          await api("/profile/experiences/" + encodeURIComponent(id), {
            method: "DELETE",
          });
          toast("Riwayat kerja dihapus");
        },
      );
    else if (action === "report-job") {
      if (!state.user) {
        location.hash = "#/login?next=" + encodeURIComponent("/jobs/" + id);
        return;
      }
      reportForm(id);
    } else if (action === "moderate-job") moderateForm(id);
    else if (action === "risk-review")
      await confirmAction(
        "Tandai sudah ditinjau?",
        "Lowongan keluar dari antrean ini. Labelnya tetap tampil untuk pelamar, dan lowongan kembali ke antrean bila diperiksa ulang.",
        async () => {
          await send("/jobs/" + id + "/risk-review", "PUT");
          toast("Ditandai sudah ditinjau");
        },
      );
    else if (action === "dismiss-reports")
      await confirmAction(
        "Tolak semua laporan lowongan ini?",
        "Laporannya tidak lagi dihitung, lalu lowongan dan perusahaannya dinilai ulang. Pelapor yang sama tidak bisa melaporkannya lagi.",
        async () => {
          await send("/jobs/" + id + "/reports/dismiss", "POST");
          toast("Laporan ditolak");
        },
      );
    else if (action === "restore-job")
      await confirmAction(
        "Pulihkan lowongan?",
        "Lowongan tetap tertutup, tetapi perekrut bisa membukanya kembali.",
        async () => {
          await send("/jobs/" + id + "/moderation", "PUT", {
            action: "restore",
          });
          toast("Lowongan dipulihkan");
        },
      );
    else if (action === "verify-company-email") {
      button.disabled = true;
      try {
        const result = await send(
          "/companies/" + id + "/email-verification",
          "POST",
          {},
        );
        toast(result.message || "Tautan verifikasi dikirim.");
      } finally {
        button.disabled = false;
      }
    } else if (action === "delete-job") {
      const j = state.jobs.find((x) => x.id === id);
      await confirmAction(
        "Hapus lowongan?",
        'Lowongan "' +
          (j?.title || "") +
          '" akan dihapus permanen. Lowongan yang sudah punya pelamar, berlabel Bahaya, atau pernah dilaporkan tidak bisa dihapus dan hanya bisa ditutup.',
        async () => {
          await api("/jobs/" + id, { method: "DELETE" });
          toast("Lowongan dihapus");
        },
      );
    } else if (action === "toggle-job") {
      const j = state.jobs.find((x) => x.id === id);
      await confirmAction(
        j.status === "open" ? "Tutup lowongan?" : "Buka kembali lowongan?",
        j.status === "open"
          ? "Pelamar baru tidak dapat melamar. Riwayat lamaran tetap tersimpan."
          : "Lowongan akan tampil kembali di pencarian.",
        async () => {
          await send("/jobs/" + id, "PUT", {
            status: j.status === "open" ? "close" : "open",
          });
          toast("Status lowongan diperbarui");
        },
      );
    } else if (action === "download") {
      button.disabled = true;
      const { blob, filename } = await api("/documents/" + id, { blob: true }),
        url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download = button.dataset.name || filename || "CV-OpenJob.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } else if (action === "delete-document")
      await confirmAction(
        "Hapus dokumen?",
        "Dokumen ini akan dihapus dari akun Anda.",
        async () => {
          await api("/documents/" + id, { method: "DELETE" });
          toast("Dokumen dihapus");
        },
      );
    else if (action === "delete-logo")
      await confirmAction(
        "Hapus logo?",
        "Perusahaan akan kembali memakai inisial nama.",
        async () => {
          await api("/companies/" + id + "/logo", { method: "DELETE" });
          toast("Logo dihapus");
        },
      );
    else if (action === "application-detail") await applicationDetail(id);
    else if (action === "withdraw")
      await confirmAction(
        "Tarik lamaran?",
        "Anda tidak dapat melamar ulang ke lowongan yang sama. Riwayat tetap disimpan.",
        async () => {
          await api("/applications/" + id, { method: "DELETE" });
          toast("Lamaran ditarik");
        },
      );
  } catch (e) {
    toast(e.message);
  } finally {
    button.disabled = false;
  }
});
// Pesan validasi formulir dalam bahasa Indonesia, menggantikan pesan bawaan browser.
function validityMessage(el) {
  const v = el.validity;
  if (v.valueMissing)
    return el.type === "checkbox"
      ? "Centang kotak ini untuk melanjutkan."
      : el.type === "radio"
        ? "Pilih salah satu dulu."
        : "Bagian ini wajib diisi.";
  if (v.typeMismatch)
    return el.type === "email"
      ? "Masukkan alamat email yang benar, misalnya nama@email.com."
      : "Masukkan tautan lengkap yang diawali https://.";
  if (v.tooShort)
    return (
      "Minimal " +
      el.minLength +
      " karakter. Sekarang " +
      el.value.length +
      " karakter."
    );
  if (v.tooLong) return "Maksimal " + el.maxLength + " karakter.";
  if (v.patternMismatch) return el.title || "Formatnya belum sesuai.";
  if (v.rangeOverflow) return "Tidak boleh melewati bulan ini.";
  if (v.rangeUnderflow) return "Nilainya terlalu kecil.";
  return "";
}
document.addEventListener(
  "invalid",
  (e) => {
    const el = e.target;
    el.setCustomValidity("");
    if (!el.validity.valid) el.setCustomValidity(validityMessage(el));
  },
  true,
);
// Pesan kustom dihapus begitu isian diubah supaya pengecekan berikutnya dihitung ulang.
// Pesan error lama dihapus begitu pengguna mulai memperbaiki isian.
document.addEventListener(
  "input",
  (e) => {
    if (e.target.setCustomValidity) e.target.setCustomValidity("");
    const error = e.target.form && $(".form-error", e.target.form);
    if (error) error.textContent = "";
  },
  true,
);
document.addEventListener("change", (e) => {
  // Logo langsung diunggah begitu berkas dipilih.
  if (e.target.matches?.("[data-form=company-logo] input[type=file]"))
    e.target.form.requestSubmit();
  // Pilihan filter lowongan langsung diterapkan; isian teks menunggu Enter atau tombol.
  if (
    e.target.closest?.("[data-form=filters]") &&
    (e.target.type === "radio" || e.target.tagName === "SELECT")
  )
    e.target.form.requestSubmit();
  // Masih bekerja: bulan selesai dikosongkan dan dinonaktifkan.
  if (e.target.matches?.("[data-form=experience] [name=is_current]")) {
    const end = e.target.form.elements.end_month;
    end.disabled = e.target.checked;
    if (e.target.checked) end.value = "";
  }
  if (e.target.id === "job-sort") {
    const p = new URLSearchParams(location.hash.split("?")[1]);
    p.delete("page");
    if (e.target.value === "salary") p.set("sort", "salary");
    else p.delete("sort");
    location.hash = "#/jobs" + (p.size ? "?" + p : "");
  }
  if (
    e.target.id === "applicant-filter" ||
    e.target.id === "applicant-status-filter"
  ) {
    const p = new URLSearchParams();
    const jv = $("#applicant-filter")?.value,
      sv = $("#applicant-status-filter")?.value;
    if (jv) p.set("job_id", jv);
    if (sv) p.set("status", sv);
    location.hash = "#/employer/applicants" + (p.size ? "?" + p : "");
  }
});
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      dialog.close();
  }
});
// Pratinjau lowongan mengikuti setiap perubahan isian.
for (const type of ["input", "change"])
  document.addEventListener(type, (e) => {
    const form = e.target.closest?.("[data-form=job]"),
      preview = $("#job-preview");
    if (form && preview) preview.innerHTML = jobPreview(readJobForm(form));
    if (form) scheduleRiskCheck(form);
  });
// Pemeriksaan sebelum terbit berjalan setelah perekrut berhenti mengetik sebentar.
let riskCheckTimer;
function scheduleRiskCheck(form) {
  clearTimeout(riskCheckTimer);
  riskCheckTimer = setTimeout(() => checkJobRisk(form), 600);
}
// Kolom gaji: pemisah ribuan saat mengetik, plus peringatan untuk angka yang janggal.
document.addEventListener("input", (e) => {
  const el = e.target;
  if (!el.matches?.("[data-money]")) return;
  const before = el.value.slice(0, el.selectionStart).replace(/\D/g, "").length;
  const digits = el.value.replace(/\D/g, "").slice(0, 10);
  el.value = digits ? currency(digits) : "";
  let caret = 0;
  for (let seen = 0; caret < el.value.length && seen < before; caret++)
    if (/\d/.test(el.value[caret])) seen++;
  el.setSelectionRange(caret, caret);
  const form = el.closest("form"),
    hint = $(".salary-hint", form);
  if (!hint) return;
  const read = (n) => {
      const d = $("[name=" + n + "]", form).value.replace(/\D/g, "");
      return d === "" ? null : Number(d);
    },
    min = read("salary_min"),
    max = read("salary_max");
  const low = [min, max].find((v) => v != null && v > 0 && v < 100000);
  hint.classList.toggle(
    "warn",
    low != null || (min != null && max != null && min > max),
  );
  hint.textContent =
    min != null && max != null && min > max
      ? "Gaji minimum lebih besar dari gaji maksimum."
      : low != null
        ? "Rp" +
          currency(low) +
          " per bulan terlihat terlalu kecil. Periksa jumlah nolnya."
        : min != null || max != null
          ? "Rentang gaji: " +
            [min, max]
              .filter((v) => v != null)
              .map((v) => "Rp" + currency(v))
              .join(" – ") +
            " per bulan."
          : "";
});
for (const type of ["keydown", "keyup"])
  document.addEventListener(type, (e) => {
    const wrap = e.target.closest?.(".password-wrap");
    if (!wrap || !e.getModifierState) return;
    const warning = $(".caps-warning", wrap.parentElement);
    if (warning) warning.hidden = !e.getModifierState("CapsLock");
  });
