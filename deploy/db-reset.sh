#!/usr/bin/env bash
# Kthen sistemin në gjendje fillestare: mbeten vetëm superadminët (me fjalëkalimin dhe kodin e tyre të hyrjes).
#   sudo /opt/kerkesaonline/deploy/db-reset.sh                        → mban të gjithë superadminët
#   sudo /opt/kerkesaonline/deploy/db-reset.sh emri@arkiva.gov.al     → mban vetëm këtë superadmin
#
# Fshihen: qytetarët, kërkesat, dokumentet (edhe skedarët në disk), faturat, përgjigjet, njoftimet,
# auditimi, sesionet (të gjithë dalin nga sistemi), punonjësit e tjerë; numërimi i kodeve nis nga 1.
# Mbeten: superadminët, tarifat, festat zyrtare, afatet e ruajtjes dhe struktura e databazës.
# Para fshirjes merret automatikisht një backup i plotë (databaza + dokumentet), "para-resetit".
set -euo pipefail
umask 077

ENV_FILE=${ENV_FILE:-/etc/kerkesaonline/api.env}
SERVICE=${SERVICE:-kerkesaonline-api}
SYSTEMCTL=${SYSTEMCTL:-systemctl}
HERE=$(cd "$(dirname "$0")" && pwd)
KEEP_EMAIL=${1:-}

[ -f "$ENV_FILE" ] || { echo "Mungon $ENV_FILE" >&2; exit 1; }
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
STORAGE=$(grep -E '^STORAGE_DIR=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' || true)
STORAGE=${STORAGE:-/var/lib/kerkesaonline/storage}

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
if mysql --version | grep -qi mariadb; then TLS='ssl'; else TLS='ssl-mode=REQUIRED'; fi
case "$DB_HOST" in localhost | 127.0.0.1 | ::1) TLS='' ;; esac
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$(cnf_quote "$DB_USER")" "$(cnf_quote "$DB_PASS")" "$DB_HOST" "$DB_PORT" "$TLS" > "$WORK/db.cnf"
sql() { mysql --defaults-extra-file="$WORK/db.cnf" --default-character-set=utf8mb4 -N -B "$DB_NAME" "$@"; }

# Superadminët që mbeten
KEEP="JSON_CONTAINS(roles, '\"ADMIN\"') AND active = 1"
if [ -n "$KEEP_EMAIL" ]; then
  [[ $KEEP_EMAIL =~ ^[^\'\"\\[:space:]]+@[^\'\"\\[:space:]]+$ ]] || { echo "Email i pavlefshëm: $KEEP_EMAIL" >&2; exit 1; }
  KEEP="$KEEP AND email = '$KEEP_EMAIL'"
fi
ADMINS=$(sql -e "SELECT email FROM Staff WHERE $KEEP ORDER BY email")
[ -n "$ADMINS" ] || { echo "✗ Nuk u gjet asnjë superadmin aktiv${KEEP_EMAIL:+ me email $KEEP_EMAIL}. Asgjë nuk u ndryshua." >&2; exit 1; }

echo "Databaza $DB_NAME në $DB_HOST do të kthehet në gjendje fillestare."
echo "Mbeten vetëm këta superadmin:"
echo "$ADMINS" | sed 's/^/  /'
echo "Fshihen: $(sql -e 'SELECT COUNT(*) FROM Citizen') qytetarë, $(sql -e 'SELECT COUNT(*) FROM Request') kërkesa," \
  "$(sql -e "SELECT COUNT(*) FROM Staff WHERE NOT ($KEEP)") punonjës të tjerë dhe $(find "$STORAGE" -type f 2>/dev/null | wc -l) skedarë dokumentesh."
read -r -p "Shkruani FSHIJ për të vazhduar: " ok
[ "$ok" = "FSHIJ" ] || { echo "U anulua."; exit 1; }

echo "→ Backup i plotë, para resetit"
LABEL=para-resetit "$HERE/db-backup.sh"

echo "→ Ndalimi i API-t"
$SYSTEMCTL stop "$SERVICE" || true
trap 'rm -rf "$WORK"; $SYSTEMCTL start "$SERVICE" || true' EXIT

echo "→ Fshirja e të dhënave"
KEEP_TABLES="'Staff','FeeConfig','Holiday','RetentionPolicy','_prisma_migrations'"
TABLES=$(sql -e "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name NOT IN ($KEEP_TABLES)")
{
  echo "SET FOREIGN_KEY_CHECKS = 0;"
  for t in $TABLES; do echo "TRUNCATE TABLE \`$t\`;"; done
  echo "DELETE FROM Staff WHERE NOT ($KEEP);"
  echo "UPDATE Staff SET createdById = NULL;"
  echo "SET FOREIGN_KEY_CHECKS = 1;"
} | sql

echo "→ Fshirja e dokumenteve në $STORAGE"
[ -d "$STORAGE" ] && find "$STORAGE" -mindepth 1 -delete

echo "✓ Gati. Mbetën $(sql -e 'SELECT COUNT(*) FROM Staff') superadmin; API-ja riniset."
echo "  Backup-i para resetit: $(ls -1t "${BACKUP_DIR:-/var/backups/kerkesaonline}"/kerkesa_online_*para-resetit*.sql.gz.enc 2>/dev/null | head -n 1)"
