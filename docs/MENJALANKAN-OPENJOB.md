# Menjalankan kode utama OpenJob

Website, API, dan consumer yang digunakan demo adalah kode utama yang sama. Jalur biasa menjalankan `openjob_api/src/server.js` dan `openjob_consumer/src/consumer.js` sebagai dua proses terpisah. Tidak perlu menjalankan launcher demo untuk mendapatkan fitur website.

## Pilih cara menjalankan

| Cara | Alamat | Data | Perintah |
| --- | --- | --- | --- |
| Demo sementara | 3100 | Hilang setelah restart | `npm run demo` |
| Aplikasi biasa | Mengikuti `HOST` / `PORT` API, contoh 3000 | Database pilihan pada konfigurasi | `npm start` di API dan consumer, masing-masing terminal |

Perintah demo bisa dijalankan dari folder utama maupun dari `openjob_api`, setelah `npm ci` di `openjob_api`.

Port 5432/5433 adalah PostgreSQL, bukan website. Mode aplikasi biasa tidak membuat akun atau lowongan contoh secara otomatis. Kategori bawaan disiapkan oleh migrasi.

## Persiapan aplikasi biasa

1. Pasang dependency dengan `npm ci` pada masing-masing folder API dan consumer.
2. Jika `.env` belum ada, buat dari `.env.example` pada masing-masing folder. Jangan menimpa `.env` yang sudah berisi pengaturan.
3. Isi koneksi PostgreSQL: `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`. Kedua aplikasi harus menunjuk database yang sama. Untuk instalasi pertama gunakan database kosong khusus, bukan database asli yang berisi data.
4. Pada API, tentukan `HOST` / `PORT` dan dua secret acak berbeda `ACCESS_TOKEN_KEY` / `REFRESH_TOKEN_KEY`. Tentukan direktori CV persisten melalui `OPENJOB_UPLOAD_DIRECTORY` (disarankan path absolut). Jika kosong, lokasi bawaan adalah `openjob_api/uploads/documents`.
5. Pada kedua aplikasi, isi `PASSWORD_RESET_KEY` acak minimal 32 byte yang SAMA dan `WEB_BASE_URL` yang SAMA. Contoh lokal: `http://127.0.0.1:3000`. Ini menentukan tautan verifikasi/reset di email. Pada server publik gunakan origin HTTPS, tanpa path tambahan.
6. Hubungkan keduanya ke RabbitMQ yang sama. Jika memakai `RABBITMQ_QUEUE_PREFIX`, nilainya wajib sama di API dan consumer. Awalan bawaan `openjob` mempertahankan nama antrean lama. Lingkungan terpisah harus memakai awalan berbeda atau broker/vhost terpisah agar pesan tidak diproses consumer lingkungan lain.
7. Pada API, isi `ADMIN_EMAILS` dengan email admin (dipisah koma). Akun dengan email itu menjadi admin setelah emailnya terverifikasi. Bila API berada di belakang nginx atau load balancer, isi `TRUST_PROXY` dengan jumlah proxy (biasanya `1`) supaya batas percobaan login memakai IP pengunjung. Server menolak menyala bila `ACCESS_TOKEN_KEY` / `REFRESH_TOKEN_KEY` kosong, kurang dari 32 karakter, sama, atau masih berisi contoh.
8. Pada consumer, isi SMTP melalui `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, dan opsional `MAIL_FROM`. Untuk uji lokal gunakan Mailpit 127.0.0.1:1025, inbox 8025. Mailpit tidak mengirim email ke inbox asli.

RabbitMQ, Redis, dan server SMTP disiapkan sendiri (terpasang lokal atau layanan cloud); project ini tidak lagi menyertakan konfigurasi Docker. Redis dipakai sebagai cache untuk detail perusahaan, profil akun, detail dan daftar lamaran, serta bookmark; sumber data terlihat pada header `X-Data-Source` (`cache` atau `database`). Cache hanya optimasi: jika Redis mati atau lambat, API tetap melayani dari PostgreSQL, sehingga keberhasilan website saja bukan bukti Redis aktif.

## Migrasi dan menjalankan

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
