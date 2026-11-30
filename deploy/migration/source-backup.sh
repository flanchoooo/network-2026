#!/usr/bin/env bash
# Run on the OLD server, as root. Never starts/stops an application or alters MySQL.
set -Eeuo pipefail
umask 077

if [[ ${EUID} -ne 0 || $# -ne 1 ]]; then
  echo 'Usage: sudo bash source-backup.sh /var/backups/network-api-YYYYMMDD' >&2
  exit 1
fi
destination=$1
if [[ ! $destination =~ ^/var/backups/network-api-[A-Za-z0-9._-]+$ ]]; then
  echo 'Use a new network-api-* directory immediately under /var/backups.' >&2
  exit 1
fi
if [[ -e $destination ]]; then
  echo 'Backup destination already exists; refusing to overwrite it.' >&2
  exit 1
fi
state=$(systemctl is-active network-api.service 2>/dev/null || true)
if [[ $state != inactive && $state != failed ]]; then
  echo "Source service is ${state:-unknown}; final backup requires it to be inactive." >&2
  exit 1
fi
if pgrep -f '/opt/network-api/app.jar' >/dev/null; then
  echo 'A manually started API process still exists; review it before backing up.' >&2
  exit 1
fi
for executable in mysqldump tar sha256sum; do
  command -v "$executable" >/dev/null
done
for directory in /etc/network-api /opt/network-api /var/lib/network-api; do
  if [[ ! -d $directory ]]; then
    echo "Required application directory missing: $directory" >&2
    exit 1
  fi
done
if [[ ! -s /etc/network-api/network.env || ! -s /opt/network-api/app.jar ]]; then
  echo 'Application environment or JAR is missing.' >&2
  exit 1
fi

mkdir -m 0700 -- "$destination"
trap 'echo "Backup incomplete; private partial files retained at $destination. No service state was changed." >&2' ERR
echo 'Enter the OLD server MySQL administrator password at the next prompt.'
mysqldump --user="${MYSQL_BACKUP_USER:-root}" --password \
  --single-transaction --quick --routines --events --triggers \
  --hex-blob --no-tablespaces --set-gtid-purged=OFF \
  --column-statistics=0 --default-character-set=utf8mb4 \
  network_prod > "$destination/database.sql"
test -s "$destination/database.sql"

# Also retain /opt data in case the source used the default relative attachment path.
# Credentials and signing keys are sensitive: the directory/archive remain root-only.
tar -cf "$destination/files.tar" -C / \
  etc/network-api opt/network-api var/lib/network-api
printf 'format=1\nmode=final-service-inactive\nschema=network_prod\nsource_host=%s\ncreated_utc=%s\n' \
  "$(hostname)" "$(date -u +%FT%TZ)" > "$destination/MANIFEST"
(
  cd -- "$destination"
  sha256sum database.sql files.tar MANIFEST > SHA256SUMS
  tar -czf production-transfer.tar.gz database.sql files.tar MANIFEST SHA256SUMS
  chmod 0600 production-transfer.tar.gz
  sha256sum production-transfer.tar.gz
)
echo "Backup ready: $destination/production-transfer.tar.gz"
echo 'Keep this archive private: it contains customer data, signing keys and server secrets.'
