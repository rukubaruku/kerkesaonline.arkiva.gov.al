#!/usr/bin/env bash
# Aktivizon backup-in e përditshëm të databazës dhe të dokumenteve (një herë, si root):
#   sudo /opt/kerkesaonline/deploy/backup-install.sh
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Ekzekutojeni si root (sudo)." >&2; exit 1; }
APP_DIR=/opt/kerkesaonline
KEY_FILE=/etc/kerkesaonline/backup.key

# Vetëm klienti i MySQL (mysqldump), jo serveri: databaza mbetet në serverin e databazës
if ! command -v rsync >/dev/null; then
  echo "→ Instalimi i rsync (për kopjen e dokumenteve)"
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq rsync
fi
if ! command -v mysqldump >/dev/null; then
  echo "→ Instalimi i klientit MySQL (mysqldump)"
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mysql-client || DEBIAN_FRONTEND=noninteractive apt-get install -y -qq default-mysql-client
fi

if [ ! -s "$KEY_FILE" ]; then
  echo "→ Çelësi i enkriptimit të backup-eve: $KEY_FILE"
  (umask 077 && openssl rand -base64 48 > "$KEY_FILE")
  chmod 600 "$KEY_FILE"
  NEW_KEY=1
fi
mkdir -p /var/backups/kerkesaonline && chmod 700 /var/backups/kerkesaonline

cp "$APP_DIR/deploy/kerkesaonline-backup.service" "$APP_DIR/deploy/kerkesaonline-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kerkesaonline-backup.timer

echo "→ Backup-i i parë"
systemctl start kerkesaonline-backup.service
journalctl -u kerkesaonline-backup.service -n 5 --no-pager -o cat
echo
systemctl list-timers kerkesaonline-backup.timer --no-pager | head -2
if [ "${NEW_KEY:-}" = 1 ]; then
  echo
  echo "RËNDËSISHME: ruani çelësin jashtë serverit (pa të, backup-et nuk hapen):"
  echo "  cat $KEY_FILE"
fi
