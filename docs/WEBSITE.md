# OpenJob Website — versi lokal

> Catatan arsip: file `Buka-Demo.cmd`, `Buka-Demo-Email.cmd`, dan `Buka-Pengujian-Postgres.cmd` yang disebut di bawah sudah dihapus. Gantinya `npm run demo`, `npm run demo:mail`, dan `npm run qa:web`, dari folder utama atau dari `openjob_api`.

Frontend berada di `openjob_web/`. Express menyajikan HTML, CSS, JavaScript, dan API pada origin yang sama, sehingga tidak perlu server frontend, build, atau konfigurasi CORS tambahan. PostgreSQL, Redis, publisher RabbitMQ, dan consumer email tetap menggunakan arsitektur proyek awal.

## Coba dengan data demo

Dari folder proyek:

```powershell
cd openjob_api
npm ci # hanya bila dependency belum terpasang
npm run demo
```

Buka **http://127.0.0.1:3100**. Di Windows, bisa juga klik dua kali `Buka-Demo.cmd` dari folder utama. Biarkan terminal tetap terbuka selama menggunakan demo. Hentikan dengan Ctrl+C.

| Akun | Email | Password |
| --- | --- | --- |
| Pelamar | pelamar@example.com | DemoOpenJob123! |
| Perekrut | perekrut@example.com | DemoOpenJob123! |

Data contoh (26 perusahaan fiktif, sekitar 90 lowongan, 30 pelamar dengan CV PDF, logo, dan riwayat lamaran) dibuat oleh `openjob_api/src/demo/seed.js`. Riwayat lamaran contoh ditandai sudah terkirim, sehingga tidak memicu email.

Alamat tersebut hanya fixture lokal, bukan tujuan pengiriman email. Demo menggunakan PGlite dalam memori, cache dalam memori, dan direktori upload sementara. Data, akun baru, dan perubahan demo tidak disimpan setelah proses berhenti. Tidak menjalankan publisher/consumer atau mengirim email. PostgreSQL asli tidak dihubungi. Setiap startup membuat kunci JWT acak baru; login ulang setelah restart.

Jika port terpakai:

```powershell
$env:DEMO_PORT = '3101'
npm run demo
```

## Fitur yang sudah tersedia

- Beranda, kategori, daftar lowongan, detail pekerjaan, direktori dan profil perusahaan.
- Filter judul, kota, kategori, tipe pekerjaan, sistem kerja, pengalaman; pagination.
- Registrasi pelamar/perekrut, login, refresh sesi, logout, edit profil/password.
- Pelamar: bookmark, upload/unduh/hapus PDF, memilih CV saat melamar, pesan ke perekrut, daftar status lamaran, menarik lamaran.
- Perekrut: profil perusahaan, membuat/mengedit lowongan, buka/tutup lowongan, daftar pelamar, unduh CV yang berhak diakses, ubah tahap seleksi.
- Layout responsif, navigasi keyboard, dialog, pesan error, keadaan kosong dan loading.

Satu akun memakai satu peran: `user` untuk pelamar atau `employer` untuk perekrut. `admin` tidak dapat dipilih lewat registrasi publik. Admin ditentukan lewat `ADMIN_EMAILS` di `openjob_api/.env` (dipisah koma): akun dengan email itu menjadi admin setelah emailnya terverifikasi, dan kehilangan hak admin begitu emailnya dikeluarkan dari daftar. Admin mengelola kategori dan laporan lowongan dari dashboard. Di mode demo, akun `admin@example.com` menjadi admin.

## Menggunakan PostgreSQL dan layanan proyek asli

Gunakan database pengembangan yang sesuai dan backup data sebelum menerapkan migrasi. `.env` yang sudah ada tidak ditimpa oleh pengembangan website ini.

```powershell
# RabbitMQ, Redis, dan SMTP harus sudah tersedia sesuai .env
# Terminal API; PostgreSQL harus sudah tersedia sesuai .env
cd openjob_api
npm run migrate
npm start
```

Buka alamat server sesuai `HOST` dan `PORT` dalam `.env` (default http://localhost:3000). Jalankan consumer pada terminal lain untuk email lamaran:

```powershell
cd openjob_consumer
npm start
```

Mode PostgreSQL tidak otomatis memasukkan akun, perusahaan, dan lowongan demo. Daftar akun perekrut, buat perusahaan, lalu pasang lowongan melalui website.

Migrasi `1792800000000_website.js`:

- Menambah `document_id`, `cover_letter`, dan `updated_at` pada lamaran; lamaran lama tetap ada dan boleh memiliki `document_id` kosong.
- Mengubah akun `user` yang sudah memiliki perusahaan/lowongan menjadi `employer` agar tetap bisa mengelolanya. Review pemetaan ini jika akun lama dipakai untuk melamar sekaligus merekrut; UI versi ini memisahkan dua peran tersebut.
- Menambahkan enam kategori awal dan indeks pencarian/pemilik.
- Mengganti penghapusan cascade pada relasi lowongan/perusahaan/kategori/lamaran dengan pembatasan untuk menjaga riwayat, termasuk saat request bersamaan.
- Rollback menghapus kolom baru dan mengembalikan kebijakan foreign key lama. Peran dan kategori tambahan sengaja dipertahankan. Backup diperlukan bila ingin mengembalikan seluruh data persis ke kondisi sebelumnya.

Migrasi ini telah diuji pada database sementara; belum diterapkan pada PostgreSQL asli.

## Pemeriksaan lowongan mencurigakan

Setiap lowongan yang dibuat atau diubah isinya diperiksa di belakang layar oleh `openjob_api/src/ai/periksaLowongan.js`:

1. **Aturan kata kunci bahasa Indonesia** selalu berjalan. Permintaan biaya, transfer, deposit, dana komitmen, kirim pulsa, menalangi pembelian, selfie dengan KTP, dan judi online dinilai *Bahaya*. Janji penghasilan tak wajar, proses tanpa seleksi, skema ajak teman, tawaran kerja luar negeri, tautan ke luar situs, dan permintaan data pribadi berlebihan dinilai *Sedang*. Kalimat seperti "tidak dipungut biaya" diabaikan.
2. **Aturan dari isian lowongan**: deskripsi kurang dari 80 karakter, gaji sangat tinggi untuk posisi tanpa pengalaman, dan lowongan yang dilaporkan beberapa pengguna dinilai *Sedang*.
3. **Gemini** dipanggil bila `GEMINI_API_KEY` diisi. Instruksinya ada di `openjob_api/src/ai/aturan/pemeriksaan-lowongan.md` dan bisa diubah tanpa menyentuh kode. Teks lowongan dikirim di dalam tag `<lowongan>` sebagai data, bukan perintah. Jawaban wajib berupa JSON `{risiko, alasan}` dan divalidasi di `openjob_api/src/ai/gemini.js`. Bila model utama penuh, model cadangan dicoba.

Tingkat akhir adalah yang tertinggi dari semua lapisan, sehingga teks lowongan tidak bisa menurunkan hasil aturan (prompt injection). Bila Gemini gagal atau jawabannya tidak sesuai format, hanya hasil aturan yang disimpan. Hasilnya tersimpan di kolom `risk_level`, `risk_reasons`, `risk_source`, dan `risk_checked_at` pada tabel `jobs`.

Di tampilan, tiga labelnya adalah **Bahaya**, **Perlu diperjelas**, dan **Tidak ada tanda bahaya**. Label terendah sengaja tidak berbunyi "aman", karena sistem hanya menilai tanda yang terlihat. Setiap halaman lowongan selalu menampilkan ajakan mencocokkan lowongan dengan situs dan email resmi perusahaan. Lowongan tidak disembunyikan otomatis, tetapi pencari kerja bisa mencentang "Hanya tampilkan lowongan tanpa tanda bahaya" di filter (`GET /api/jobs?hide_flagged=1`). Pengujian tidak pernah memanggil Gemini sungguhan.

Pada tier gratis Gemini, teks yang dikirim dapat dipakai Google untuk meningkatkan layanannya, jadi jangan pakai tier gratis untuk data yang sensitif.

### Pemeriksaan sebelum terbit

Di form pasang dan edit lowongan, panel **Pemeriksaan sebelum terbit** menampilkan label yang akan didapat lowongan beserta potongan kalimat yang memicunya, diperbarui sekitar 0,6 detik setelah perekrut berhenti mengetik. Panel memanggil `POST /api/jobs/risk-preview` (khusus perekrut, isi `{ title, description, experience_level, salary_max }`), yang memakai aturan kata kunci dan aturan isian yang sama dengan pemeriksaan setelah terbit, tanpa Gemini. Hasilnya `{ level, reasons, matches }`; `matches` berisi `{ level, reason, excerpt }` dari teks asli. Lowongan tetap bisa diterbitkan apa pun hasilnya, dan pemeriksaan AI berjalan setelah terbit.

## Profil perusahaan dan penilaiannya

Satu akun perekrut mengelola satu perusahaan. Profilnya berisi nama, lokasi, deskripsi, logo, website, dan email resmi. Lowongan otomatis dipasang atas nama perusahaan akun itu.

Email resmi diverifikasi lewat tautan yang dikirim ke alamat tersebut (`POST /api/companies/:id/email-verification`), memakai tabel dan antrean yang sama dengan verifikasi email akun. Email gratisan seperti Gmail tidak bisa diverifikasi sebagai email resmi. Mengganti email mencabut tanda Terverifikasi.

Profil perusahaan dinilai otomatis oleh `openjob_api/src/ai/periksaPerusahaan.js` setiap kali dibuat, diubah, atau lowongannya selesai diperiksa. Aturannya: profil sangat minim, email gratisan, domain email berbeda dengan website, nama menyerupai instansi besar tanpa email terverifikasi, lowongan berlabel Bahaya, dan lowongan yang banyak dilaporkan. Gemini menambahkan penilaian bila `GEMINI_API_KEY` diisi, dengan instruksi di `openjob_api/src/ai/aturan/pemeriksaan-perusahaan.md`. Hasilnya tampil di halaman perusahaan, halaman lowongan, dan Profil Perusahaan milik perekrut.

## Profil pelamar

Pelamar bisa melengkapi profil di menu Profil Saya: judul singkat, tentang saya, kota, level pengalaman, pendidikan terakhir, keahlian (maksimal 20), tautan LinkedIn, GitHub, dan portofolio (hanya `https://`), riwayat kerja (maksimal 20), serta preferensi kerja. Semua isian opsional, dan kelengkapannya ditampilkan dalam persen.

- `GET /api/profile/applicant` dan `PUT /api/profile/applicant` membaca dan menyimpan profil. Hanya untuk akun pelamar.
- `POST /api/profile/experiences`, `PUT /api/profile/experiences/:id`, dan `DELETE /api/profile/experiences/:id` mengelola riwayat kerja. Bulan ditulis `YYYY-MM`, tidak boleh di masa depan, dan bulan selesai dikosongkan bila masih bekerja.
- Perekrut melihat ringkasan profil di detail lamaran (`applicant_profile` pada `GET /api/applications/:id`), hanya untuk lamaran ke lowongannya sendiri. Gaji harapan dan preferensi kerja tidak pernah dikirim ke perekrut; keduanya disimpan untuk pencocokan lowongan.
- Profil sengaja tidak memuat nomor HP dan foto. Kontak di luar situs adalah jalur penipuan lowongan yang paling umum, dan foto tidak membantu pencocokan.

### Open to Work

Pelamar bisa menyalakan Open to Work dari menu Profil Saya supaya perusahaan bisa menemukan profilnya di Cari kandidat dan mengundangnya melamar.

- Syarat menyalakan: judul singkat, kota, level pengalaman, dan minimal satu keahlian. Bila salah satunya dihapus saat menyimpan profil, Open to Work mati otomatis.
- Aktif 90 hari, lalu mati sendiri. Pelamar bisa memperpanjang 90 hari atau mematikannya kapan saja. Batas waktunya disimpan di `applicant_profiles.open_to_work_until`; kosong berarti mati.
- Yang terlihat: nama depan dan inisial nama belakang (misalnya "Nadia L."), judul singkat, tentang saya, kota, level pengalaman, pendidikan, keahlian, riwayat kerja, dan tautan. Email, nama lengkap, CV, gaji harapan, dan preferensi kerja tidak pernah terlihat.
- `PUT /api/profile/open-to-work` dengan `{ "enabled": true | false }` menyalakan atau mematikan, dan menolak dengan pesan kolom yang kurang bila syarat belum lengkap. `GET /api/profile/open-to-work/preview` mengembalikan kartu kandidat persis seperti yang akan dilihat perusahaan.
- Status Open to Work tidak ikut terkirim di lamaran.

## Rekomendasi lowongan

Pelamar melihat menu **Rekomendasi**: maksimal 10 lowongan yang paling cocok dengan profilnya, masing-masing dengan kalimat alasan, misalnya "Cocok karena keahlian SQL dan Python, level Junior dan lokasi di Jakarta."

- `GET /api/jobs/recommended`, khusus pelamar. Bila profil belum punya keahlian, `jobs` kosong dan `missing` berisi `["minimal satu keahlian"]`.
- Skor dihitung dengan aturan di `src/recommend.js`, bukan AI, supaya setiap rekomendasi bisa dijelaskan dan data profil tidak dikirim ke layanan luar. Keahlian dicari sebagai kata utuh di judul dan deskripsi (maksimal 4 dihitung), lalu level, lokasi atau remote, gaji, tipe kerja, dan tipe lokasi.
- Syarat masuk rekomendasi: minimal satu keahlian disebut, dan lowongan tidak dua tingkat atau lebih di atas level pelamar.
- Tidak pernah direkomendasikan: lowongan berlabel Bahaya atau Perlu diperjelas atau yang belum selesai diperiksa, lowongan dari perusahaan berlabel Bahaya atau Perlu diperjelas, lowongan tutup atau diturunkan admin, dan lowongan yang sudah dilamar. Semua lowongan itu tetap bisa dicari seperti biasa.
- Gaji yang disembunyikan perekrut tidak pernah dipakai. Kalau dipakai, urutan rekomendasi bisa membocorkan kisarannya.

## Cari kandidat, undangan, dan shortlist

Perekrut punya menu **Cari kandidat** dan **Shortlist**; pelamar punya menu **Undangan** dengan jumlah yang belum dibaca.

- **Siapa yang bisa memakai.** Hanya perekrut yang perusahaannya punya email resmi terverifikasi dan berlabel Tidak ada tanda bahaya. Perusahaan lain melihat penjelasan cara membukanya. Kandidat yang tampil hanya pelamar yang Open to Work-nya aktif.
- **Privasi.** Perusahaan melihat kartu kandidat yang sama dengan pratinjau Open to Work, dirujuk lewat `candidate_id` acak (bukan ID akun). Nama lengkap, email, dan CV baru terlihat setelah kandidat melamar.
- **Cari.** Filter keahlian (sama persis, tanpa beda huruf besar-kecil), kota, dan level. Pilihan "Cocokkan dengan lowongan" mengurutkan kandidat dengan skor yang sama seperti rekomendasi, tetapi hanya dari keahlian, level, dan kota. Kota preferensi, tipe kerja, dan gaji harapan tidak dipakai, karena urutannya akan membocorkan data itu.
- **Undangan.** Perekrut memilih lowongan aktif tanpa tanda bahaya dan boleh menulis pesan maksimal 500 karakter. Pesan berisi tautan atau nomor kontak ditolak, begitu juga pesan yang ditandai aturan pemeriksaan lowongan. Satu undangan per kandidat per lowongan, maksimal 20 undangan per perusahaan per hari. Pelamar menjawab dengan melamar lewat alur biasa (status undangan menjadi "Sudah melamar") atau menolak.
- **Shortlist.** Perekrut menyimpan kandidat dengan catatan pribadi yang hanya terlihat oleh perusahaannya. Kandidat yang mematikan Open to Work tetap tercatat, tetapi profilnya disembunyikan.

| Endpoint | Siapa | Isi |
| --- | --- | --- |
| `GET /api/candidates?skill=&city=&level=&job_id=` | perekrut | Maksimal 50 kandidat, dengan status undangan dan shortlist |
| `POST /api/candidates/:candidateId/invitations` | perekrut | `{ job_id, message }` |
| `GET /api/candidates/shortlist` | perekrut | Isi shortlist |
| `PUT` / `DELETE /api/candidates/:candidateId/shortlist` | perekrut | Simpan (dengan `note`) atau hapus |
| `GET /api/invitations` | pelamar | Daftar undangan; sekaligus menandainya dibaca |
| `GET /api/invitations/count` | pelamar | `{ unseen }` |
| `PUT /api/invitations/:id` | pelamar | `{ "status": "declined" }` |

Setiap undangan juga dikirim lewat email ke pelamar (tabel `invitation_outbox`, antrean `openjob.candidate.invited`), berisi perusahaan, posisi, pesan perekrut, tautan ke halaman Undangan, dan peringatan bahwa OpenJob tidak pernah meminta biaya. Undangan yang sudah ditolak atau dilamar sebelum email terkirim tidak dikirimi email.

## Laporan lowongan

Pengguna yang sudah masuk bisa melaporkan lowongan dari halaman detail (`POST /api/jobs/:id/reports`), satu kali per lowongan, dengan alasan dari daftar tetap dan keterangan opsional. Tiga laporan atau lebih menaikkan lowongan menjadi Perlu diperjelas. Untuk penilaian perusahaan, yang dihitung adalah jumlah pelapor berbeda, jadi satu akun yang melaporkan banyak lowongan dari perusahaan yang sama tetap dihitung satu. Admin melihat semua laporan di menu Laporan lowongan (`GET /api/jobs/reports`); email pelapor tidak pernah ditampilkan. Admin juga bisa **menolak laporan** yang tidak berdasar (`POST /api/jobs/:id/reports/dismiss`): laporan tetap disimpan sebagai riwayat dan pelapornya tidak bisa melapor ulang lowongan itu, tetapi tidak lagi dihitung, lalu lowongan dan perusahaannya dinilai ulang. Dari menu itu admin bisa menurunkan lowongan (`PUT /api/jobs/:id/moderation`): lowongan ditutup, alasannya tampil di halaman lowongan, dan perekrut tidak bisa membukanya kembali sampai admin memulihkannya.

Lowongan berlabel Bahaya tidak menerima lamaran. Lowongan berlabel Bahaya atau yang pernah dilaporkan tidak bisa dihapus pemiliknya, hanya ditutup, supaya laporan dan penilaian perusahaan tidak hilang. Label hasil pemeriksaan (Tidak ada tanda bahaya, Perlu diperjelas, Bahaya) tampil sama di kartu dan halaman detail.

## Antrean "Ditandai otomatis"

Admin juga melihat lowongan yang diberi label Bahaya atau Perlu diperjelas oleh pemeriksaan otomatis, bukan hanya yang dilaporkan pengguna (`GET /api/jobs/flagged`). Isinya lowongan yang masih tayang dan belum diturunkan, dengan Bahaya selalu di atas, lengkap dengan alasan, sumber pemeriksaan, jumlah laporan, dan jumlah pelamar. Jumlahnya tampil di menu admin.

- **Turunkan** memakai moderasi yang sama dengan laporan pengguna.
- **Sudah ditinjau** (`PUT /api/jobs/:id/risk-review`) mengeluarkan lowongan dari antrean tanpa mengubah labelnya: pemeriksaan hanya bisa menaikkan risiko, tidak ada yang menurunkannya. Waktu dan admin yang meninjau disimpan di `jobs.risk_reviewed_at` dan `jobs.risk_reviewed_by`.
- Lowongan yang diperiksa ulang setelah ditinjau, misalnya karena diedit perekrut atau mendapat laporan baru, kembali ke antrean bila labelnya masih Bahaya atau Perlu diperjelas.

## Batas pemakaian dan keamanan

Batas berikut menutup temuan pemindaian keamanan 2 Desember 2026:

- **Login**: 10 percobaan gagal per akun per pengunjung dan 50 per pengunjung dalam 15 menit. Percobaan dihitung sebelum password diperiksa, jadi permintaan serentak tidak bisa melewati batas. Alamat IPv6 dihitung per blok /64.
- **CV**: unggah CV butuh email terverifikasi. Paling banyak 10 CV per akun dan 20 unggahan per jam. Total penyimpanan CV seluruh situs dibatasi `OPENJOB_DOCUMENT_TOTAL_LIMIT_BYTES` (bawaan 5 GB); bila penuh, unggahan ditolak dengan pesan "Penyimpanan CV situs sedang penuh".
- **Gemini**: isi yang sama tidak dinilai ulang selama 24 jam, paling banyak 3 penilaian per lowongan atau perusahaan per jam, dan `OPENJOB_AI_PER_HOUR` (bawaan 300) untuk seluruh situs. Tanpa hasil Gemini baru, label Gemini terakhir tetap menjadi batas bawah. Label aturan kata kunci selalu dihitung saat lowongan disimpan.
- **Email verifikasi akun**: paling banyak 10 per akun per 24 jam, termasuk saat mengganti email.
- **Undangan kandidat**: 20 per perusahaan per hari, dihitung dari catatan yang tidak ikut terhapus bersama lowongan.
- **Judul lowongan dan nama perusahaan** tidak boleh berisi tautan atau nomor kontak, dan selalu menjadi satu baris di email.
- **Email admin** (`ADMIN_EMAILS`) hanya bisa diverifikasi oleh akunnya sendiri yang sedang masuk.

Risiko yang diterima: halaman daftar memberi tahu bila email sudah terdaftar. Menutupnya butuh larangan masuk sebelum verifikasi email, yang mengubah alur daftar dan mode demo. Pendaftaran tetap dibatasi per alamat IP.

## Aturan proses dan privasi

- Lamaran baru wajib memakai CV milik pelamar dan lowongan berstatus `open`; satu pelamar hanya dapat mengirim satu lamaran per lowongan.
- PDF dibatasi 5 MB, MIME `application/pdf`, dan signature `%PDF-`. Ini pemeriksaan format awal, bukan pemindaian malware.
- Dokumen hanya dapat diakses pemiliknya atau pemilik lowongan yang menerima lamaran terkait. Lamaran ditarik mencabut akses perekrut terhadap CV tersebut, kecuali CV juga dipakai dalam lamaran lain kepada perekrut yang sama.
- CV yang sudah dipakai lamaran tidak bisa dihapus. Lowongan yang memiliki lamaran harus ditutup, bukan dihapus.
- Status: `pending` → `reviewing` / `interview` → `accepted` / `rejected`. Perekrut bisa langsung memutuskan diterima/ditolak. Status akhir tidak dapat dibuka kembali. Pelamar bisa menarik lamaran aktif menjadi `withdrawn`; tidak bisa melamar ulang ke lowongan yang sama.
- Nilai gaji tersembunyi dikembalikan sebagai `null` pada API publik dan bookmark. Perekrut tetap melihat nominal miliknya dalam dashboard.
- Lamaran dan outbox dibuat dalam satu transaksi. Worker email awal tetap mengirim notifikasi lamaran baru kepada pemilik lowongan.

## Perubahan kontrak API

Semua endpoint ada di bawah `/api`. `GET /` adalah website; status JSON tersedia di `/api/health`. Endpoint lama dari spesifikasi awal yang isinya dobel sudah dihapus: `GET /api/users/:id` (pakai `GET /api/profile`), `GET /api/profile/bookmarks` (pakai `GET /api/bookmarks`), `GET /api/applications/user/:userId` dan `/job/:jobId` (pakai `GET /api/applications?job_id=`), `GET /api/jobs/category/:categoryId` (pakai `GET /api/jobs?category=`), `GET /api/jobs/:jobId/bookmark/:id`, `GET /api/categories/:id`, dan `DELETE /api/companies/:id`.

| Endpoint | Perilaku baru |
| --- | --- |
| `POST /api/users` | Role publik hanya `user` atau `employer` |
| `GET /api/jobs` | Default hanya `open`; `status=all` untuk semua; default 12 item, maksimal 50; `data.pagination` tersedia |
| `GET /api/jobs/mine` | Lowongan milik perekrut, termasuk gaji privat dan jumlah pelamar |
| `GET /api/companies/mine` | Perusahaan milik perekrut |
| `POST /api/applications` | Wajib `job_id` (atau `jobId`) dan `document_id`; `cover_letter` opsional |
| `GET /api/applications` | Hanya lamaran sendiri atau ke lowongan sendiri |
| `PUT /api/applications/:id` | Hanya pemilik lowongan; status dibatasi |
| `DELETE /api/applications/:id` | Penarikan lamaran sendiri, bukan penghapusan riwayat |
| `GET /api/documents` | Daftar dokumen sendiri, wajib login |
| `GET /api/documents/:id` | Wajib Bearer token dan izin; respons attachment PDF |

Bookmark dibaca langsung dari database agar perubahan gaji/status langsung terlihat. Namespace Redis diganti untuk tidak memakai respons cache dari kontrak lama.

## Pengujian

```powershell
cd openjob_api
npm test
# Fokus integrasi website saja:
npm run test:website

# Di terminal dari folder utama:
cd openjob_consumer
npm test
```

Tes website menggunakan PGlite, port HTTP acak, serta upload sementara, tanpa PostgreSQL/Redis/RabbitMQ/SMTP sungguhan. Mencakup migrasi, autentikasi, role, kepemilikan, privasi PDF, filter, pagination, visibilitas gaji, outbox, penolakan duplikat, tahap seleksi, penarikan, dan logout lintas akun. Tes publisher dan consumer lama tetap dipertahankan.

## Batas versi ini

- Belum dipublikasikan ke hosting. Domain, HTTPS, database produksi, dan SMTP produksi belum dikonfigurasi.
- Belum ada upload logo perusahaan, chat, atau penjadwalan wawancara. Verifikasi email, lupa password, dan email perubahan status tersedia dengan konfigurasi layanan email.
- Frontend memakai `sessionStorage` untuk token sesuai API Bearer yang ada. Sebelum peluncuran publik, evaluasi sesi HttpOnly, pembatasan percobaan login, expiry/revocation refresh token, penyimpanan file persisten, dan kebutuhan operasional produksi.
- Pengujian SMTP/RabbitMQ nyata serta QA visual/klik desktop dan HP perlu dilakukan pada lingkungan yang menyediakan layanan dan browser tersebut. Tes otomatis yang disediakan tidak menggantikan pemeriksaan itu.

## Dokumen terkait

- [RIWAYAT-PERUBAHAN.md](RIWAYAT-PERUBAHAN.md): catatan perbaikan dan fitur per tanggal, termasuk cache Redis, lupa password, verifikasi email.
