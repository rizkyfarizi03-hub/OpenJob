# Deploy OpenJob ke AWS (Rp0)

Panduan ini memasang OpenJob di satu server **AWS EC2** dengan biaya yang dipotong dari kredit Free plan AWS, alamat gratis dari **DuckDNS**, HTTPS gratis lewat **Caddy**, dan email lewat **Gmail**. Semua layanan (PostgreSQL, RabbitMQ, Redis, API, consumer, Caddy) jalan dengan Docker Compose dari folder `deploy/`.

| Bagian | Pilihan | Biaya |
| --- | --- | --- |
| Server | EC2 `t4g.small` (2 vCPU, 2 GB RAM), Ubuntu 24.04 | dari kredit AWS (sekitar $17–19/bulan) |
| Alamat | `nama-anda.duckdns.org` | gratis |
| HTTPS | Caddy + Let's Encrypt | gratis |
| Email | Gmail dengan App Password (sekitar 500 email/hari) | gratis |
| CV dan logo | disimpan di PostgreSQL | termasuk server |

## Batas waktu akun Free plan (penting)

Akun AWS Free plan **tertutup otomatis 6 bulan setelah dibuat** atau saat kredit habis, mana yang lebih dulu. Selama Free plan, AWS tidak menagih kartu. Setelah tertutup, server dan datanya hanya bisa diambil lagi dengan upgrade ke Paid plan, dan dihapus permanen setelah 90 hari.

- Catat tanggal pembuatan akun AWS: buka **Billing and Cost Management → Credits** untuk melihat sisa kredit dan tanggal berakhirnya.
- **Di bulan ke-5**, jalankan bagian [Sebelum 6 bulan](#sebelum-6-bulan) di bawah: unduh backup ke laptop, lalu putuskan pindah ke server gratis lain (misalnya Oracle Cloud Always Free) atau membiarkan situs offline.
- Kredit bisa bertambah sampai $100 lagi dengan menyelesaikan aktivitas di halaman **Explore AWS** pada console, misalnya membuat budget dan menjalankan instance EC2.

---

## 1. Persiapan di laptop

### a. App Password Gmail

1. Aktifkan **Verifikasi 2 Langkah** di akun Google: https://myaccount.google.com/security
2. Buka https://myaccount.google.com/apppasswords, buat App Password bernama `OpenJob`.
3. Salin 16 hurufnya (tanpa spasi). Ini yang diisi ke `MAIL_PASSWORD`, bukan password Gmail biasa. Jangan kirim ke chat atau screenshot.

### b. Key Gemini baru (opsional)

Buat key baru di Google AI Studio khusus untuk server. Key lama dari laptop jangan dipakai.

### c. Akun DuckDNS

1. Masuk ke https://www.duckdns.org dengan akun Google atau GitHub.
2. Tambahkan subdomain, misalnya `openjob-rizky`. Alamat situs menjadi `openjob-rizky.duckdns.org`.
3. Biarkan dulu, IP-nya diisi di langkah 3.

---

## 2. Membuat server EC2

Di console AWS (https://console.aws.amazon.com), pilih region **Asia Pacific (Sydney) ap-southeast-2** di pojok kanan atas (Free plan hanya mengizinkan satu region; jangan klik "Aktifkan fitur tingkat lanjut", itu upgrade ke Paid plan), lalu buka **EC2 → Launch instance**:

| Isian | Nilai |
| --- | --- |
| Name | `openjob` |
| Application and OS Images | **Ubuntu Server 24.04 LTS**, arsitektur **64-bit (Arm)** |
| Instance type | **t4g.small** (bertanda *Free tier eligible*) |
| Key pair | **Create new key pair** → nama `openjob-key`, tipe RSA, format `.pem`. File `openjob-key.pem` terunduh; simpan baik-baik di laptop, jangan di-commit. |
| Network settings → Firewall | Create security group, centang **Allow SSH traffic from Anywhere**, **Allow HTTPS traffic from the internet**, dan **Allow HTTP traffic from the internet** |
| Configure storage | **20 GiB gp3** |

Klik **Launch instance**.

**Alamat IP tetap (Elastic IP).** Buka **EC2 → Elastic IPs → Allocate Elastic IP address → Allocate**, lalu **Actions → Associate Elastic IP address**, pilih instance `openjob`. Catat IP-nya, misalnya `13.250.x.x`. Tanpa ini, IP server berubah setiap server dinyalakan ulang.

Port 5432 (PostgreSQL), 5672 (RabbitMQ), dan 6379 (Redis) **jangan pernah** dibuka di security group. Ketiganya hanya dipakai di dalam server.

---

## 3. Arahkan DuckDNS ke server

Di https://www.duckdns.org, isi kolom **current ip** subdomain Anda dengan Elastic IP tadi, lalu klik **update ip**. Cek dari laptop (PowerShell):

```
nslookup openjob-rizky.duckdns.org
```

Hasilnya harus menunjukkan Elastic IP Anda.

---

## 4. Masuk ke server dan pasang Docker

Di **EC2 → Instances**, pilih `openjob` → **Connect → EC2 Instance Connect → Connect**. Terminal server terbuka di browser. Jalankan satu per satu:

```bash
# Pembaruan sistem
sudo apt update && sudo apt upgrade -y

# Docker resmi
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu

# Swap 2 GB supaya server tidak kehabisan memori saat build
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Tutup tab terminal, lalu **Connect** lagi supaya izin Docker berlaku. Cek:

```bash
docker compose version
```

---

## 5. Ambil kode dan isi konfigurasi

```bash
git clone https://github.com/rizkyfarizi03-hub/OpenJob.git
cd OpenJob/deploy
cp .env.example .env
```

Buat nilai acak untuk lima isian rahasia. Jalankan perintah ini lima kali dan salin setiap hasilnya:

```bash
openssl rand -hex 32
```

Buka `.env`:

```bash
nano .env
```

Isi:

| Isian | Isi dengan |
| --- | --- |
| `DOMAIN` | `openjob-rizky.duckdns.org` (tanpa `https://`) |
| `POSTGRES_PASSWORD`, `RABBITMQ_PASSWORD`, `ACCESS_TOKEN_KEY`, `REFRESH_TOKEN_KEY`, `PASSWORD_RESET_KEY` | lima hasil `openssl rand -hex 32` yang berbeda |
| `MAIL_USER` | alamat Gmail Anda |
| `MAIL_PASSWORD` | App Password 16 huruf dari langkah 1a |
| `MAIL_FROM` | `OpenJob <alamat-gmail-anda@gmail.com>` |
| `ADMIN_EMAILS` | email yang akan menjadi admin |
| `GEMINI_API_KEY` | key baru dari langkah 1b, atau kosongkan |

Simpan dengan `Ctrl+O`, Enter, lalu keluar dengan `Ctrl+X`. Amankan filenya:

```bash
chmod 600 .env
```

---

## 6. Nyalakan OpenJob

```bash
docker compose up -d --build
```

Build pertama makan waktu beberapa menit. Setelah selesai:

```bash
docker compose ps
```

Yang benar: `postgres`, `rabbitmq`, `redis`, `api`, `consumer`, dan `caddy` berstatus **running** (atau **healthy**), dan `migrate` berstatus **exited (0)** karena tugasnya hanya menjalankan migrasi lalu berhenti.

Buka `https://openjob-rizky.duckdns.org` di browser. Gembok HTTPS muncul setelah Caddy mendapat sertifikat, biasanya kurang dari satu menit.

Melihat log bila ada masalah:

```bash
docker compose logs -f api        # API dan website
docker compose logs -f consumer   # pengiriman email
docker compose logs -f caddy      # HTTPS
docker compose logs migrate       # migrasi database
```

Keluar dari log dengan `Ctrl+C` (layanan tetap jalan).

---

## 7. Cek setelah online

1. **Segera daftar** dengan email yang ada di `ADMIN_EMAILS`, sebelum alamat situs dibagikan ke siapa pun. Email terdaftar hanya bisa dipakai satu akun, jadi tidak ada orang lain yang bisa mendaftar lebih dulu dengan email admin Anda. Tetap masuk di browser yang sama, lalu buka tautan verifikasi dari Gmail **di browser itu**: email admin hanya bisa diverifikasi oleh akunnya sendiri yang sedang masuk. Setelah itu menu admin muncul.
2. **Lupa password**: coba dengan email Anda; email reset harus masuk dalam beberapa detik.
3. **Akun perekrut**: daftar dengan email lain, buat profil perusahaan, pasang satu lowongan, dan lihat panel pemeriksaan sebelum terbit.
4. **Akun pelamar**: unggah CV PDF, lalu lamar lowongan tadi. Perekrut harus menerima email lamaran baru.

Situs asli dimulai dengan database kosong. Data demo hanya ada di `npm run demo` di laptop.

---

## 8. Backup harian

Uji sekali secara manual:

```bash
cd ~/OpenJob/deploy
./backup.sh
```

Jadwalkan setiap hari pukul 03.00 waktu server:

```bash
crontab -e
```

Pilih editor `nano` bila ditanya, lalu tambahkan baris ini di paling bawah:

```
0 3 * * * /home/ubuntu/OpenJob/deploy/backup.sh >> /home/ubuntu/backup.log 2>&1
```

Backup disimpan 14 hari di `deploy/backups/`. Karena CV dan logo ada di database, satu file backup sudah berisi semuanya.

**Mengunduh backup ke laptop** (PowerShell di laptop, di folder tempat `openjob-key.pem` disimpan):

```
scp -i openjob-key.pem ubuntu@ELASTIC_IP:~/OpenJob/deploy/backups/NAMA_FILE.dump .
```

Nama file terbaru bisa dilihat di server dengan `ls -t ~/OpenJob/deploy/backups | head -1`.

**Mengembalikan dari backup** (isi database sekarang diganti):

```bash
./restore.sh backups/NAMA_FILE.dump
```

---

## 9. Memperbarui situs

Setelah ada commit baru yang sudah di-push ke GitHub:

```bash
cd ~/OpenJob
git pull
cd deploy
docker compose up -d --build
```

Migrasi database baru berjalan otomatis saat tumpukan dinyalakan ulang.

---

## 10. Bila ada masalah

| Gejala | Penyebab umum | Yang dicek |
| --- | --- | --- |
| Browser tidak bisa membuka situs | DuckDNS belum mengarah ke Elastic IP, atau port 80/443 tertutup | `nslookup` di laptop; security group EC2 |
| HTTPS gagal / peringatan sertifikat | DNS belum benar saat Caddy pertama kali jalan | perbaiki DNS, lalu `docker compose restart caddy` |
| `api` terus restart | isian `.env` kosong atau terlalu pendek | `docker compose logs api` menyebut isian yang bermasalah |
| Email tidak masuk | App Password salah, atau `MAIL_FROM` berbeda dari `MAIL_USER` | `docker compose logs consumer`; cek folder Spam |
| Server lambat atau macet | memori penuh | `free -h` dan `docker stats` |

---

## Sebelum 6 bulan

Lakukan di bulan ke-5 setelah akun AWS dibuat:

1. Jalankan `./backup.sh`, lalu unduh file terbarunya ke laptop (langkah 8).
2. Simpan juga isi `deploy/.env` di tempat aman di laptop (bukan di GitHub), supaya bisa dipakai di server berikutnya.
3. Pilih salah satu:
   - **Pindah ke server gratis lain**: pasang Docker, `git clone`, salin `.env`, `docker compose up -d --build`, lalu `./restore.sh` dengan backup tadi. Perbarui IP di DuckDNS.
   - **Membiarkan situs offline**: portofolio tetap ada di GitHub dan bisa dicoba dengan `npm run demo`.
4. Bila tidak dipindahkan, matikan semuanya dari console AWS: **Terminate instance** dan **Release Elastic IP**.
