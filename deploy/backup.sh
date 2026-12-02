#!/usr/bin/env bash
# Backup database OpenJob (termasuk CV dan logo, karena semuanya ada di database).
# Disimpan di deploy/backups, backup lebih dari 14 hari dihapus otomatis.
# Dijalankan setiap hari lewat cron (lihat DEPLOY.md), atau manual: ./backup.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
file="backups/openjob-$(date +%Y%m%d-%H%M).dump"
docker compose exec -T postgres pg_dump -U openjob -d openjob -Fc > "$file.tmp"
mv "$file.tmp" "$file"
find backups -name 'openjob-*.dump' -mtime +14 -delete
echo "Backup tersimpan: $file ($(du -h "$file" | cut -f1))"
