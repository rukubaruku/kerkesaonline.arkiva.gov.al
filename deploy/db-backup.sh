#!/usr/bin/env bash
# Backup i databazës së Kërkesave Online. Ekzekutohet çdo natë nga kerkesaonline-backup.timer,
# ose me dorë:  sudo /opt/kerkesaonline/deploy/db-backup.sh
#
# - lidhet me databazën në serverin e databazës me të dhënat e DATABASE_URL (api.env), me TLS;
# - eksporton gjithë databazën pa e ndalur API-n (--single-transaction: pamje e qëndrueshme);
# - e kompreson dhe e enkripton (AES-256) me çelësin /etc/kerkesaonline/backup.key;
# - kontrollon që skedari hapet, pastaj fshin backup-et e vjetra:
#   ditoret mbahen KEEP_DAYS ditë, ato të datës 1 të muajit KEEP_MONTHS muaj.
set -euo pipefail
umask 077

ENV_FILE=${ENV_FILE:-/etc/kerkesaonline/api.env}
KEY_FILE=${KEY_FILE:-/etc/kerkesaonline/backup.key}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/kerkesaonline}
KEEP_DAYS=${KEEP_DAYS:-14}
KEEP_MONTHS=${KEEP_MONTHS:-12}
LABEL=${LABEL:-}

[ -f "$ENV_FILE" ] || { echo "Mungon $ENV_FILE" >&2; exit 1; }
[ -s "$KEY_FILE" ] || { echo "Mungon çelësi $KEY_FILE. Ekzekutoni deploy/backup-install.sh" >&2; exit 1; }
command -v mysqldump >/dev/null || { echo "Mungon mysqldump. Ekzekutoni deploy/backup-install.sh" >&2; exit 1; }

URL=$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"')
re='^mysql://([^:]+):([^@]+)@([^:/]+)(:([0-9]+))?/([^?]+)'
[[ $URL =~ $re ]] || { echo "DATABASE_URL nuk lexohet" >&2; exit 1; }
DB_USER=${BASH_REMATCH[1]} DB_PASS=${BASH_REMATCH[2]} DB_HOST=${BASH_REMATCH[3]} DB_PORT=${BASH_REMATCH[5]:-3306} DB_NAME=${BASH_REMATCH[6]}

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
# Fjalëkalimi në skedar, jo në rreshtin e komandës (ku duket te ps)
if mysqldump --version | grep -qi mariadb; then TLS='ssl'; GTID=''; else TLS='ssl-mode=REQUIRED'; GTID='--set-gtid-purged=OFF'; fi
case "$DB_HOST" in localhost | 127.0.0.1 | ::1) TLS='' ;; esac
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$DB_USER" "$DB_PASS" "$DB_HOST" "$DB_PORT" "$TLS" > "$WORK/db.cnf"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP=$(date +%Y-%m-%d_%H%M%S)
# LABEL (opsionale) dallon backup-et e veçanta, p.sh. "para-rikthimit"
OUT="$BACKUP_DIR/kerkesa_online_${STAMP}${LABEL:+_$LABEL}.sql.gz.enc"
[ ! -e "$OUT" ] || { echo "Ekziston tashmë $OUT; asgjë nuk mbishkruhet" >&2; exit 1; }
trap 'rm -rf "$WORK" "$OUT.tmp"' EXIT

echo "→ Eksporti i $DB_NAME nga $DB_HOST"
# pipefail: nëse mysqldump dështon, skripti dështon dhe skedari i papërfunduar fshihet
mysqldump --defaults-extra-file="$WORK/db.cnf" --single-transaction --skip-add-locks --no-tablespaces \
  $GTID --default-character-set=utf8mb4 "$DB_NAME" |
  gzip -6 |
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$KEY_FILE" > "$OUT.tmp"

# Kontrolli: deshifrohet, zbërthehet dhe përfundon me shenjën e mysqldump
TAIL=$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$KEY_FILE" < "$OUT.tmp" | gunzip | tail -n 1)
[[ $TAIL == "-- Dump completed"* ]] || { rm -f "$OUT.tmp"; echo "✗ Backup-i nuk kaloi kontrollin" >&2; exit 1; }
mv "$OUT.tmp" "$OUT"
echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"

# Pastrimi: ditoret pas KEEP_DAYS ditësh; ato të datës 1 mbahen KEEP_MONTHS muaj
find "$BACKUP_DIR" -maxdepth 1 -name 'kerkesa_online_*.sql.gz.enc' ! -name 'kerkesa_online_????-??-01_*' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/  fshihet /'
find "$BACKUP_DIR" -maxdepth 1 -name 'kerkesa_online_????-??-01_*.sql.gz.enc' -mtime +"$((KEEP_MONTHS * 31))" -print -delete | sed 's/^/  fshihet /'
find "$BACKUP_DIR" -maxdepth 1 -name '*.tmp' -mmin +120 -delete
