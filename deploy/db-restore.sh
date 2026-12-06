#!/usr/bin/env bash
# Rikthimi i një backup-i të databazës.
#   sudo /opt/kerkesaonline/deploy/db-restore.sh                 → lista e backup-eve
#   sudo /opt/kerkesaonline/deploy/db-restore.sh SKEDARI --sql   → vetëm deshifron në SKEDARI.sql (për kontroll)
#   sudo /opt/kerkesaonline/deploy/db-restore.sh SKEDARI         → e rikthen në databazën e DATABASE_URL
# Rikthimi zëvendëson të gjitha të dhënat aktuale. Para tij merret automatikisht një backup i gjendjes aktuale.
set -euo pipefail
umask 077

ENV_FILE=${ENV_FILE:-/etc/kerkesaonline/api.env}
KEY_FILE=${KEY_FILE:-/etc/kerkesaonline/backup.key}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/kerkesaonline}
SERVICE=${SERVICE:-kerkesaonline-api}
SYSTEMCTL=${SYSTEMCTL:-systemctl}
HERE=$(cd "$(dirname "$0")" && pwd)

if [ $# -eq 0 ]; then
  echo "Backup-et në $BACKUP_DIR:"
  ls -1t "$BACKUP_DIR"/kerkesa_online_*.sql.gz.enc 2>/dev/null | while read -r f; do printf '  %s  %s\n' "$(du -h "$f" | cut -f1)" "$f"; done
  exit 0
fi

FILE=$1
[ -f "$FILE" ] || { echo "Nuk u gjet: $FILE" >&2; exit 1; }
decrypt() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$KEY_FILE" < "$FILE" | gunzip; }

if [ "${2:-}" = "--sql" ]; then
  decrypt > "${FILE%.sql.gz.enc}.sql" 2>/dev/null || { echo "✗ Nuk deshifrohet: çelësi është i gabuar ose skedari i dëmtuar." >&2; exit 1; }
  echo "✓ ${FILE%.sql.gz.enc}.sql (përmban të dhëna personale: fshijeni pas përdorimit)"
  exit 0
fi

URL=$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"')
re='^mysql://([^:]+):([^@]+)@([^:/]+)(:([0-9]+))?/([^?]+)'
[[ $URL =~ $re ]] || { echo "DATABASE_URL nuk lexohet" >&2; exit 1; }
DB_USER=${BASH_REMATCH[1]} DB_PASS=${BASH_REMATCH[2]} DB_HOST=${BASH_REMATCH[3]} DB_PORT=${BASH_REMATCH[5]:-3306} DB_NAME=${BASH_REMATCH[6]}

echo "Kujdes: të gjitha të dhënat aktuale të $DB_NAME në $DB_HOST do të zëvendësohen me $(basename "$FILE")."
read -r -p "Shkruani RIKTHE për të vazhduar: " ok
[ "$ok" = "RIKTHE" ] || { echo "U anulua."; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
if mysql --version | grep -qi mariadb; then TLS='ssl'; else TLS='ssl-mode=REQUIRED'; fi
case "$DB_HOST" in localhost | 127.0.0.1 | ::1) TLS='' ;; esac
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$DB_USER" "$DB_PASS" "$DB_HOST" "$DB_PORT" "$TLS" > "$WORK/db.cnf"

echo "→ Kontrolli i backup-it"
decrypt > "$WORK/restore.sql" 2>/dev/null || { echo "✗ Backup-i nuk deshifrohet: çelësi është i gabuar ose skedari i dëmtuar. Asgjë nuk u ndryshua." >&2; exit 1; }
[[ $(tail -n 1 "$WORK/restore.sql") == "-- Dump completed"* ]] || { echo "✗ Backup-i është i paplotë ose çelësi është i gabuar" >&2; exit 1; }

echo "→ Backup i gjendjes aktuale, para rikthimit"
LABEL=para-rikthimit "$HERE/db-backup.sh"

echo "→ Ndalimi i API-t"
$SYSTEMCTL stop "$SERVICE" || true
trap 'rm -rf "$WORK"; $SYSTEMCTL start "$SERVICE" || true' EXIT
echo "→ Rikthimi"
mysql --defaults-extra-file="$WORK/db.cnf" --default-character-set=utf8mb4 "$DB_NAME" < "$WORK/restore.sql"
echo "✓ U rikthye. API-ja riniset."
