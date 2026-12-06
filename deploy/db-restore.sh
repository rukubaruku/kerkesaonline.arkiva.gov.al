#!/usr/bin/env bash
# Rikthimi i një backup-i të databazës.
#   sudo /opt/kerkesaonline/deploy/db-restore.sh                 → lista e backup-eve
#   sudo /opt/kerkesaonline/deploy/db-restore.sh SKEDARI --sql   → vetëm deshifron në SKEDARI.sql (për kontroll)
#   sudo /opt/kerkesaonline/deploy/db-restore.sh SKEDARI         → e rikthen në databazën e DATABASE_URL
#   sudo /opt/kerkesaonline/deploy/db-restore.sh --dokumentet DOSJA → rikthen dokumentet nga një kopje
#     (shton/zëvendëson skedarët e kopjes; skedarët më të rinj se kopja nuk fshihen)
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
  echo "Databaza ($BACKUP_DIR):"
  ls -1t "$BACKUP_DIR"/kerkesa_online_*.sql.gz.enc 2>/dev/null | while read -r f; do printf '  %s  %s\n' "$(du -h "$f" | cut -f1)" "$f"; done
  echo "Dokumentet ($BACKUP_DIR/dokumentet):"
  find "$BACKUP_DIR/dokumentet" -mindepth 1 -maxdepth 1 -type d ! -name '*.tmp' 2>/dev/null | sort -r | while read -r d; do
    printf '  %6s skedarë  %s\n' "$(find "$d" -type f | wc -l)" "$d"
  done
  exit 0
fi

if [ "$1" = "--dokumentet" ]; then
  SRC=${2:-}
  [ -d "$SRC" ] || { echo "Jepni dosjen e kopjes, p.sh. $BACKUP_DIR/dokumentet/2026-12-06_023012" >&2; exit 1; }
  STORAGE=$(grep -E '^STORAGE_DIR=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' || true)
  STORAGE=${STORAGE:-/var/lib/kerkesaonline/storage}
  echo "Dokumentet e kopjes $(basename "$SRC") ($(find "$SRC" -type f | wc -l) skedarë) do të kopjohen te $STORAGE."
  echo "Skedarët që mungojnë rikthehen; ata që ekzistojnë zëvendësohen me versionin e kopjes."
  read -r -p "Shkruani RIKTHE për të vazhduar: " ok
  [ "$ok" = "RIKTHE" ] || { echo "U anulua."; exit 1; }
  OWNER=$(stat -c '%U:%G' "$STORAGE")
  rsync -a --chown="$OWNER" "$SRC/" "$STORAGE/"
  echo "✓ Dokumentet u rikthyen te $STORAGE."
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
# Fjalëkalimi mund të ketë @ ose : (merret deri te @ e fundit) dhe shenja të koduara si %40
re='^mysql://([^:/@]+):(.*)@([^:/@]+)(:([0-9]+))?/([^?]+)'
[[ $URL =~ $re ]] || { echo "DATABASE_URL nuk lexohet" >&2; exit 1; }
DB_USER=${BASH_REMATCH[1]} DB_PASS=${BASH_REMATCH[2]} DB_HOST=${BASH_REMATCH[3]} DB_PORT=${BASH_REMATCH[5]:-3306} DB_NAME=${BASH_REMATCH[6]}
urldecode() {
  local s=$1 out=''
  while [[ $s =~ ^([^%]*)%([0-9A-Fa-f]{2})(.*)$ ]]; do out+=${BASH_REMATCH[1]}$(printf "\\x${BASH_REMATCH[2]}"); s=${BASH_REMATCH[3]}; done
  printf '%s' "$out$s"
}
DB_USER=$(urldecode "$DB_USER") DB_PASS=$(urldecode "$DB_PASS")
# Në skedarin e opsioneve vlera mbyllet në thonjëza, që # ose ; të mos lexohen si koment
cnf_quote() { local v=${1//\\/\\\\}; printf '"%s"' "${v//\"/\\\"}"; }

echo "Kujdes: të gjitha të dhënat aktuale të $DB_NAME në $DB_HOST do të zëvendësohen me $(basename "$FILE")."
read -r -p "Shkruani RIKTHE për të vazhduar: " ok
[ "$ok" = "RIKTHE" ] || { echo "U anulua."; exit 1; }

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
if mysql --version | grep -qi mariadb; then TLS='ssl'; else TLS='ssl-mode=REQUIRED'; fi
case "$DB_HOST" in localhost | 127.0.0.1 | ::1) TLS='' ;; esac
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$(cnf_quote "$DB_USER")" "$(cnf_quote "$DB_PASS")" "$DB_HOST" "$DB_PORT" "$TLS" > "$WORK/db.cnf"

echo "→ Kontrolli i backup-it"
decrypt > "$WORK/restore.sql" 2>/dev/null || { echo "✗ Backup-i nuk deshifrohet: çelësi është i gabuar ose skedari i dëmtuar. Asgjë nuk u ndryshua." >&2; exit 1; }
[[ $(tail -n 1 "$WORK/restore.sql") == "-- Dump completed"* ]] || { echo "✗ Backup-i është i paplotë ose çelësi është i gabuar" >&2; exit 1; }

echo "→ Backup i gjendjes aktuale, para rikthimit"
LABEL=para-rikthimit SKIP_DOCS=1 "$HERE/db-backup.sh"

echo "→ Ndalimi i API-t"
$SYSTEMCTL stop "$SERVICE" || true
trap 'rm -rf "$WORK"; $SYSTEMCTL start "$SERVICE" || true' EXIT
echo "→ Rikthimi"
mysql --defaults-extra-file="$WORK/db.cnf" --default-character-set=utf8mb4 "$DB_NAME" < "$WORK/restore.sql"
echo "✓ U rikthye. API-ja riniset."
