// Uji alur frontend terhadap server demo dalam memori, memakai jsdom.
// Jalankan dari folder utama: npm run test:ui (butuh npm ci di openjob_api).
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
process.env.OPENJOB_DEMO = "1";
process.env.GEMINI_API_KEY = "";
const { createSandbox, seed } = require("../../openjob_api/dev/sandbox.cjs");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const sb = await createSandbox();
  await seed(sb.pool);
  const app = require("../../openjob_api/src/server");
  const server = await new Promise((r) => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const page = fs.readFileSync(
    path.resolve(__dirname, "../index.html"),
    "utf8",
  );
  // Skrip dijalankan manual, sesuai urutan di index.html.
  const scripts = [
    ...page.matchAll(/<script defer src="\/assets\/(js\/[\w.-]+)"><\/script>/g),
  ].map((m) => m[1]);
  const html = page.replace(/<script[^>]*><\/script>\s*/g, "");
  const dom = new JSDOM(html, {
    url: base + "/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window,
    d = w.document;
  w.fetch = (u, o) => fetch(new URL(u, base), o);
  w.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  w.scrollTo = () => {};
  const errors = [];
  w.addEventListener("error", (e) => errors.push(e.message));
  assert.ok(
    scripts.length >= 2,
    "index.html harus memuat skrip dari assets/js",
  );
  // Sama seperti <script> biasa di peramban: semua file berbagi satu lingkup global.
  const context = dom.getInternalVMContext();
  for (const file of scripts) {
    const filename = path.resolve(__dirname, "../assets", file);
    new vm.Script(fs.readFileSync(filename, "utf8"), { filename }).runInContext(
      context,
    );
  }
  const $ = (s) => d.querySelector(s),
    $$ = (s) => [...d.querySelectorAll(s)];
  const until = async (fn, what) => {
    for (let i = 0; i < 100; i++) {
      try {
        const v = fn();
        if (v) return v;
      } catch {}
      await sleep(50);
    }
    throw Error("timeout: " + what);
  };
  const go = async (hash) => {
    // Tandai isi lama agar kita menunggu sampai halaman baru benar-benar dirender.
    for (const el of $("#main").children) el.dataset.stale = "1";
    w.location.hash = hash;
    await until(
      () => !$("#main [data-stale]") && !$(".loading"),
      "route " + hash,
    );
  };
  const fill = (sel, v) => {
    const el = $(sel);
    el.value = v;
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
    return el;
  };
  const text = (s) => ($(s)?.textContent || "").replace(/\s+/g, " ").trim();
  const register = async (role, name) => {
    await go("#/register?role=" + role);
    fill("#name", name);
    fill("#email", name.toLowerCase().replace(/\W/g, "") + "@example.com");
    fill("#password", "TestOpenJob123!");
    $("[data-form=register]").requestSubmit();
    await until(
      () =>
        w.location.hash.startsWith(
          role === "employer" ? "#/employer" : "#/account",
        ) && !$(".loading"),
      "register " + role,
    );
    await sleep(200);
  };
  const logout = async () => {
    $("[data-action=logout]").click();
    await until(() => !$("[data-action=logout]"), "logout");
  };
  let n = 0;
  const ok = (m) => console.log("ok", ++n, m);

  await until(() => $(".hero") || $("#main h1"), "home");
  // 0. job age on cards and detail
  // Angka yang diharapkan diambil dari database, jadi tes tidak bergantung pada isi data contoh.
  const scalar = async (sql) =>
    Object.values((await sb.pool.query(sql)).rows[0])[0];
  await sb.pool.query(
    "UPDATE jobs SET created_at=NOW()-INTERVAL '10 days' WHERE id='demo-job-1'",
  );
  await sb.pool.query(
    "UPDATE jobs SET created_at=NOW()-INTERVAL '70 minutes' WHERE id='demo-job-2'",
  );
  const cardFor = (id) =>
    $$(".job-card").find((c) => c.querySelector('a[href="#/jobs/' + id + '"]'));
  await go("#/jobs");
  assert.ok(cardFor("demo-job-2").textContent.includes("1 jam lalu"));
  assert.ok(cardFor("demo-job-2").querySelector(".tag.new"));
  await go("#/jobs?title=Product%20Designer");
  assert.ok(cardFor("demo-job-1").textContent.includes("1 minggu lalu"));
  assert.equal(cardFor("demo-job-1").querySelector(".tag.new"), null);
  // Logo perusahaan menggantikan inisial pada kartu.
  await sb.pool.query(
    "UPDATE companies SET logo_updated_at=NOW() WHERE id='nusa-digital'",
  );
  await go("#/jobs?title=Frontend");
  assert.match(
    cardFor("demo-job-2")
      .querySelector("img.company-avatar.logo")
      .getAttribute("src"),
    /^\/api\/companies\/nusa-digital\/logo\?v=\d+$/,
  );
  // Perusahaan tanpa logo tetap memakai inisial.
  await go("#/jobs?title=Backend");
  assert.equal(cardFor("demo-job-4").querySelector("img.company-avatar"), null);
  assert.ok(cardFor("demo-job-4").querySelector("div.company-avatar"));
  // Filter waktu tayang dan jumlah pelamar.
  const recent = await scalar(
    "SELECT count(*)::int FROM jobs WHERE status='open' AND created_at >= NOW()-INTERVAL '7 days'",
  );
  await go("#/jobs?posted=7");
  assert.ok(text(".results-head").startsWith(recent + " lowongan"));
  assert.equal($("#posted").value, "7");
  await go("#/jobs/demo-job-1");
  assert.equal(
    text(".applicant-count"),
    "Belum ada pelamar. Jadilah yang pertama.",
  );
  assert.ok(text(".detail-summary").includes("1 minggu lalu ("));
  // Sub-judul deskripsi ditebalkan, isi lowongan tetap ditampilkan sebagai teks biasa.
  assert.ok(
    $$(".detail-description .desc-heading")
      .map((el) => el.textContent)
      .includes("Tanggung jawab"),
  );
  assert.equal($(".detail-description li"), null);
  ok("job age and new badge");
  // Kartu memakai label rambu yang sama dengan halaman detail, dengan awalan untuk pembaca layar.
  await go("#/jobs?title=Frontend");
  assert.equal(
    cardFor("demo-job-2").querySelector(".tag.safe").textContent,
    "Hasil pemeriksaan: Tidak ada tanda bahaya",
  );
  assert.ok($(".risk-key"));
  await sb.pool.query(
    "UPDATE jobs SET risk_level='tinggi', risk_reasons='[\"Meminta transfer uang.\"]' WHERE id='demo-job-1'",
  );
  await go("#/jobs?title=Product%20Designer");
  assert.ok(cardFor("demo-job-1").querySelector(".tag.risk"));
  // Lowongan Bahaya tidak bisa dilamar.
  await go("#/jobs/demo-job-1");
  assert.equal($("[data-action=apply]"), null);
  assert.ok(text("aside").includes("tidak menerima lamaran"));
  // Tidak ada ajakan melamar, bar lamar, atau jumlah pelamar di lowongan Bahaya.
  assert.equal($(".apply-bar"), null);
  assert.equal($(".applicant-count"), null);
  // Lowongan yang diturunkan admin menampilkan alasannya.
  await sb.pool.query(
    "UPDATE jobs SET status='close', moderated_at=NOW(), moderation_note='Meminta biaya.' WHERE id='demo-job-1'",
  );
  await go("#/jobs");
  await go("#/jobs/demo-job-1");
  assert.ok(text(".notice.moderated").includes("diturunkan admin"));
  assert.ok(text(".notice.moderated").includes("Meminta biaya."));
  await sb.pool.query(
    "UPDATE jobs SET status='open', moderated_at=NULL, moderation_note='', risk_level='rendah', risk_reasons='[]' WHERE id='demo-job-1'",
  );
  ok("risk tags, blocked applications and moderated jobs");
  // 1. password toggle + caps lock
  await go("#/login");
  const pw = $("#password"),
    toggle = $(".password-toggle");
  assert.equal(pw.type, "password");
  toggle.click();
  await sleep(20);
  assert.equal(pw.type, "text");
  assert.equal(toggle.getAttribute("aria-pressed"), "true");
  assert.equal(toggle.getAttribute("aria-label"), "Sembunyikan password");
  toggle.click();
  await sleep(20);
  assert.equal(pw.type, "password");
  assert.equal($(".caps-warning").hidden, true);
  pw.dispatchEvent(
    new w.KeyboardEvent("keydown", {
      bubbles: true,
      key: "A",
      modifierCapsLock: true,
    }),
  );
  assert.equal($(".caps-warning").hidden, false);
  pw.dispatchEvent(new w.KeyboardEvent("keyup", { bubbles: true, key: "a" }));
  assert.equal($(".caps-warning").hidden, true);
  ok("password toggle and Caps Lock warning");

  // 2. new recruiter: guided steps, no dead button, no zero stats
  await register("employer", "Uji Perekrut");
  assert.ok($(".onboarding"), "onboarding shown");
  assert.equal($$(".step").length, 3);
  assert.equal(text(".step.current strong"), "Buat profil perusahaan");
  assert.equal(
    $$(".notice.warn").length,
    0,
    "no duplicate verification banner",
  );
  assert.equal($(".stats"), null);
  assert.equal($$("button[disabled]").length, 0);
  assert.ok(text(".step").includes("Mode demo ini tidak mengirim email"));
  assert.equal($(".eyebrow"), null);
  ok("recruiter onboarding");

  // 3. unverified: job form explains instead of failing
  $(".step [data-action=job-form]").click();
  await until(() => $("#dialog").hasAttribute("open"), "verification dialog");
  assert.equal(text("#dialog-title"), "Verifikasi email terlebih dahulu");
  $("#dialog").close();
  ok("unverified recruiter gets an explanation");

  // 4. verified, no company: company form hands off to the job form
  await sb.pool.query(
    "UPDATE users SET email_verified_at=NOW() WHERE email='ujiperekrut@example.com'",
  );
  $(".step [data-action=job-form]").click();
  await until(
    () => text("#dialog-title") === "Buat profil perusahaan",
    "company-first dialog",
  );
  assert.equal($("[data-form=company]").dataset.then, "job");
  fill("#dialog #name", "PT Uji");
  fill("#dialog #location", "Depok");
  $("[data-form=company]").requestSubmit();
  await until(
    () => w.location.hash === "#/employer/jobs/new" && $("[data-form=job]"),
    "job page after company",
  );
  assert.equal($("#dialog").hasAttribute("open"), false);
  assert.equal(text("#main h1"), "Pasang lowongan");
  assert.equal($("#company_name"), null, "perusahaan tidak dipilih di form");
  assert.ok(text("#job-preview").includes("PT Uji"));
  assert.equal(text("#job-preview h3"), "Judul posisi");
  assert.ok($("#job-preview").hasAttribute("inert"));
  ok("company form continues to job form");

  // 5. salary formatting and warnings
  const min = fill("#salary_min", "100");
  assert.equal(min.value, "100");
  assert.ok(
    text(".salary-hint").includes("terlalu kecil"),
    text(".salary-hint"),
  );
  assert.ok($(".salary-hint").classList.contains("warn"));
  fill("#salary_min", "9000000");
  fill("#salary_max", "8000000");
  assert.equal($("#salary_min").value, "9.000.000");
  assert.equal(
    text(".salary-hint"),
    "Gaji minimum lebih besar dari gaji maksimum.",
  );
  fill("#salary_min", "5000000abc");
  assert.equal($("#salary_min").value, "5.000.000");
  assert.equal(
    text(".salary-hint"),
    "Rentang gaji: Rp5.000.000 – Rp8.000.000 per bulan.",
  );
  assert.equal($(".salary-hint").classList.contains("warn"), false);
  fill("#title", "Konten Kreator");
  $("#category_id").value = "category-design";
  fill("#description", "Deskripsi uji");
  // Pratinjau mengikuti isian; gaji baru tampil setelah dicentang.
  assert.equal(text("#job-preview h3"), "Konten Kreator");
  assert.ok(text("#job-preview").includes("PT Uji"));
  assert.equal(text("#job-preview .salary"), "Gaji tidak ditampilkan");
  const visible = $("[name=is_salary_visible]");
  visible.checked = true;
  visible.dispatchEvent(new w.Event("change", { bubbles: true }));
  assert.equal(text("#job-preview .salary"), "Rp5.000.000 – 8.000.000");
  visible.checked = false;
  visible.dispatchEvent(new w.Event("change", { bubbles: true }));
  // Pemeriksaan sebelum terbit mengikuti isian, menunjukkan kalimat pemicunya.
  await until(
    () => text("#risk-check").includes("Perlu diperjelas"),
    "deskripsi singkat ditandai",
  );
  fill(
    "#description",
    "Mengelola konten media sosial perusahaan setiap minggu. Peserta wajib membayar biaya pelatihan Rp300.000 sebelum mulai.",
  );
  await until(() => text("#risk-check").includes("Bahaya"), "pemicu bahaya");
  assert.ok(
    $("#risk-check q").textContent.includes("membayar biaya pelatihan"),
  );
  assert.ok(text("#risk-check").includes("tetap bisa diterbitkan"));
  fill(
    "#description",
    "Mengelola konten media sosial perusahaan setiap minggu, membuat jadwal unggahan, dan membalas komentar pengikut.",
  );
  await until(
    () => text("#risk-check").includes("Tidak ada tanda bahaya"),
    "bersih",
  );
  fill("#description", "Deskripsi uji");
  ok("risk check before publishing");
  $("[data-form=job]").requestSubmit();
  await until(
    () => w.location.hash === "#/employer/jobs" && $("table") && !$(".loading"),
    "job saved",
  );
  await go("#/employer");
  const saved = await sb.pool.query(
    "SELECT salary_min,salary_max,status FROM jobs WHERE title='Konten Kreator'",
  );
  assert.deepEqual(saved.rows[0], {
    salary_min: 5000000,
    salary_max: 8000000,
    status: "open",
  });
  assert.equal($(".onboarding"), null, "onboarding disappears once complete");
  assert.ok($(".stats"));
  ok("salary input and job creation");

  // 6. editing shows formatted salary
  $("table [data-action=job-form]").click();
  await until(
    () =>
      /^#\/employer\/jobs\/.+\/edit$/.test(w.location.hash) && $("#salary_min"),
    "edit page",
  );
  assert.equal(text("#main h1"), "Edit lowongan");
  assert.equal($("#salary_min").value, "5.000.000");
  assert.equal(text("#job-preview h3"), "Konten Kreator");
  await go("#/employer/jobs/tidak-ada/edit");
  assert.ok(text("#main").includes("Lowongan tidak ditemukan"));
  ok("edit form pre-fills formatted salary");

  // 7. new applicant: role-specific notice, no zero stats
  await logout();
  await register("user", "Uji Pelamar");
  assert.ok(
    text(".notice.warn").includes("mengunggah CV"),
    text(".notice.warn"),
  );
  assert.ok(!text(".notice.warn").includes("lowongan"));
  assert.equal($(".stats").hidden, true);
  ok("applicant dashboard");
  // Rekomendasi butuh keahlian di profil; tanpa itu yang tampil ajakan melengkapi profil.
  await go("#/account/recommended");
  assert.equal(text("#main .empty h3"), "Tambahkan keahlian dulu");
  assert.ok($('#main .empty a[href="#/account/profile"]'));
  ok("recommendations need skills");
  await go("#/account/invitations");
  assert.equal(text("#main .empty h3"), "Belum ada undangan");
  ok("no invitations yet");

  // Riwayat tahap lamaran dan pengurutan gaji untuk pelamar contoh.
  await logout();
  await sb.pool.query(
    "INSERT INTO documents(id,user_id,filename,original_name,mime_type,size) VALUES('doc-ui','demo-applicant','doc-ui.pdf','cv.pdf','application/pdf',10)",
  );
  await sb.pool.query(
    "INSERT INTO applications(id,user_id,job_id,document_id,status) VALUES('app-ui','demo-applicant','demo-job-2','doc-ui','reviewing')",
  );
  await sb.pool.query(
    "INSERT INTO application_status_outbox(id,application_id,status) VALUES('11111111-1111-4111-8111-111111111111','app-ui','reviewing')",
  );
  await go("#/login");
  fill("#email", "pelamar@example.com");
  fill("#password", "DemoOpenJob123!");
  $("[data-form=login]").requestSubmit();
  await until(
    () => w.location.hash === "#/account" && $("table"),
    "demo applicant",
  );
  $("[data-action=application-detail]").click();
  await until(() => $(".timeline"), "timeline");
  assert.deepEqual(
    $$(".timeline strong").map((x) => x.textContent),
    ["Terkirim", "Ditinjau"],
  );
  assert.ok($(".timeline li:last-child").classList.contains("latest"));
  $("#dialog").close();
  const topSalary = await scalar(
    "SELECT id FROM jobs WHERE status='open' AND is_salary_visible ORDER BY COALESCE(salary_max,salary_min) DESC, created_at DESC, id LIMIT 1",
  );
  const above = await scalar(
    "SELECT count(*)::int FROM jobs WHERE status='open' AND is_salary_visible AND COALESCE(salary_max,salary_min) >= 11000000",
  );
  await go("#/jobs?sort=salary");
  assert.equal($("#job-sort").value, "salary");
  assert.ok($(".job-card").querySelector('a[href="#/jobs/' + topSalary + '"]'));
  fill("#min_salary", "11000000");
  assert.equal($("#min_salary").value, "11.000.000");
  $("[data-form=filters]").requestSubmit();
  await until(
    () => w.location.hash.includes("min_salary=11000000") && !$(".loading"),
    "salary filter",
  );
  await sleep(200);
  assert.ok(
    text(".results-head").startsWith(above + " lowongan"),
    text(".results-head"),
  );
  // Sembunyikan lowongan berlabel: hanya rambu "Tidak ada tanda bahaya" yang tampil.
  await go("#/jobs");
  const hide = $("[data-form=filters] [name=hide_flagged]");
  assert.ok(hide, "kotak centang filter berlabel");
  hide.checked = true;
  $("[data-form=filters]").requestSubmit();
  await until(
    () => w.location.hash.includes("hide_flagged=1") && !$(".loading"),
    "hide flagged filter",
  );
  await sleep(200);
  assert.ok($$(".job-list .job-card").length > 0);
  assert.equal(
    $$(".job-list .sign-tag.risk, .job-list .sign-tag.warn").length,
    0,
  );
  assert.ok(text(".active-filters").includes("Tanpa label"));
  assert.ok($("[data-form=filters] [name=hide_flagged]").checked);
  ok("hide flagged jobs");
  // Pelamar melaporkan lowongan, dan melihat website serta email resmi perusahaan.
  await go("#/jobs/demo-job-1");
  assert.ok(
    text(".notice.risk .advice").includes(
      "Cocokkan lowongan dengan situs dan email resmi",
    ),
  );
  assert.ok(text(".company-contact").includes("studio-ruang.example"));
  assert.ok(text(".company-contact").includes("Terverifikasi"));
  $("[data-action=report-job]").click();
  await until(
    () => text("#dialog-title") === "Laporkan lowongan",
    "report dialog",
  );
  $("#reason").value = "minta_bayaran";
  fill("#note", "Diminta transfer biaya seragam.");
  $("[data-form=report-job]").requestSubmit();
  await until(() => !$("#dialog").hasAttribute("open"), "report sent");
  assert.equal(
    (
      await sb.pool.query(
        "SELECT reason FROM job_reports WHERE job_id='demo-job-1' AND user_id='demo-applicant'",
      )
    ).rows[0].reason,
    "minta_bayaran",
  );
  await go("#/companies/studio-ruang");
  assert.ok(text(".notice.risk").includes("tidak menemukan tanda bahaya"));
  ok("status timeline, salary sort and filter");

  // 7b. profil pelamar: kelengkapan, simpan profil, dan tambah riwayat kerja
  await go("#/account/profile");
  assert.match(text(".completeness h2"), /^Profil \d+% lengkap$/);
  assert.equal($("#headline").value, "Analis data junior, lulusan Statistika");
  assert.equal($("#skills").value, "SQL, Excel, Python, Looker Studio");
  assert.equal($("#expected_salary").value, "8.000.000");
  fill("#headline", "Analis data, siap kerja hybrid");
  $('[name=preferred_job_types][value="contract"]').checked = true;
  $("[data-form=applicant-profile]").requestSubmit();
  await until(() => text("#toast") === "Profil disimpan", "profile saved");
  const profil = (
    await sb.pool.query(
      "SELECT headline, preferred_job_types, expected_salary FROM applicant_profiles WHERE user_id='demo-applicant'",
    )
  ).rows[0];
  assert.equal(profil.headline, "Analis data, siap kerja hybrid");
  assert.deepEqual(profil.preferred_job_types, ["full-time", "contract"]);
  assert.equal(profil.expected_salary, 8000000);
  await until(() => $("[data-action=experience-form]"), "profile page again");
  $(".section-head [data-action=experience-form]").click();
  await until(() => $("[data-form=experience]"), "experience dialog");
  fill("#title", "Asisten Laboratorium");
  fill("#company", "Laboratorium Komputer Kampus");
  fill("#start_month", "2022-02");
  fill("#end_month", "2023-01");
  $("[data-form=experience]").requestSubmit();
  await until(
    () => text(".experience-list").includes("Asisten Laboratorium"),
    "experience listed",
  );
  ok("applicant profile");

  // 11b. Open to Work: status, pratinjau tanpa data pribadi, matikan, dan aktifkan lagi
  await until(() => $(".otw.on"), "open to work active");
  assert.match(text(".otw-status"), /^Aktif sampai /);
  $("[data-action=otw-preview]").click();
  await until(() => $(".candidate-name"), "candidate preview");
  assert.equal(text(".candidate-name"), "Nadia P.");
  assert.equal(text("#dialog").includes("@example.com"), false);
  assert.equal(text("#dialog").includes("8.000.000"), false);
  $("#dialog").close();
  $('[data-action=open-to-work][data-enabled="false"]').click();
  await until(() => $(".otw") && !$(".otw.on"), "open to work off");
  const otw = async () =>
    (
      await sb.pool.query(
        "SELECT open_to_work_until FROM applicant_profiles WHERE user_id='demo-applicant'",
      )
    ).rows[0].open_to_work_until;
  assert.equal(await otw(), null);
  $('[data-action=open-to-work][data-enabled="true"]').click();
  await until(() => $(".otw.on"), "open to work on again");
  assert.ok((await otw()) > new Date());
  ok("open to work");

  // 11c. Rekomendasi: alasan cocok, dan tidak ada lowongan berlabel atau dari perusahaan berlabel
  await go("#/account/recommended");
  assert.ok($('.sidebar a.active[href="#/account/recommended"]'));
  const rekom = [...$$("#main .job-card")];
  assert.ok(rekom.length > 0 && rekom.length <= 10, "jumlah rekomendasi");
  assert.match(text("#main .job-card .match-why"), /^Cocok karena keahlian /);
  const rekomIds = rekom.map((c) =>
    decodeURIComponent(
      c.querySelector("h3 a").getAttribute("href").split("/").pop(),
    ),
  );
  const { rows: bersih } = await sb.pool.query(
    `SELECT j.id FROM jobs j JOIN companies c ON c.id=j.company_id
     WHERE j.id = ANY($1) AND j.risk_level='rendah' AND (c.risk_level IS NULL OR c.risk_level='rendah')`,
    [rekomIds],
  );
  assert.equal(bersih.length, rekomIds.length);
  assert.equal(text("#main").includes("Kilat Karier"), false);
  ok("recommendations");

  // 11d. Undangan melamar: jumlah belum dibaca, isi pesan, dan menolak
  const badge = () => $('.sidebar a[href="#/account/invitations"] .menu-count');
  assert.equal(badge()?.textContent, "1");
  await go("#/account/invitations");
  assert.equal($$("#main .invitation").length, 1);
  assert.ok(text("#main .invitation").includes("Halo Nadia"));
  assert.ok(text("#main").includes("tidak pernah meminta biaya"));
  assert.equal(badge(), null);
  $("[data-action=decline-invitation]").click();
  await until(
    () => text("#toast") === "Undangan ditolak",
    "invitation declined",
  );
  await until(
    () => text("#main .invitation").includes("Anda menolak undangan ini"),
    "declined shown",
  );
  const inv = (
    await sb.pool.query(
      "SELECT status FROM candidate_invitations WHERE id='demo-invitation-1'",
    )
  ).rows[0];
  assert.equal(inv.status, "declined");
  ok("invitations");

  // 8. seeded recruiter is unaffected
  await logout();
  await go("#/login");
  fill("#email", "perekrut@example.com");
  fill("#password", "DemoOpenJob123!");
  $("[data-form=login]").requestSubmit();
  await until(
    () => w.location.hash === "#/employer" && $("table"),
    "demo recruiter",
  );
  assert.equal($(".onboarding"), null);
  assert.equal($(".notice.warn"), null);
  assert.ok($(".stats"));
  $(".section-head [data-action=job-form]").click();
  await until(
    () => w.location.hash === "#/employer/jobs/new" && $("[data-form=job]"),
    "job page for demo recruiter",
  );
  await go("#/employer/jobs");
  assert.equal(text(".section-head h2"), "Daftar lowongan");
  // Lowongan tanpa pelamar bisa dihapus dari tabel; jumlah dibutuhkan tampil di detail.
  await sb.pool.query(
    "INSERT INTO jobs(id,owner_id,company_id,category_id,title,description,job_type,experience_level,location_type,openings) VALUES('job-hapus','demo-employer','orbit-labs','category-other','Lowongan Dihapus','Deskripsi uji','contract','entry','on-site',4)",
  );
  await go("#/jobs/job-hapus");
  assert.ok(text(".detail-summary").includes("4 orang"));
  await go("#/employer/jobs");
  $('[data-action=delete-job][data-id="job-hapus"]').click();
  await until(
    () => text("#dialog-title") === "Hapus lowongan?",
    "delete dialog",
  );
  $("#confirm-action").click();
  await until(
    () => !$('[data-action=delete-job][data-id="job-hapus"]') && !$(".loading"),
    "job removed from table",
  );
  assert.equal(
    (await sb.pool.query("SELECT 1 FROM jobs WHERE id='job-hapus'")).rowCount,
    0,
  );
  // Profil Perusahaan: satu perusahaan, dengan penilaian otomatis.
  await go("#/employer/company");
  assert.equal(text("#main h1"), "Profil perusahaan");
  assert.equal($$("#main section.panel").length, 1);
  assert.ok(text("#main section.panel").includes("Orbit Labs"));
  assert.ok(text("#main section.panel").includes("Penilaian otomatis"));
  await go("#/account/profile");
  assert.equal($$(".password-toggle").length, 2);
  // Perekrut tidak punya profil pelamar, tapi melihat ringkasan profil di detail lamaran.
  assert.equal($("[data-form=applicant-profile]"), null);
  await go("#/employer/applicants");
  $("[data-action=application-detail]").click();
  await until(() => $(".applicant-summary"), "applicant summary");
  assert.ok($(".applicant-summary strong"));
  assert.equal(text("#dialog").includes("Gaji harapan"), false);
  $("#dialog").close();
  ok("existing recruiter flows");

  // 13b. Cari kandidat: tanpa data pribadi, filter, undang (pesan dengan tautan ditolak), dan shortlist
  await go("#/employer/candidates");
  assert.ok($('.sidebar a.active[href="#/employer/candidates"]'));
  assert.ok($$("#main .candidate-result").length > 0);
  for (const bocor of ["@example.com", "Nadia Putri", "8.000.000"])
    assert.equal(text("#main").includes(bocor), false, bocor);
  fill("#skill", "Looker Studio");
  for (const el of $("#main").children) el.dataset.stale = "1";
  $("[data-form=candidate-search]").requestSubmit();
  await until(
    () =>
      w.location.hash.includes("skill=Looker") &&
      !$("#main [data-stale]") &&
      !$(".loading"),
    "candidate filter",
  );
  const hasil = $$("#main .candidate-result");
  assert.ok(hasil.length > 0);
  for (const c of hasil) assert.ok(c.textContent.includes("Looker Studio"));
  const nadia = () =>
    $$("#main .candidate-result").find(
      (c) => c.querySelector(".candidate-name").textContent === "Nadia P.",
    );
  nadia().querySelector("[data-action=invite-candidate]").click();
  await until(() => $("[data-form=invite]"), "invite dialog");
  const pilihan = $$("#invite_job option").filter((o) => o.value);
  assert.ok(pilihan.length > 0, "ada lowongan untuk mengundang");
  $("#invite_job").value = pilihan[0].value;
  fill("#message", "Info lengkap di bit.ly/orbit-karier");
  $("[data-form=invite]").requestSubmit();
  await until(
    () => text("[data-form=invite] .form-error").includes("tautan"),
    "link rejected",
  );
  fill("#message", "Halo Nadia, profil Anda cocok untuk tim data kami.");
  $("[data-form=invite]").requestSubmit();
  await until(() => text("#toast") === "Undangan terkirim", "invitation sent");
  await until(
    () => nadia() && nadia().textContent.includes("Diundang ke"),
    "invited shown",
  );
  const terkirim = (
    await sb.pool.query(
      "SELECT COUNT(*)::int AS n FROM candidate_invitations WHERE company_id='orbit-labs' AND user_id='demo-applicant'",
    )
  ).rows[0].n;
  assert.equal(terkirim, 1);
  nadia().querySelector("[data-action=shortlist-add]").click();
  await until(() => text("#toast") === "Disimpan ke shortlist", "shortlisted");
  await go("#/employer/shortlist");
  assert.equal(text("#main .candidate-name"), "Nadia P.");
  fill("#note", "Kuat di SQL, ajak wawancara.");
  $("[data-form=shortlist-note]").requestSubmit();
  await until(() => text("#toast") === "Catatan disimpan", "note saved");
  const catatan = (
    await sb.pool.query(
      "SELECT note FROM candidate_shortlists WHERE company_id='orbit-labs'",
    )
  ).rows[0].note;
  assert.equal(catatan, "Kuat di SQL, ajak wawancara.");
  $("[data-action=shortlist-remove]").click();
  await until(
    () => text("#toast") === "Dihapus dari shortlist",
    "unshortlisted",
  );
  await until(
    () => text("#main .empty h3") === "Shortlist masih kosong",
    "empty shortlist",
  );
  ok("candidate search");

  // Admin menurunkan lowongan dari halaman laporan, lalu memulihkannya.
  await sb.pool.query(
    "INSERT INTO job_reports(id,job_id,user_id,reason,note) VALUES(gen_random_uuid(),'demo-job-4','demo-applicant','minta_bayaran','Diminta transfer.')",
  );
  await logout();
  await go("#/login");
  fill("#email", "admin@example.com");
  fill("#password", "DemoOpenJob123!");
  $("[data-form=login]").requestSubmit();
  // Admin langsung masuk ke laporan, dan menunya hanya berisi tugas admin.
  await until(
    () =>
      w.location.hash === "#/admin/reports" && $(".sidebar") && !$(".loading"),
    "admin login",
  );
  assert.deepEqual(
    $$(".sidebar a").map((a) => a.textContent.replace(/\d+$/, "")),
    [
      "Laporan lowongan",
      "Ditandai otomatis",
      "Kategori lowongan",
      "Profil saya",
    ],
  );
  $('[data-action=moderate-job][data-id="demo-job-4"]').click();
  await until(() => $("[data-form=moderate]"), "moderation dialog");
  fill("#moderation_note", "Meminta biaya pelatihan.");
  $("[data-form=moderate]").requestSubmit();
  await until(
    () =>
      $('[data-action=restore-job][data-id="demo-job-4"]') && !$(".loading"),
    "job taken down",
  );
  const moderated = (
    await sb.pool.query(
      "SELECT status,moderation_note FROM jobs WHERE id='demo-job-4'",
    )
  ).rows[0];
  assert.deepEqual(moderated, {
    status: "close",
    moderation_note: "Meminta biaya pelatihan.",
  });
  $('[data-action=restore-job][data-id="demo-job-4"]').click();
  await until(() => $("#confirm-action"), "restore dialog");
  $("#confirm-action").click();
  await until(
    () =>
      $('[data-action=moderate-job][data-id="demo-job-4"]') && !$(".loading"),
    "job restored",
  );
  ok("admin moderation");

  // 12b. laporan yang tidak berdasar bisa ditolak dan hilang dari antrean
  $('[data-action=dismiss-reports][data-id="demo-job-4"]').click();
  await until(() => $("#confirm-action"), "dismiss dialog");
  $("#confirm-action").click();
  await until(
    () =>
      !$('[data-action=dismiss-reports][data-id="demo-job-4"]') &&
      !$(".loading"),
    "reports dismissed",
  );
  assert.equal(
    (
      await sb.pool.query(
        "SELECT COUNT(*)::int AS n FROM job_reports WHERE job_id='demo-job-4' AND dismissed_at IS NULL",
      )
    ).rows[0].n,
    0,
  );
  ok("admin dismiss reports");

  // 13. antrean "Ditandai otomatis": Bahaya di atas, "Sudah ditinjau" mengeluarkan dari antrean
  await go("#/admin/flagged");
  await until(() => $(".flag-reasons"), "flagged queue");
  const rows = () => $$("#main tbody tr");
  const before = rows().length;
  assert.ok(before >= 3);
  assert.ok(rows()[0].querySelector(".tag.risk"));
  assert.equal($(".menu-count").textContent, String(before));
  const sedangRow = rows().find((r) => r.querySelector(".tag.warn"));
  const sedangId = sedangRow
    .querySelector("[data-action=risk-review]")
    .getAttribute("data-id");
  sedangRow.querySelector("[data-action=risk-review]").click();
  await until(() => $("#confirm-action"), "review dialog");
  $("#confirm-action").click();
  await until(
    () =>
      rows().length === before - 1 &&
      $(".menu-count")?.textContent === String(before - 1),
    "reviewed job leaves queue",
  );
  const reviewed = (
    await sb.pool.query(
      "SELECT risk_level, risk_reviewed_at FROM jobs WHERE id=$1",
      [sedangId],
    )
  ).rows[0];
  assert.equal(reviewed.risk_level, "sedang");
  assert.ok(reviewed.risk_reviewed_at);
  ok("admin flagged queue");

  assert.deepEqual(errors, []);
  console.log("ALL UI CHECKS PASSED");
  server.close();
  await sb.close();
  process.exit(0);
})().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
