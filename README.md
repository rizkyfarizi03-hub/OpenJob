# OpenJob

Platform lowongan kerja dengan dua peran: pelamar mencari lowongan dan melamar dengan CV, perekrut memasang lowongan dan mengelola proses seleksi. Proyek ini berawal dari submission kelas Belajar Fundamental Back-End dengan JavaScript (Dicoding), lalu dikembangkan menjadi website lengkap.

**Demo:** https://openjob-virid.vercel.app — masuk dengan akun contoh di halaman Masuk. Demo berjalan di Vercel dan Neon tanpa RabbitMQ dan Redis; arsitektur lengkap dijalankan secara lokal (lihat di bawah).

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
| `api/index.js` | Pintu masuk Vercel: API dan pengirim email dalam satu fungsi |
| `infra/` | Konfigurasi Docker (`infra/docker`) dan skrip build Vercel (`infra/vercel`) |
| `docs/` | Panduan menjalankan, deploy, pengujian, dan backup |

API dan consumer adalah dua aplikasi Node.js independen. Keduanya tidak saling mengimpor kode dan hanya berbagi database serta broker.

Untuk demo online, `api/index.js` menyusun API dan fungsi kirim email consumer dalam satu fungsi Vercel tanpa RabbitMQ dan Redis, dengan CV disimpan di PostgreSQL. Penjelasannya ada di [docs/DEPLOY-VERCEL.md](docs/DEPLOY-VERCEL.md).

Beberapa keputusan teknis:

- **Transactional outbox.** Lamaran dan catatan notifikasinya disimpan dalam satu transaksi, lalu publisher mengirimkannya ke RabbitMQ. Lamaran tidak hilang ketika broker sedang mati.
- **Pengiriman at-least-once.** Consumer memakai acknowledgment, mencoba ulang hingga tiga kali, dan memisahkan pesan gagal ke antrean tersendiri. Email ganda masih mungkin terjadi pada kegagalan tertentu.
- **Cache per akun.** Enam endpoint memakai Redis dengan header `X-Data-Source`. Data pribadi di-cache per akun dan dihapus saat data terkait berubah. Tanpa Redis, API tetap melayani dari PostgreSQL.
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

Data contoh berisi 26 perusahaan fiktif, sekitar 90 lowongan, dan 30 pelamar fiktif dengan CV serta lamaran di berbagai tahap. Isinya ada di `openjob_api/src/demo`. Data demo disimpan di memori dan hilang ketika proses berhenti. Untuk menjalankan dengan PostgreSQL, RabbitMQ, Redis, dan email, ikuti [docs/MENJALANKAN-OPENJOB.md](docs/MENJALANKAN-OPENJOB.md).

## Pengujian

```powershell
cd openjob_api
npm test        # 37 tes: API, cache, fitur pencarian, notifikasi, reset password, verifikasi email

cd ../openjob_consumer
npm test        # 12 tes consumer
```

Kedua perintah berjalan tanpa layanan eksternal. Pengujian terhadap PostgreSQL, RabbitMQ, dan Mailpit sungguhan dijelaskan di [docs/PENGUJIAN-POSTGRES.md](docs/PENGUJIAN-POSTGRES.md).

Format, lint, dan uji alur frontend dijalankan dari folder utama:

```powershell
npm install
npm run format
npm run lint
npm run test:ui       # alur pelamar dan perekrut di jsdom, butuh npm ci di openjob_api
npm run test:vercel   # mode Vercel dengan PostgreSQL dan SMTP tiruan
```

## Batasan

- Demo online belum mengirim email, jadi akun baru di sana belum bisa diverifikasi. Gunakan akun contoh.
- Token sesi disimpan di `sessionStorage`; cookie HttpOnly perlu dipertimbangkan sebelum dipublikasikan.
- Pembatasan percobaan login dan reset password disimpan di memori proses, sehingga belum cocok untuk lebih dari satu instance API.
- Belum ada dashboard admin, unggah logo perusahaan, atau penjadwalan wawancara.

## Dokumentasi lain

- [docs/MENJALANKAN-OPENJOB.md](docs/MENJALANKAN-OPENJOB.md): konfigurasi dan cara menjalankan tiap mode.
- [docs/DEPLOY-VERCEL.md](docs/DEPLOY-VERCEL.md): deploy demo publik ke Vercel.
- [docs/WEBSITE.md](docs/WEBSITE.md): panduan website, fitur, kontrak API, dan pengujian.
- [docs/RIWAYAT-PERUBAHAN.md](docs/RIWAYAT-PERUBAHAN.md): catatan perbaikan dan fitur per tanggal.
- [docs/PENGUJIAN-POSTGRES.md](docs/PENGUJIAN-POSTGRES.md): pengujian dengan PostgreSQL Docker.
- [AGENTS.md](AGENTS.md): aturan untuk asisten AI yang mengerjakan project ini.
- [docs/BACKUP-PEMULIHAN.md](docs/BACKUP-PEMULIHAN.md): backup dan uji pemulihan lingkungan QA.
