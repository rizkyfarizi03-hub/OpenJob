# OpenJob

Platform lowongan kerja dengan dua peran: pelamar mencari lowongan dan melamar dengan CV, perekrut memasang lowongan dan mengelola proses seleksi. Proyek ini berawal dari submission kelas Belajar Fundamental Back-End dengan JavaScript (Dicoding), lalu dikembangkan menjadi website lengkap.

## Fitur

**Pelamar**

- Mencari lowongan dengan filter judul, kota, kategori, tipe, sistem kerja, dan pengalaman.
- Menyimpan lowongan (bookmark) dan mengelola CV berformat PDF.
- Melamar dengan CV dan pesan, memantau status, dan menarik lamaran.

**Perekrut**

- Mengelola profil perusahaan dan lowongan (buat, ubah, buka, tutup).
- Melihat pelamar, mengunduh CV yang berhak diakses, dan mengubah tahap seleksi.

**Akun**

- Registrasi, login dengan sesi yang bisa dicabut, verifikasi email, dan lupa password.
- Email notifikasi untuk lamaran baru dan perubahan status.

## Arsitektur

```text
Browser ──► openjob_api (Express) ──► PostgreSQL
                │   │                     ▲
                │   └──► Redis (cache)    │
                ▼                         │
            RabbitMQ ──► openjob_consumer ┘──► SMTP
```

| Folder | Peran |
| --- | --- |
| `openjob_api` | REST API, publisher RabbitMQ, dan penyaji frontend |
| `openjob_consumer` | Worker terpisah yang mengirim email dari antrean |
| `openjob_web` | Frontend HTML, CSS, dan JavaScript tanpa proses build |
| `docs/` | Panduan menjalankan, gambaran fitur, dan riwayat perubahan |

API dan consumer adalah dua aplikasi Node.js independen. Keduanya tidak saling mengimpor kode dan hanya berbagi database serta broker.

Beberapa keputusan teknis:

- **Transactional outbox.** Lamaran dan catatan notifikasinya disimpan dalam satu transaksi, lalu publisher mengirimkannya ke RabbitMQ. Lamaran tidak hilang ketika broker sedang mati.
- **Pengiriman at-least-once.** Consumer memakai acknowledgment, mencoba ulang hingga tiga kali, dan memisahkan pesan gagal ke antrean tersendiri. Email ganda masih mungkin terjadi pada kegagalan tertentu.
- **Cache per akun.** Empat endpoint memakai Redis dengan header `X-Data-Source`. Data pribadi di-cache per akun dan dihapus saat data terkait berubah. Tanpa Redis, API tetap melayani dari PostgreSQL.
- **Riwayat dijaga di database.** Lamaran ganda dicegah lewat trigger, dan lowongan yang sudah punya lamaran hanya bisa ditutup, tidak dihapus.
- **Akses dokumen terbatas.** CV hanya bisa dibuka pemiliknya dan perekrut yang menerima lamaran terkait.

## Teknologi

Node.js 20+, Express 5, PostgreSQL, node-pg-migrate, Redis, RabbitMQ (amqplib), Nodemailer, JWT, Joi, Multer, dan pdf-lib. Pengujian memakai `node:test` dan PGlite.

## Mencoba secara lokal

Cara tercepat tidak membutuhkan PostgreSQL, Redis, atau RabbitMQ:

```powershell
cd openjob_api
npm ci
cd ..
npm run demo
```

Buka http://127.0.0.1:3100 lalu masuk dengan akun contoh:

| Peran | Email | Password |
| --- | --- | --- |
| Pelamar | pelamar@example.com | DemoOpenJob123! |
| Perekrut | perekrut@example.com | DemoOpenJob123! |
| Admin | admin@example.com | DemoOpenJob123! |

Data contoh berisi 26 perusahaan fiktif, sekitar 90 lowongan, dan 30 pelamar fiktif dengan CV serta lamaran di berbagai tahap. Isinya ada di `openjob_api/src/demo`. Data demo disimpan di memori dan hilang ketika proses berhenti.

## Menjalankan dengan layanan asli

Mode ini memakai PostgreSQL, RabbitMQ, Redis, dan SMTP sungguhan. API (`openjob_api/src/server.js`) dan consumer (`openjob_consumer/src/consumer.js`) dijalankan sebagai dua proses terpisah. Mode ini tidak membuat akun atau lowongan contoh; kategori bawaan disiapkan oleh migrasi. Port 5432 adalah PostgreSQL, bukan website.

### Persiapan

1. Pasang dependency dengan `npm ci` pada masing-masing folder API dan consumer.
2. Jika `.env` belum ada, buat dari `.env.example` pada masing-masing folder. Jangan menimpa `.env` yang sudah berisi pengaturan.
3. Isi koneksi PostgreSQL: `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`. Kedua aplikasi harus menunjuk database yang sama. Untuk instalasi pertama gunakan database kosong khusus, bukan database asli yang berisi data.
4. Pada API, tentukan `HOST` / `PORT` dan dua secret acak berbeda `ACCESS_TOKEN_KEY` / `REFRESH_TOKEN_KEY`. Tentukan direktori CV persisten melalui `OPENJOB_UPLOAD_DIRECTORY` (disarankan path absolut). Jika kosong, lokasi bawaan adalah `openjob_api/uploads/documents`.
5. Pada kedua aplikasi, isi `PASSWORD_RESET_KEY` acak minimal 32 byte yang SAMA dan `WEB_BASE_URL` yang SAMA. Contoh lokal: `http://127.0.0.1:3000`. Ini menentukan tautan verifikasi/reset di email. Pada server publik gunakan origin HTTPS, tanpa path tambahan.
6. Hubungkan keduanya ke RabbitMQ yang sama. Jika memakai `RABBITMQ_QUEUE_PREFIX`, nilainya wajib sama di API dan consumer. Awalan bawaan `openjob` mempertahankan nama antrean lama. Lingkungan terpisah harus memakai awalan berbeda atau broker/vhost terpisah agar pesan tidak diproses consumer lingkungan lain.
7. Pada API, isi `ADMIN_EMAILS` dengan email admin (dipisah koma). Akun dengan email itu menjadi admin setelah emailnya terverifikasi. Bila API berada di belakang nginx atau load balancer, isi `TRUST_PROXY` dengan jumlah proxy (biasanya `1`) supaya batas percobaan login memakai IP pengunjung. Server menolak menyala bila `ACCESS_TOKEN_KEY` / `REFRESH_TOKEN_KEY` kosong, kurang dari 32 karakter, sama, atau masih berisi contoh.
8. Pada consumer, isi SMTP melalui `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, dan opsional `MAIL_FROM`. Untuk Brevo: host `smtp-relay.brevo.com`, port `587`, login dan SMTP key dari dashboard Brevo, dan `MAIL_FROM` berisi pengirim yang sudah diverifikasi di Brevo.

RabbitMQ, Redis, dan server SMTP disiapkan sendiri (terpasang lokal atau layanan cloud); project ini tidak lagi menyertakan konfigurasi Docker. Redis dipakai sebagai cache untuk detail perusahaan, detail dan daftar lamaran, serta lowongan tersimpan; sumber data terlihat pada header `X-Data-Source` (`cache` atau `database`). Cache hanya optimasi: jika Redis mati atau lambat, API tetap melayani dari PostgreSQL, sehingga keberhasilan website saja bukan bukti Redis aktif.

### Migrasi dan menjalankan

Migrasi tidak otomatis berjalan saat `npm start`. Pastikan `PGDATABASE` sudah benar sebelum memulai. Jika database sudah berisi data, siapkan backup dan rencana pemulihan dahulu. Jangan menjalankan migrasi versi baru sementara API/consumer versi lama masih melayani pengguna.

Terminal API, dari `openjob_api`:

```powershell
npm run migrate
npm start
```

Terminal consumer, dari `openjob_consumer`:

```powershell
npm start
```

Buka alamat API, misalnya `http://127.0.0.1:3000/`: halaman website dilayani oleh API. Frontend tidak memerlukan server terpisah. `GET /api/health` memberi informasi mode/fitur, tetapi bukan pemeriksaan lengkap kesiapan semua layanan. Publisher notifikasi sudah berjalan bersama API; jangan menyalakan publisher tambahan untuk instalasi biasa.

Daftar akun pelamar/perekrut lewat website, verifikasi email, lalu coba alur yang sesuai. Di aplikasi biasa tidak ada password atau akun demo bawaan. Jalankan kembali kedua proses setelah kode atau konfigurasi berubah.

## Deploy ke server

Folder [`deploy/`](deploy/) berisi semua yang dibutuhkan untuk menjalankan OpenJob di satu server dengan Docker Compose: PostgreSQL, RabbitMQ, Redis, API, consumer email, dan Caddy untuk HTTPS otomatis. CV dan logo disimpan di database sehingga satu backup harian mencakup semua data. Panduan langkah demi langkah (AWS EC2, DuckDNS, Gmail) ada di [deploy/DEPLOY.md](deploy/DEPLOY.md).

## Pengujian

```powershell
cd openjob_api
npm test        # tes API: akun, cache, pencarian, lamaran, profil pelamar, notifikasi, email, moderasi

cd ../openjob_consumer
npm test        # 12 tes consumer
```

Kedua perintah berjalan tanpa layanan eksternal.

Format, lint, dan uji alur frontend dijalankan dari folder utama:

```powershell
npm install
npm run format
npm run lint
npm run test:ui       # alur pelamar dan perekrut di jsdom, butuh npm ci di openjob_api
```

## Batasan

- Token sesi disimpan di `sessionStorage`; cookie HttpOnly perlu dipertimbangkan sebelum dipublikasikan.
- Pembatasan percobaan login dan reset password disimpan di memori proses, sehingga belum cocok untuk lebih dari satu instance API.
- Belum ada penjadwalan wawancara.

## Dokumentasi lain

- [docs/WEBSITE.md](docs/WEBSITE.md): panduan website, fitur, kontrak API, dan pengujian.
- [docs/RIWAYAT-PERUBAHAN.md](docs/RIWAYAT-PERUBAHAN.md): catatan perbaikan dan fitur per tanggal.
