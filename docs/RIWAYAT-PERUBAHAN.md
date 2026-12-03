# Riwayat perubahan OpenJob

Catatan perbaikan dan fitur per tanggal. Panduan pemakaian ada di [WEBSITE.md](WEBSITE.md).

## Perbaikan tahap 1 — akun dan sesi (26 Oktober 2026)

Arah pengembangan sekarang adalah produk OpenJob; kompatibilitas penilaian Dicoding bukan lagi batasan perubahan.

- Access token berlaku 15 menit. Sesi dan refresh token berakhir setelah 7 hari; refresh merotasi token tanpa memperpanjang batas sesi.
- Database hanya menyimpan hash refresh token. Semua endpoint privat memeriksa sesi aktif.
- Logout mencabut akses sesi langsung, termasuk ketika access token sudah kedaluwarsa.
- Mengganti email atau password memerlukan `current_password`, mencabut seluruh sesi, dan meminta login ulang. Perubahan nama tidak mencabut sesi.
- Email dinormalisasi; duplikat beda kapital ditolak. Password dibatasi 72 byte UTF-8 agar tidak terpotong oleh bcrypt.
- Login dibatasi 30 percobaan per alamat IP dalam 15 menit, di memori proses. Untuk beberapa instance produksi, limiter perlu dipindahkan ke penyimpanan bersama dan proxy tepercaya dikonfigurasi.
- Profil dibaca langsung dari database sehingga kegagalan cache tidak membuat penyimpanan profil terlihat gagal.

### Mengaktifkan pada database yang sudah ada

Hentikan API, jalankan `npm run migrate` dari folder `openjob_api`, lalu jalankan kembali API. Migrasi baru adalah `1792900000000_sessions.js`. Semua pengguna harus login ulang. Demo menerapkan migrasi otomatis pada database sementaranya.

Jika database memiliki email yang sama setelah huruf kecil/spasi dinormalisasi, migrasi sengaja gagal agar akun tidak digabung atau dihapus otomatis. Tinjau akun duplikat sebelum mengulang migrasi. Migrasi belum dijalankan terhadap database asli selama pengerjaan tahap ini.

Pengujian: 17 tes API/broker lulus, termasuk rotasi refresh, logout dengan access token kedaluwarsa, pencabutan semua sesi setelah ganti password, email beda kapital, dan password multibyte. Sintaks frontend juga diperiksa; formulir baru belum diuji melalui browser.

Tahap berikutnya masih terbuka: validasi isi PDF, kompatibilitas data lama, pagination/filter/bookmark, pengujian browser menyeluruh, lalu pemulihan akun dan notifikasi.


## Perbaikan tahap 2 — CV dan konsistensi data (26 Oktober 2026)

- Upload memakai parser pdf-lib 1.17.1 untuk memeriksa struktur dan halaman PDF. File palsu, terpotong, tanpa halaman, atau terenkripsi ditolak. Batas ukuran tetap 5 MB.
- Parsing berjalan di worker terpisah dengan batas waktu 5 detik dan heap 64 MB. Ini merupakan pemeriksaan struktur, bukan antivirus atau jaminan bahwa seluruh konten PDF dapat dirender. Referensi: https://pdf-lib.js.org/docs/api/classes/pdfdocument
- Upload yang ditolak dan kegagalan INSERT database diuji tidak meninggalkan file maupun baris dokumen.
- Penghapusan dokumen mencatat pekerjaan pembersihan file dalam transaksi database yang sama melalui trigger. Bila file terkunci, antrean tetap tersimpan dan API utama mencoba kembali saat startup dan setiap menit. File yang sudah hilang dianggap selesai. CV yang telah dipakai melamar tetap dilindungi FK.
- Migrasi baru menormalkan lokasi legacy `onsite` / `on_site` / `on-site` menjadi `on-site`. Nilai lain tidak ditebak atau dihapus.
- Dependency body-parser diperbarui; audit runtime (`npm audit --omit=dev`) menghasilkan 0 temuan pada pemeriksaan ini. Audit lengkap masih melaporkan 19 temuan pada dependency pengembangan; belum ditangani di tahap ini.

Jalankan `npm ci` dan `npm run migrate` di `openjob_api`, lalu restart API untuk mengaktifkan perubahan pada instalasi yang sudah ada. Migrasi tahap ini: `1793000000000_document_cleanup.js`. Database asli belum diubah selama pengerjaan.

Batas konsistensi: filesystem dan PostgreSQL tidak memiliki transaksi bersama. Server yang mati mendadak tepat setelah file upload ditulis tetapi sebelum INSERT dapat meninggalkan file tanpa referensi; rekonsiliasi file orphan setelah crash belum diimplementasikan. Antrean penghapusan menangani kegagalan pembersihan dokumen yang sudah terdaftar.

Pemeriksaan browser tahap 2 menunggu izin computer use. Skenario: upload PDF valid, file palsu, file terlalu besar, dan hapus CV yang belum/sudah digunakan melamar.


## Perbaikan tahap 3 — otorisasi peran, privasi bookmark, dan efisiensi antrean (26 Oktober 2026)

- Endpoint `GET /profile/bookmarks` kini memakai query canonical `bookmarkQuery` sehingga gaji tersembunyi (`is_salary_visible = false`) tetap dikembalikan `null` dan tidak bocor ke publik atau pelamar.
- Otorisasi bookmark (`POST/GET/DELETE /jobs/:jobId/bookmark` dan `GET /bookmarks`) serta dokumen (`POST /documents`, `GET /documents`, `DELETE /documents/:id`) dibatasi khusus untuk akun pelamar (`user`). Akun perekrut (`employer`) ditolak dengan HTTP 403 Forbidden.
- Unduhan CV pada `GET /documents/:id` menyertakan nama file asli yang disanitasi pada header `Content-Disposition`. Di frontend, tombol unduh otomatis memberi nama file sesuai nama dokumen asli pelamar atau `CV-<NamaPelamar>.pdf` untuk perekrut.
- UI frontend menyesuaikan tombol bookmark: disembunyikan/dinonaktifkan jika pengguna masuk sebagai perekrut, dan `loadBookmarks()` tidak memanggil API jika bukan akun pencari kerja.
- Publisher antrean outbox (`publisher.js`) dioptimalkan: loop `start()` mempertahankan koneksi dan channel confirm RabbitMQ aktif, serta memeriksa antrean outbox terlebih dahulu sebelum mencoba membuat koneksi ad-hoc.
- Seluruh 20 tes otomatis integrasi dan broker unit test lulus.


## Perbaikan tahap 4 — siklus notifikasi email status lamaran (26 Oktober 2026)

- Menambahkan tabel migrasi `application_status_outbox` (`migrations/1793100000000_application_status_outbox.js`) untuk menyimpan rekaman event perubahan status seleksi kandidat secara transaksional di database.
- Route `PUT /applications/:id` kini berjalan dalam transaksi DB (`BEGIN` / `COMMIT`), merekam status baru kandidat (`reviewing`, `interview`, `accepted`, `rejected`) sekaligus memasukkan pesan ke `application_status_outbox`.
- Queue baru RabbitMQ: `openjob.application.status_changed` (durable).
- `publisher.js` memublikasikan antrean perubahan status lamaran secara persistent ke RabbitMQ dan menandai `published_at` setelah konfirmasi broker.
- Consumer (`openjob_consumer/src/consumer.js`) kini mendengarkan antrean `openjob.application.status_changed` dan mengirimkan email notifikasi ke pelamar via Nodemailer dengan status yang ramah pembaca (misal: "Tahap Wawancara", "Diterima", "Belum Sesuai").
- Dilengkapi unit test di `openjob_consumer` (5 tes lulus) dan integrasi di `openjob_api` (21 tes lulus).




## Penyempurnaan alur pencarian dan lamaran — 27 Oktober 2026

- Mengganti kata kunci/lokasi lewat pencarian atas mempertahankan filter kategori, sistem kerja, tipe pekerjaan, dan pengalaman. Mengubah pencarian kembali ke halaman pertama.
- Profil perusahaan menampilkan lowongan aktif per 12 item dengan navigasi halaman. Diuji lewat browser pada perusahaan berisi 17 lowongan: 12 di halaman pertama dan 5 di halaman kedua.
- Login dan pendaftaran mempertahankan tujuan lowongan. Pelamar tanpa CV diarahkan ke upload dengan tujuan posisi tetap tersimpan; setelah CV tersedia muncul tombol “Lanjutkan lamaran”.
- Browser demo telah memverifikasi upload, kembali ke posisi semula, kirim lamaran, status “Terkirim”, serta tombol hapus CV yang dinonaktifkan setelah dokumen dipakai.
- Timeout pemeriksaan PDF kini menghasilkan respons 503 dan petunjuk mencoba kembali, bukan menyebut dokumen rusak. Batas waktu pemeriksaan tetap 5 detik dan file upload yang gagal dibersihkan.
- Pengujian menggunakan database sementara dan akun buatan. Docker, SMTP, dan data PostgreSQL asli tidak dipakai. Tahap berikutnya: dashboard yang lebih praktis dan keandalan email; pemulihan akun/verifikasi email masih belum tersedia.



## Dashboard yang lebih praktis — 27 Oktober 2026

- Dashboard pelamar menggunakan judul “Lamaran Saya”; dokumen, simpanan, perusahaan, dan pelamar masuk memakai judul yang langsung menjelaskan fungsinya.
- Tabel serta detail lamaran menampilkan tanggal/jam pembaruan terakhir dari updated_at, dengan created_at sebagai fallback. Waktu mengikuti zona waktu browser pengguna.
- Halaman perusahaan perekrut hanya mengambil data perusahaan. Halaman lowongan mengambil lowongan dan perusahaan untuk formulir edit. Halaman pelamar mengambil lowongan dan lamaran. Ringkasan masih mengambil seluruh data untuk hitungan.
- Filter posisi/status memakai kelas CSS yang sesuai Content Security Policy, serta menjadi satu kolom pada layar kecil.
- Diverifikasi melalui browser demo: ringkasan perekrut, filter status, waktu pembaruan tabel/detail, edit lowongan dengan pilihan perusahaan, halaman perusahaan, dan dashboard pelamar. Pemeriksaan sintaks JavaScript lulus; tidak ada error browser yang tercatat dalam sesi pemeriksaan.
- Backend/database tidak berubah pada tahap dashboard ini. Pagination server untuk daftar lamaran dan ringkasan hitungan khusus masih menjadi pekerjaan berikutnya.


## Pagination pelamar — 27 Oktober 2026

- Daftar pelamar perekrut dimuat 20 lamaran per halaman dari server. Filter posisi dan status berada di URL, dipertahankan saat pindah halaman/refresh, dan perubahan/reset filter kembali ke halaman pertama.
- GET /api/applications (serta /user/:userId dan /job/:jobId) menerima page (1..100000), limit (1..50, default 20), job_id, dan status. Status: pending, reviewing, interview, accepted, rejected, withdrawn. Parameter tidak valid menghasilkan 400.
- Respons data sekarang berisi applications, pagination {page,limit,total,pages}, dan summary {total,pending,active,accepted}. pagination.total mengikuti filter; summary menghitung semua lamaran dalam lingkup akun tanpa filter. Perekrut hanya melihat lamaran pada lowongannya; pelamar hanya melihat lamaran sendiri. Urutan memakai created_at lalu id agar timestamp yang sama tetap stabil.
- Ringkasan perekrut mengambil satu item beserta summary, sehingga total tidak lagi bergantung pada ukuran halaman. Ini perubahan kontrak daftar: pemakai integrasi yang membutuhkan semua record harus menelusuri pagination. /profile/applications masih memakai daftar pribadi lama.
- Browser demo terpisah dengan 25 lamaran buatan membuktikan: 20 item halaman pertama, filter gabungan 22 hasil, 2 item halaman kedua, batas tombol berikutnya, refresh mempertahankan filter, perubahan filter kembali halaman pertama, reset, serta ringkasan total 25/pending 22.
- 22 tes API/broker lulus, termasuk pagination tanpa duplikat, urutan stabil, batas parameter, ringkasan, dan isolasi antar akun. Sintaks frontend diperiksa; browser tidak mencatat error.
- Backend berubah: restart API/demo diperlukan. Tidak ada migrasi database baru untuk tahap ini. Restart demo menghapus data sementaranya. PostgreSQL asli belum diubah.
- Tahap keandalan email belum dikerjakan dalam tahap pagination ini.


## Perbaikan dashboard tidak terbuka di port 3100 — 27 Oktober 2026

Diagnosis dilakukan pada server nyata yang sedang melayani 3100: GET /api/applications mengembalikan hanya applications, tanpa pagination dan summary. Proses demo tersebut memuat versi backend lama sementara file frontend sudah diperbarui. Proses dev/demo/preview.cjs yang terverifikasi dihentikan dan demo dijalankan ulang dari checkout ini di port yang sama.

- Dashboard perekrut kini memeriksa ketersediaan kontrak summary/pagination sebelum merender. Respons versi lama menampilkan petunjuk restart yang jelas, bukan TypeError “reading total”.
- HTML memakai Cache-Control: no-store; aset memakai no-cache agar browser memvalidasi ulang hasil edit.
- Pesan server demo siap sekarang ditulis hanya pada event listening, sehingga kegagalan port tidak lebih dulu menampilkan pesan siap.
- Pengujian browser langsung pada 3100 membuktikan Ringkasan Rekrutmen, angka ringkasan, Pelamar Masuk, Lamaran Saya, dan pembatasan pelamar pada area perekrut berfungsi. Tidak ada error browser yang tercatat.
- Restart demo mereset akun/data sementara dan sesi; pengguna perlu memuat ulang halaman serta login kembali. Data PostgreSQL asli tidak dipakai.


## Keandalan notifikasi email — 28 Oktober 2026

- Mengirim status yang sama kini menghasilkan HTTP 200 dengan data.changed=false, tidak mengubah updated_at, dan tidak menambah event email. Perubahan status nyata menghasilkan data.changed=true; frontend menampilkan pesan yang sesuai.
- Migrasi 1793200000000_notification_retries.js menambah failure_count, next_attempt_at, failed_at, last_error, dan indeks jadwal pada kedua tabel outbox.
- SMTP gagal sementara dijadwalkan ulang setelah 5 detik lalu 30 detik. Setelah tiga kegagalan tercatat, event dipisahkan; penolakan permanen SMTP 5xx dipisahkan langsung. Batas ini berlaku pada percobaan yang tercatat, bukan jaminan exactly-once ketika proses crash.
- Antrean durable baru: openjob.application.created.failed dan openjob.application.status_changed.failed. Consumer memakai confirm channel, validasi event terhadap database, dan Message-ID status yang tetap. Pesan rusak tidak menghambat pesan berikutnya.
- Publisher hanya mengambil event yang sudah waktunya, belum diberi notifikasi, dan belum gagal permanen. Kesalahan migrasi/query tidak lagi ditelan diam-diam. Consumer/publisher memulihkan channel yang tertutup.
- 23 tes API/publisher/pipeline dan 12 tes consumer lulus (35 total). Tes pipeline menggunakan database sementara untuk memverifikasi retry yang bertahan setelah modul consumer dimuat ulang, batas kegagalan, pemulihan SMTP, deduplikasi, serta rollback ketika broker tidak mengonfirmasi.
- Uji Docker lokal melalui npm run test:notifications:live juga PASS: dua email buatan terverifikasi di Mailpit, retry pulih, pesan duplikat ditekan, batas tiga kegagalan diterapkan, pesan gagal/rusak dipisahkan. Antrean pengujian dibersihkan; PostgreSQL dan antrean aplikasi asli tidak dipakai.
- Penerapan ke database asli belum dilakukan. Hentikan API/publisher/consumer, backup data, jalankan migrasi di openjob_api, lalu jalankan ulang versi kode yang sama. Demo harus direstart untuk memuat backend dan migrasi terbaru; sesi/data demo akan direset.
- Semantik email tetap at-least-once: crash setelah SMTP menerima email tetapi sebelum commit database masih berpotensi menyebabkan email ganda. Message-ID tetap membantu penelusuran, bukan jaminan deduplikasi dari semua penyedia email.


## Lupa password — 28 Oktober 2026

- Tautan “Lupa password?” tersedia pada login. POST /api/password-resets menerima {email}, dengan HTTP 202 dan pesan yang sama untuk akun yang ada/tidak ada. Request dibatasi 10 per IP/15 menit, dan pengiriman per akun dijeda minimal satu menit. Respons sukses memiliki waktu minimum 250 ms untuk mengurangi perbedaan waktu respons.
- Email reset berlaku 30 menit sejak permintaan. Token memiliki ID acak dan komponen HMAC-SHA256 dari PASSWORD_RESET_KEY; hanya SHA256 token yang disimpan. Broker membawa ID event, bukan token mentah. Consumer merekonstruksi token dan memeriksa hash-nya sebelum mengirim.
- POST /api/password-resets/confirm menerima {token,password}. Token hanya sekali pakai; dua permintaan bersamaan tidak bisa sama-sama berhasil. Reset mengubah hash password, menghapus semua auth_sessions, dan membatalkan permintaan reset lain dalam transaksi. Password mengikuti aturan minimal 8 karakter/maksimal 72 byte. Konfirmasi dibatasi 20 per IP/15 menit.
- Permintaan baru membatalkan tautan sebelumnya. Perubahan email/password melalui profil juga membatalkan token reset. Token kedaluwarsa, dipakai, atau dibatalkan tidak dikirim lagi oleh consumer.
- Queue: openjob.account.password_reset dan openjob.account.password_reset.failed, dengan retry yang sama seperti notifikasi lain. Token dari fragmen URL disimpan di memori halaman lalu dihapus dari address bar; jika halaman reset direfresh, buka ulang tautan email.
- API dan consumer memerlukan PASSWORD_RESET_KEY yang SAMA, acak minimal 32 byte, serta WEB_BASE_URL yang SAMA (origin HTTPS tanpa path/query/fragment; HTTP hanya untuk localhost). Jangan menyalin secret contoh. File .env asli tidak diubah.
- Migrasi baru: 1793300000000_password_resets.js. Versi asli memerlukan migrasi dan restart API/publisher/consumer bersama. PostgreSQL asli belum dimigrasikan.
- Batas rate limit saat ini tersimpan di proses; instalasi beberapa instance memerlukan limiter bersama. Email tetap at-least-once pada kasus crash setelah SMTP menerima pesan sebelum commit.

### Mencoba email reset pada demo lokal

1. Pastikan Docker RabbitMQ/Mailpit tersedia sesuai infra/docker/compose.dev.yml. Mode demo email hanya perlu SMTP Mailpit pada 1025 dan inbox 8025; pengiriman reset demo tidak memakai antrean aplikasi asli.
2. Hentikan demo lama di terminal dengan Ctrl+C. Jalankan Buka-Demo-Email.cmd dari folder utama, atau npm run demo:mail dari openjob_api. Jangan menjalankan dua demo pada port 3100 sekaligus.
3. Buka http://127.0.0.1:3100/#/login → Lupa password? → isi pelamar@example.com atau perekrut@example.com.
4. Buka http://127.0.0.1:8025, pilih email reset paling baru, lalu ikuti tautannya. Setelah password diganti, masuk dengan password baru.
5. Restart demo menghapus semua perubahan dan mengembalikan akun contoh. Buka-Demo.cmd biasa tetap menonaktifkan email; permintaan reset di mode itu memberi pesan bahwa email demo belum tersedia.

Mode demo email memakai secret acak per proses, database serta file sementara, dan SMTP yang dibatasi ke 127.0.0.1:1025. Tidak memakai password/email produksi. Kedua folder API dan consumer harus memiliki dependency yang terpasang.

Pengujian: 24 tes API/publisher/pipeline/reset dan 12 tes consumer (36 total), ditambah uji layanan RabbitMQ/Mailpit lokal dengan tiga email contoh. Uji tersebut mencakup permintaan reset, link dari isi email, konfirmasi sekali pakai, login password baru, dan penolakan refresh token sesi lama. Browser memverifikasi halaman permintaan, pesan generik, penerimaan email, formulir reset, dan pembersihan token dari URL; konfirmasi password diuji melalui HTTP otomatis.


## Verifikasi email

- Akun baru boleh login, menyiapkan profil/CV, dan membuat perusahaan atau draft lowongan sebelum verifikasi. Melamar, menerbitkan lowongan, dan membuka kembali lowongan memerlukan alamat email terverifikasi. Pemeriksaan dilakukan di server.
- Pendaftaran menjadwalkan email verifikasi jika layanan email tersedia. Halaman #/verify-email menyediakan kirim ulang. Tautan berlaku 24 jam, sekali pakai; kirim ulang membatalkan tautan sebelumnya. Jeda pengiriman minimal satu menit, maksimal 20 permintaan per pengguna/15 menit. Konfirmasi dibatasi 20 per IP/15 menit.
- Perubahan alamat email menghapus status verifikasi dan membatalkan tautan lama. Alamat baru perlu diverifikasi. Akun contoh demo terverifikasi; akun baru tetap memerlukan verifikasi.
- Migrasi 1793400000000_email_verification.js menambahkan email_verified_at dan email_verification_requests. Akun lama pada database asli tidak otomatis dianggap terverifikasi; lowongan dan riwayatnya tetap tersimpan.
- Antrean openjob.account.email_verification membawa ID permintaan saja; kegagalan dipisahkan ke openjob.account.email_verification.failed. API dan consumer memakai PASSWORD_RESET_KEY dan WEB_BASE_URL yang sama seperti reset password, dengan tujuan HMAC berbeda agar token kedua fitur tidak saling dapat dipakai.
- Demo email: jalankan Buka-Demo-Email.cmd, daftar akun buatan di port 3100, buka email terbaru di Mailpit port 8025, lalu konfirmasi tautannya. Buka-Demo.cmd biasa menonaktifkan email. Restart menghapus data sementara.
- PostgreSQL asli belum dimigrasikan. Penerapan asli memerlukan migrasi dan restart API/publisher/consumer dengan versi yang sama. Jangan mencampur proses backend lama dengan frontend baru.

Validasi lanjutan 31 Oktober 2026: 25 tes API dan 12 tes consumer lulus. Uji RabbitMQ/Mailpit lokal PASS untuk empat email buatan, termasuk konfirmasi verifikasi dan reset password, retry, deduplikasi normal, serta pemisahan pesan gagal/rusak. Browser demo port 3100 membuktikan akun baru dapat masuk sebelum verifikasi, email diterima di Mailpit, dan konfirmasi menampilkan status berhasil. Semua memakai data sementara; database asli tidak dimigrasikan.

## Cache Redis — 11 November 2026

Enam endpoint memakai Redis kembali, dengan header `X-Data-Source: cache` atau `database`: `GET /companies/:id`, `GET /users/:id`, `GET /applications/:id`, `GET /applications/user/:userId`, `GET /applications/job/:jobId` (termasuk `GET /applications`), dan `GET /bookmarks`. Berlaku sama untuk awalan `/api`.

- Data pribadi disimpan per akun, sehingga satu akun tidak pernah menerima cache akun lain. Pemeriksaan sesi, peran, dan kepemilikan tetap dijalankan sebelum cache dibaca.
- Setiap akun dan perusahaan mempunyai versi cache (`src/cacheScope.js`). Perubahan menghapus versi itu, sehingga semua halaman dan filter ikut tidak terpakai. Masa simpan tetap satu jam.
- Invalidasi mencakup data gabungan: perubahan lowongan atau perusahaan menyegarkan cache pemilik, pelamar, dan penyimpan bookmark; perubahan profil atau verifikasi email menyegarkan cache akun itu dan perekrut yang menerima lamarannya. Gaji yang disembunyikan langsung hilang dari bookmark.
- Redis hanya optimasi. Jika Redis mati atau tidak menjawab dalam 500 ms, cache dilewati selama 10 detik dan data diambil dari PostgreSQL. Penghapusan yang belum sampai ke Redis dicatat di memori proses dan kuncinya tidak dilayani dari cache sampai berhasil dihapus; catatan ini hilang jika proses API direstart saat Redis mati.
- `GET /profile/*`, daftar lowongan, dan dashboard perekrut tetap membaca PostgreSQL langsung.

Pengujian: `npm run test:cache` (PGlite dan cache memori) mencakup miss, hit, invalidasi, isolasi antar akun, dan kegagalan cache. Pengujian terhadap layanan Redis sungguhan dan collection Postman belum dijalankan pada perubahan ini.

## Perbaikan alur frontend — 11 November 2026

- Perekrut baru melihat tiga langkah awal (verifikasi email, profil perusahaan, lowongan pertama) sebagai ganti deretan angka nol dan tombol yang mati. Langkah itu hilang setelah lowongan pertama terpasang.
- Tombol "Pasang Lowongan" selalu bisa diklik. Tanpa verifikasi muncul penjelasan; tanpa perusahaan, form perusahaan terbuka lalu berlanjut ke form lowongan.
- Pemberitahuan verifikasi memakai kalimat sesuai peran. Pada demo tanpa Mailpit, pemberitahuan menjelaskan bahwa akun baru tidak bisa diverifikasi dan menyarankan akun contoh.
- Kolom gaji memakai pemisah ribuan, menampilkan rentang yang terbaca, dan memperingatkan angka yang janggal.
- Semua kolom password punya tombol tampilkan/sembunyikan dan peringatan Caps Lock.
- Font Inter disertakan di `openjob_web/assets/fonts` (lisensi OFL) sehingga tampilan sama di semua perangkat; teks sekunder dibuat lebih gelap dan kartu statistik lebih ringkas.

Pengujian: `npm run test:ui` dari folder utama menjalankan `openjob_web/tests/ui.test.cjs` terhadap server demo dalam memori. Pemeriksaan visual di browser baru dilakukan pada halaman daftar dan ringkasan perekrut.

## Fitur tambahan — 11 November 2026

- **Umur lowongan.** Kartu dan detail menampilkan waktu sejak publikasi; lowongan di bawah tiga hari diberi tanda "Baru".
- **Pencarian.** `GET /jobs` menerima `posted=1|7|30` (hari), `min_salary`, dan `sort=newest|salary`. Lowongan bergaji tersembunyi tidak cocok dengan `min_salary` dan selalu berada di akhir urutan gaji, agar nominalnya tidak bisa ditebak.
- **Jumlah pelamar.** `GET /jobs/:id` menyertakan `applicant_count` (tanpa lamaran yang ditarik). Tampilan membulatkan jumlah di bawah lima; API tetap mengirim angka persisnya.
- **Riwayat tahap lamaran.** `GET /applications/:id` menyertakan `history`, disusun dari waktu lamaran dikirim, baris `application_status_outbox`, dan waktu penarikan.
- **Logo perusahaan.** Migrasi `1793500000000_company_logos.js` menambah `companies.logo_updated_at` dan tabel `company_logos` (gambar disimpan sebagai `bytea`). `PUT` dan `DELETE /companies/:id/logo` hanya untuk pemilik; `GET /companies/:id/logo` publik. Hanya PNG, JPG, dan WebP hingga 512 KB, dikenali dari isi berkas. Gambar tidak diproses ulang, jadi ukuran piksel tidak dibatasi.
- **Halaman lowongan.** Form pasang/edit lowongan pindah dari dialog ke `#/employer/jobs/new` dan `#/employer/jobs/:id/edit`, dengan pratinjau kartu yang mengikuti isian.

Database yang sudah ada perlu `npm run migrate` untuk fitur logo. Pengujian: `tests/features.integration.cjs` dan `npm run test:ui`, keduanya memakai PGlite; penyimpanan `bytea` belum diuji pada PostgreSQL sungguhan.

## Mode Vercel — 14 November 2026

- `api/index.js` menyusun API dan fungsi kirim email consumer dalam satu fungsi tanpa RabbitMQ dan Redis. Email dikirim setelah respons lewat `waitUntil`, dengan tabel outbox dan aturan retry yang sama. Mode ini kemudian dihapus karena deploy diarahkan ke AWS.
- `OPENJOB_DOCUMENT_STORAGE=database` menyimpan CV di tabel `document_files` (migrasi `1793600000000_document_files.js`). Bawaannya tetap folder.
- `DATABASE_URL` (opsional) didukung oleh API dan consumer; tanpa itu tetap memakai variabel `PG*`.
- `OPENJOB_PUBLIC_DEMO=1` mengunci email dan password akun contoh serta menampilkan banner demo.
- Pendaftaran dibatasi 10 kali per 15 menit per IP di semua mode.
- Data contoh dipindah ke `openjob_api/dev/demoSeed.cjs` agar bisa dipakai saat build tanpa PGlite.

## Keamanan dan moderasi — 21 November 2026

- **Aturan kata kunci.** Hanya frasa penyangkalan ("tidak dipungut biaya", "gratis biaya pelatihan") yang diabaikan; sisa kalimat tetap diperiksa, jadi "tanpa biaya pendaftaran, cukup setor deposit" tetap Bahaya. Teks yang dikirim ke Gemini tidak bisa lagi menutup tag datanya.
- **Email.** Verifikasi email perusahaan butuh akun terverifikasi dan dibatasi 5 kali per 24 jam. Nama perusahaan dan nama akun tidak lagi dimasukkan ke email verifikasi dan reset password.
- **Bukti penipuan.** Lowongan berlabel Bahaya atau yang pernah dilaporkan tidak bisa dihapus, hanya ditutup. Lowongan berlabel Bahaya tidak menerima lamaran. Saat perusahaan masuk atau keluar dari label Bahaya, lowongan aktifnya dinilai ulang. Melapor butuh akun terverifikasi.
- **Admin.** `ADMIN_EMAILS` menentukan akun admin. Admin bisa menurunkan dan memulihkan lowongan (`PUT /api/jobs/:id/moderation`, migrasi `1794400000000_job_moderation.js`).
- **Batas.** Login hanya menghitung percobaan gagal, per IP dan email serta per IP. `TRUST_PROXY` membuat batas ini memakai IP pengunjung di belakang proxy. CV dibatasi 10 per akun dan 20 unggahan per jam. Nama file CV non-ASCII tersimpan utuh.
- **Lainnya.** Server tidak menyala dengan secret lemah. Jalur API lama tanpa `/api` dihapus. Nama kategori maksimal 100 karakter. Di kartu lowongan, label hasil pemeriksaan hanya tampil untuk Bahaya dan Sedang.

Database yang sudah ada perlu `npm run migrate`.

## Tampilan baru — 21 November 2026

Mengikuti desain Figma "OpenJob — Redesign" (gabungan gaya profesional dan segar).

- **Gaya dasar.** Warna toska untuk aksi, mint untuk latar, dan pasir untuk sorotan. Font Nunito Sans (OFL) disajikan dari server sendiri; font Inter dan Plus Jakarta Sans dihapus. Tombol dan label berbentuk pil, kartu bersudut 16. Logo daun, navigasi menyatu dengan latar, footer hijau tua.
- **Beranda.** Judul baru, kolom cari pil, saring cepat (tanpa pengalaman, kerja dari rumah, paruh waktu, magang), papan tiga rambu pemeriksaan, bidang pekerjaan sebagai chip dengan jumlah lowongan, kartu lowongan dengan tombol Lamar, dan penjelasan tiga lapis pemeriksaan.
- **Cari lowongan.** Satu lowongan per baris. Filter pilihan langsung diterapkan saat diklik. Filter aktif tampil sebagai chip yang bisa dihapus satu per satu, dan nomor halaman ditampilkan.
- **Kartu lowongan.** Lowongan tanpa tanda bahaya diberi label "Diperiksa", bukan "Aman", karena pemeriksaan bukan jaminan. Lowongan Bahaya berlatar merah muda dan bertuliskan "Tidak bisa dilamar". Perusahaan dengan email resmi terverifikasi ditandai "Terverifikasi".
- **Halaman lain.** Masuk, dasbor, detail, dan dialog memakai warna dan bentuk baru dengan susunan yang sama.

Bagian desain yang belum didukung API sengaja tidak ditampilkan: filter hasil pemeriksaan, filter pendidikan, filter "gaji ditampilkan", dan jumlah lowongan bodong per minggu.

## Profil pelamar — 21 November 2026

- **Isi profil.** Judul singkat, tentang saya, kota, level pengalaman, pendidikan terakhir, keahlian, tautan (hanya `https://`), riwayat kerja, dan preferensi kerja, dengan indikator kelengkapan.
- **Privasi.** Profil hanya terlihat oleh perekrut yang lowongannya dilamar. Gaji harapan dan preferensi kerja tidak pernah dikirim ke perekrut. Nomor HP dan foto sengaja tidak disediakan.
- **Cache.** Mengubah profil atau riwayat kerja langsung membuang cache detail lamaran milik perekrut terkait.
- **Data demo.** Akun contoh pelamar dan 30 pelamar contoh punya profil yang diambil dari isi CV contohnya.

Database yang sudah ada perlu `npm run migrate` (migrasi `1794500000000_applicant_profiles.js`).

## Bersih-bersih hasil audit — 21 November 2026

- **Kode sisa yang dihapus.** Mode demo publik (`OPENJOB_PUBLIC_DEMO`), mode pengujian lokal dengan Mailpit (`OPENJOB_LOCAL_QA`, `OPENJOB_DEMO_MAIL`), dan pengecekan fitur `passwordReset`/`emailVerification` yang selalu aktif.
- **Endpoint dobel yang dihapus.** `GET /api/users/:id`, `GET /api/profile/bookmarks`, `GET /api/applications/user/:userId`, `GET /api/applications/job/:jobId`, `GET /api/jobs/category/:categoryId`, `GET /api/jobs/:jobId/bookmark/:id`, dan `GET /api/categories/:id`. Datanya tetap tersedia lewat endpoint lain. `DELETE /api/companies/:id` juga dihapus supaya bukti lowongan perusahaan tidak bisa hilang.
- **File digabung.** `dev/demoSeed.cjs` masuk ke `dev/sandbox.cjs`, `middlewares/validate.js` ke `routes/categories.js`, `bookmarkQuery.js` ke `routes/bookmarks.js`, dan `docs/MENJALANKAN-OPENJOB.md` ke `README.md`. `documentCleanup.js` memakai lokasi folder dari `documentStore.js`.
- **Perbaikan.** Lowongan tersimpan kini membawa label risiko, jadi lowongan Bahaya di halaman Tersimpan tidak lagi menampilkan tombol Lamar.
- **Dokumentasi.** Panduan email memakai Brevo, jumlah endpoint cache diperbarui menjadi empat, dan teks yang sudah tidak berlaku dibetulkan.

## Perbaikan hasil critique desain — 24 November 2026

Critique pertama memberi skor 24/40 (Acceptable). Perbaikannya:

- **Tampilan HP.** Halaman cari tidak lagi melebar ke samping, kolom kota kembali tampil, dan target sentuh minimal 44px. Menu dasbor yang bisa digeser diberi tanda pudar di tepi kanan.
- **Detail lowongan.** Hasil pemeriksaan tampil sebelum rincian lowongan. Di HP tombol lamar menempel di bawah layar. Lowongan Bahaya menampilkan panel penjelasan, tanpa ajakan melamar, jumlah pelamar, atau tombol simpan.
- **Satu bahasa rambu.** Label risiko di semua tempat: Tidak ada tanda bahaya, Perlu diperjelas, dan Bahaya. Label memakai ikon rambu yang sama dengan papan di beranda (Bahaya merah solid) dan awalan "Hasil pemeriksaan" untuk pembaca layar. Arti rambu tampil di atas hasil pencarian, dan papan rambu kini tampil juga di HP.
- **Saran keamanan.** Tiga poin berukuran 15px, bukan cetak kecil, dan satu pengingat di dialog Kirim lamaran.
- **Bahasa.** Pilihan filter berbahasa Indonesia, huruf kapital diseragamkan, dan pesan validasi formulir berbahasa Indonesia.
- **Keadaan khusus.** Lowongan yang sudah tidak ada menampilkan "Lowongan ini sudah tidak tersedia" dengan tautan ke pencarian. Halaman kosong memakai ikon sesuai isinya. Status lamaran yang terkirim tampil di halaman lowongan. Toast muncul di atas layar.
- **Admin.** Menu admin hanya berisi Laporan lowongan, Kategori lowongan, dan Profil saya, dan admin langsung masuk ke Laporan.
- **Kontras.** Warna inisial perusahaan dan pil status Ditolak/Ditutup dinaikkan ke minimal 4,5:1.
- **Lowongan Perlu diperjelas.** Ajakan "jadilah pelamar pertama" disembunyikan, bar lamar di HP diberi rambu "Baca catatan dulu", dan dialog Kirim lamaran mengulang catatannya serta meminta pelamar mencentang bahwa ia sudah mengecek situs atau email resmi perusahaan.
- **Lowongan Bahaya.** Panel samping memberi tautan "Cari lowongan serupa" dan langkah bila sudah terlanjur dihubungi atau transfer. Pil "Aktif" disembunyikan, dan saran di kotak merah memakai poin netral.
- **Profil pelamar.** CV ikut dihitung dalam kelengkapan profil, dengan tautan "Unggah CV" bila belum ada.
- **Lainnya.** Pesan error login hilang begitu isian diperbaiki, dan label tombol simpan di kartu sesuai keadaannya.
- **Data demo.** Perusahaan fiktif "Kilat Karier (contoh)" dengan satu lowongan Bahaya dan dua Perlu diperjelas. Labelnya tetap dihasilkan aturan pemeriksaan yang sama.

Critique ulang setelah perbaikan putaran pertama memberi skor 27/40; perbaikan putaran kedua menjawab tiga temuan P1 dari critique itu, kecuali antrean lowongan yang ditandai otomatis untuk admin (butuh endpoint baru).

## Antrean admin "Ditandai otomatis" — 2 Desember 2026

- Menu admin baru **Ditandai otomatis**, berisi lowongan tayang berlabel Bahaya atau Perlu diperjelas dari pemeriksaan otomatis. Bahaya di atas, jumlahnya tampil di menu.
- Tombol **Sudah ditinjau** mengeluarkan lowongan dari antrean tanpa mengubah labelnya. Lowongan kembali ke antrean bila diperiksa ulang dan labelnya masih sama.
- Endpoint baru `GET /api/jobs/flagged` dan `PUT /api/jobs/:id/risk-review`, khusus admin.

Database yang sudah ada perlu `npm run migrate` (migrasi `1794600000000_job_risk_review.js`, menambah dua kolom di tabel `jobs`).

## Open to Work — 2 Desember 2026

- Panel **Open to Work** di Profil Saya: status dan tanggal berakhir, tombol Aktifkan, Perpanjang 90 hari, dan Matikan, daftar yang terlihat dan yang tidak pernah terlihat, serta pratinjau profil seperti yang akan dilihat perusahaan.
- Syarat: judul singkat, kota, level pengalaman, dan minimal satu keahlian. Aktif 90 hari lalu mati otomatis; mati juga bila syaratnya dihapus.
- Nama tampil sebagai nama depan dan inisial nama belakang. Email, CV, gaji harapan, dan preferensi tidak pernah terlihat.
- Endpoint baru `PUT /api/profile/open-to-work` dan `GET /api/profile/open-to-work/preview`, khusus pelamar.
- Tombol berbentuk tautan tidak lagi memakai latar abu-abu bawaan browser.

Database yang sudah ada perlu `npm run migrate` (migrasi `1794700000000_open_to_work.js`, menambah kolom `open_to_work_until` di tabel `applicant_profiles`).

## Rekomendasi lowongan — 2 Desember 2026

- Menu pelamar baru **Rekomendasi**: maksimal 10 lowongan yang cocok dengan keahlian, level, lokasi, gaji harapan, dan preferensi di profil, dengan tiga alasan terkuat dalam satu kalimat.
- Skor berbasis aturan (`src/recommend.js`), tanpa AI dan tanpa mengirim profil ke luar. Lowongan berlabel, dari perusahaan berlabel, tutup, diturunkan, atau sudah dilamar tidak direkomendasikan. Lowongan dua tingkat di atas level pelamar juga tidak.
- Gaji yang disembunyikan perekrut tidak ikut dihitung.
- Endpoint baru `GET /api/jobs/recommended`, khusus pelamar. Tidak ada migrasi database.

## Cari kandidat, undangan, dan shortlist — 2 Desember 2026

- Menu perekrut baru **Cari kandidat** dan **Shortlist**, khusus perusahaan dengan email resmi terverifikasi dan tanpa tanda bahaya. Hanya pelamar Open to Work yang tampil, sebagai kartu kandidat tanpa nama lengkap, email, CV, gaji, dan preferensi.
- Filter keahlian, kota, level, dan pencocokan dengan lowongan sendiri yang hanya memakai data publik kandidat.
- **Undangan melamar**: pesan tanpa tautan atau nomor kontak dan diperiksa aturan penipuan, satu per kandidat per lowongan, maksimal 20 per hari. Menu pelamar baru **Undangan** dengan jumlah belum dibaca. Melamar lowongannya mengubah status undangan menjadi "Sudah melamar".
- **Shortlist** dengan catatan pribadi perusahaan; kandidat yang mematikan Open to Work disembunyikan isinya.
- Data demo: Orbit Labs (perusahaan akun perekrut demo) kini terverifikasi, dua dari tiga pelamar contoh Open to Work, dan pelamar demo punya satu undangan.

Database yang sudah ada perlu `npm run migrate` (migrasi `1794800000000_candidate_search.js`: kolom `applicant_profiles.candidate_id`, tabel `candidate_invitations` dan `candidate_shortlists`).

## Pemeriksaan sebelum terbit, email undangan, dan perbaikan kecil — 2 Desember 2026

- **Pemeriksaan sebelum terbit**: panel di form lowongan menunjukkan label dan kalimat pemicunya saat perekrut mengetik. Endpoint baru `POST /api/jobs/risk-preview` (khusus perekrut, tanpa Gemini). `rules()` kini juga mengembalikan potongan kalimat asli (`matches`).
- **Email undangan melamar** lewat outbox dan antrean `openjob.candidate.invited`. Undangan yang sudah dijawab tidak dikirimi email.
- **Filter "Hanya tampilkan lowongan tanpa tanda bahaya"** di pencarian (`hide_flagged=1`).
- Timeline lamaran: perubahan dengan waktu yang sama diurutkan menurut tahap.
- Tautan header, logo, dan footer setinggi 44px di HP.
- Mode gelap dan feed portofolio dicoret dari rencana.

Database yang sudah ada perlu `npm run migrate` (migrasi `1794900000000_invitation_outbox.js`). Consumer perlu dijalankan ulang supaya mendengarkan antrean baru.

## Persiapan deploy — 2 Desember 2026

- Folder `deploy/`: Dockerfile API (sekaligus website dan migrasi) dan consumer, `docker-compose.yml` (PostgreSQL 16, RabbitMQ 4, Redis 7, API, consumer, Caddy), `Caddyfile` untuk HTTPS otomatis, `.env.example` khusus server, `backup.sh` dan `restore.sh`, serta panduan `DEPLOY.md`.
- Susunan target tanpa biaya: AWS EC2 `t4g.small` dari kredit Free plan, alamat DuckDNS, email lewat Gmail App Password. CV disimpan di database (`OPENJOB_DOCUMENT_STORAGE=database`), migrasi berjalan otomatis setiap tumpukan dinyalakan, dan hanya port 80/443 yang terbuka.
- `.dockerignore` di folder utama; `deploy/.env` dan `deploy/backups/` diabaikan git.
- Tidak ada perubahan kode aplikasi atau migrasi database.

## Perbaikan keamanan dari pemindaian Claude Security — 3 Desember 2026

Pemindaian 2 Desember 2026 (commit `2f9df18`) menemukan 17 celah. Semua ditutup kecuali satu yang diterima sebagai risiko. Setiap perbaikan diawali tes yang membuktikan celahnya.

- **Login dan CV** (F4, F5, F8, F9, F11): percobaan login dan unggahan dihitung sebelum menunggu database, pembatas percobaan dipindah ke `src/rateLimiter.js` dengan ukuran terbatas, login tidak memegang koneksi saat memeriksa password, unggah CV butuh email terverifikasi, dan ada batas total penyimpanan CV.
- **Laporan** (F2, F3, F6): perusahaan dinilai dari jumlah pelapor berbeda, dan admin bisa menolak laporan (tombol "Tolak laporan").
- **Gemini** (F10, F12, F14, F15): hasil untuk isi yang sama dipakai ulang, ada batas per lowongan/perusahaan dan per situs, label Gemini tidak bisa dihapus dengan menghabiskan jatah, dan label aturan dihitung langsung saat lowongan disimpan.
- **Email, undangan, admin** (F7, F13, F16, F17): batas email verifikasi per akun, batas undangan yang tidak pulih saat lowongan dihapus, judul dan nama perusahaan tanpa tautan dan selalu satu baris di email, serta verifikasi email admin harus oleh akunnya sendiri.
- **Diterima sebagai risiko** (F1): halaman daftar tetap memberi tahu bila email sudah terdaftar; detailnya di [WEBSITE.md](WEBSITE.md#batas-pemakaian-dan-keamanan).

Perubahan perilaku: pelamar perlu memverifikasi email sebelum mengunggah CV.

Database yang sudah ada perlu `npm run migrate` (migrasi `1795000000000_report_dismissal.js` dan `1795100000000_invitation_log.js`). Di server, service `migrate` menjalankannya otomatis. Variabel baru yang opsional: `OPENJOB_DOCUMENT_TOTAL_LIMIT_BYTES` dan `OPENJOB_AI_PER_HOUR`.

Pengujian: 78 tes API, 13 tes consumer, dan seluruh tes UI lulus.
