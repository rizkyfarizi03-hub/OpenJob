#!/usr/bin/env bash
# Mengembalikan database dari file backup. Isi database sekarang DIGANTI.
#   ./restore.sh backups/openjob-20261202-0300.dump
set -euo pipefail
cd "$(dirname "$0")"
file="${1:?Pakai: ./restore.sh backups/nama-file.dump}"
[ -f "$file" ] || { echo "File tidak ditemukan: $file"; exit 1; }
read -r -p "Isi database sekarang akan diganti dengan $file. Lanjut? (ketik ya) " answer
[ "$answer" = "ya" ] || { echo "Dibatalkan."; exit 1; }
docker compose stop api consumer
docker compose exec -T postgres pg_restore -U openjob -d openjob --clean --if-exists --no-owner < "$file"
docker compose start api consumer
echo "Database dikembalikan dari $file."
