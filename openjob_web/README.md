# OpenJob frontend

Antarmuka HTML/CSS/JavaScript tanpa build tambahan, disajikan oleh Express dari `openjob_api`.

- `index.html`: dokumen utama, landmark, dialog dan live status.
- `assets/styles.css`: desain responsif beranda, daftar/detail lowongan, akun dan dashboard.
- `assets/js/`: kode JavaScript, dipecah per bagian dan dimuat berurutan oleh `index.html`. Semua file berbagi satu lingkup global, jadi urutan di `index.html` penting.
  - `core.js`: pemilih elemen, ikon, label, sesi, klien API, komponen formulir, header.
  - `jobs.js`: kartu lowongan, beranda, pencarian, detail lowongan, hasil pemeriksaan.
  - `companies.js`: daftar dan profil publik perusahaan.
  - `auth.js`: masuk, daftar, lupa password, verifikasi email.
  - `workspace.js`: kerangka dasbor dan tabel lamaran.
  - `applicant.js`: dasbor pelamar.
  - `employer.js`: dasbor perekrut.
  - `admin.js`: kategori lowongan.
  - `forms.js`: dialog dan formulir.
  - `router.js`: pemetaan alamat ke halaman.
  - `events.js`: penanganan submit, klik, dan ketikan.
  - `main.js`: titik mulai.
- `assets/favicon.svg`: ikon aplikasi lokal.

Jangan membuka `index.html` langsung melalui `file://`, karena API dan aset membutuhkan server.
Dari `openjob_api`, jalankan `npm run demo` dan buka http://127.0.0.1:3100.
Untuk PostgreSQL, jalankan migrasi lalu `npm start` sebagaimana dijelaskan pada [panduan website](../docs/WEBSITE.md).
