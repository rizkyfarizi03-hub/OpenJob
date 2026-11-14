# Pengujian dengan PostgreSQL Docker

Panduan lingkungan pengujian yang memakai PostgreSQL sungguhan. Panduan umum ada di [WEBSITE.md](WEBSITE.md).

## PostgreSQL Docker untuk pengujian — 31 Oktober 2026

Pengujian tambahan kini memakai PostgreSQL 14 asli dalam Docker pada `127.0.0.1:5433`, database `openjob_qa_20261031`. Ini terpisah dari layanan PostgreSQL Windows pada 5432. Website demo pada 3100 tetap memakai database sementara; tahap ini tidak mengganti server demo dengan server PostgreSQL.

Dari folder `openjob_api`, jalankan:

```powershell
npm run qa:postgres:up
npm run test:postgres
npm run test:postgres:mail
```

Perintah pertama membuat layanan dari `infra/docker/compose.qa.yml`, menunggu sehat, lalu menjalankan migrasi hanya pada database QA dengan penanda kepemilikan yang cocok. Password QA dibuat acak sekali dan disimpan di `.qa-postgres/docker.env` yang diabaikan Git; jangan membagikan atau menghapus file ini selama volume QA masih dipakai. Konfigurasi QA tidak mengambil kredensial PostgreSQL dari `.env` asli.

Setiap pengujian mendapat schema `qa_...` baru. Data contoh dipertahankan di volume Docker, file CV di `openjob_api/qa-postgres-files` yang juga diabaikan Git. Pengujian berulang menambah schema/file; belum ada pembersihan otomatis. Jangan memakai `docker compose down -v` jika ingin mempertahankan data QA. Untuk menghentikan layanan tanpa menghapus data, dari folder utama jalankan `docker compose -p openjob-qa -f infra/docker/compose.qa.yml stop`; menjalankan `qa:postgres:up` kembali memakai volume yang sama.

Hasil: 22 tes integrasi lulus pada PostgreSQL, mencakup akun, profil, CV, lowongan, lamaran, hak akses, reset password, verifikasi email, dan notifikasi. Uji gabungan PostgreSQL/RabbitMQ/Mailpit PASS dengan empat email buatan; antrean khusus pengujian dibersihkan. Cache pada suite ini tetap diganti cache memori; hasil ini belum membuktikan integrasi Redis atau kesiapan produksi.

Uji persistensi mencatat sidik seluruh baris akun/perusahaan/lowongan/dokumen/lamaran pada sembilan schema QA serta enam file PDF, menutup koneksi, merestart container QA, lalu membandingkannya dengan koneksi baru: PASS. Data asli tidak dimigrasikan. Untuk mengulang pemeriksaan tanpa menjalankan tes lain di antaranya:

```powershell
# Dari openjob_api
node dev/qa/postgresPersistence.cjs --record
# Dari folder utama
docker compose -p openjob-qa -f infra/docker/compose.qa.yml restart postgres-qa
# Kembali ke openjob_api setelah PostgreSQL siap
node dev/qa/postgresPersistence.cjs --check
```

## Website pengujian dengan data persisten — port 3101

Jalankan `Buka-Pengujian-Postgres.cmd` dari folder utama, atau `npm run qa:web` dari `openjob_api`. Buka `http://127.0.0.1:3101`. Port 3100 tetap merupakan demo sementara; port 5433 adalah database, bukan alamat website.

Prasyarat: dependency API dan consumer terpasang; Docker PostgreSQL QA, RabbitMQ, Redis, dan Mailpit menyala. Untuk PostgreSQL gunakan `npm run qa:postgres:up`. Layanan lainnya memakai `infra/docker/compose.dev.yml`. Jika 3101 sudah dipakai, launcher berhenti dengan error dan tidak berpindah port otomatis.

Launcher menghubungkan API, publisher, consumer, Redis, dan Mailpit lokal. Database memakai schema tetap `web_qa` pada `openjob_qa_20261031`, dengan penanda kepemilikan yang diperiksa sebelum migrasi. Antrean memakai awalan `openjob.qa.web_qa.`; cache Redis memakai `openjob:qa:web_qa:v1:`. Pengaturan `.env` asli tidak dimuat oleh launcher ini. Semua layanan tetap lokal dan email hanya masuk Mailpit pada `http://127.0.0.1:8025`.

Akun awal: `pelamar@example.com` dan `perekrut@example.com`, password keduanya `DemoOpenJob123!`. Data contoh hanya dibuat ketika schema website belum berisi pengguna. Akun baru perlu verifikasi lewat Mailpit. Gunakan hanya akun dan CV buatan.

Data tetap ada setelah restart aplikasi maupun container PostgreSQL selama volume dipertahankan. File CV website disimpan di `openjob_api/qa-postgres-files/web_qa/documents`; secret sesi/link disimpan di `openjob_api/.qa-postgres/web-secrets.json`. Kedua lokasi diabaikan Git. Pertahankan keduanya bersama database saat memindahkan lingkungan pengujian; jangan membagikan secret. Ctrl+C menghentikan website; menjalankan launcher lagi memakai data yang sama.

Validasi: `node dev/qa/test-postgres-web.cjs` menguji website 3101 lewat HTTP dengan dua akun buatan, verifikasi dari email Mailpit, perusahaan, lowongan, unggah CV, lamaran, status reviewing, dan email status. Sesudah restart aplikasi, `node dev/qa/test-postgres-web.cjs --check` membuktikan login ulang, status lamaran, dan unduhan PDF tetap berhasil. Browser juga membuktikan perubahan nama profil contoh tetap tersimpan setelah restart tanpa error konsol. Pengujian ini belum merupakan deployment publik atau pemindahan data produksi.
