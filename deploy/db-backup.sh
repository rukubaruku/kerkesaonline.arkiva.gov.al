#!/usr/bin/env bash
# Backup i databazës dhe i dokumenteve të Kërkesave Online. Ekzekutohet çdo natë nga kerkesaonline-backup.timer,
# ose me dorë:  sudo /opt/kerkesaonline/deploy/db-backup.sh
#
# - lidhet me databazën në serverin e databazës me të dhënat e DATABASE_URL (api.env), me TLS;
# - eksporton gjithë databazën pa e ndalur API-n (--single-transaction: pamje e qëndrueshme);
# - e kompreson dhe e enkripton (AES-256) me çelësin /etc/kerkesaonline/backup.key;
# - kontrollon që skedari hapet, pastaj fshin backup-et e vjetra:
#   ditoret mbahen KEEP_DAYS ditë, ato të datës 1 të muajit KEEP_MONTHS muaj;
# - kopjon dokumentet e ngarkuara (STORAGE_DIR, të enkriptuara tashmë me STORAGE_KEY) në
#   dokumentet/DATA: secila kopje është e plotë, por skedarët e pandryshuar ndajnë të njëjtin
#   vend në disk me kopjen e mëparshme (hardlink), ndaj zë vend vetëm çfarë është e re.
# SKIP_DOCS=1 merr vetëm databazën (p.sh. para rikthimit të saj).
set -euo pipefail
umask 077

ENV_FILE=${ENV_FILE:-/etc/kerkesaonline/api.env}
KEY_FILE=${KEY_FILE:-/etc/kerkesaonline/backup.key}
BACKUP_DIR=${BACKUP_DIR:-/var/backups/kerkesaonline}
KEEP_DAYS=${KEEP_DAYS:-14}
KEEP_MONTHS=${KEEP_MONTHS:-12}
LABEL=${LABEL:-}
SKIP_DOCS=${SKIP_DOCS:-}

[ -f "$ENV_FILE" ] || { echo "Mungon $ENV_FILE" >&2; exit 1; }
[ -s "$KEY_FILE" ] || { echo "Mungon çelësi $KEY_FILE. Ekzekutoni deploy/backup-install.sh" >&2; exit 1; }
command -v mysqldump >/dev/null || { echo "Mungon mysqldump. Ekzekutoni deploy/backup-install.sh" >&2; exit 1; }
[ -n "$SKIP_DOCS" ] || command -v rsync >/dev/null || { echo "Mungon rsync. Ekzekutoni deploy/backup-install.sh" >&2; exit 1; }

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

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
# Fjalëkalimi në skedar, jo në rreshtin e komandës (ku duket te ps)
if mysqldump --version | grep -qi mariadb; then TLS='ssl'; GTID=''; else TLS='ssl-mode=REQUIRED'; GTID='--set-gtid-purged=OFF'; fi
case "$DB_HOST" in localhost | 127.0.0.1 | ::1) TLS='' ;; esac
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$(cnf_quote "$DB_USER")" "$(cnf_quote "$DB_PASS")" "$DB_HOST" "$DB_PORT" "$TLS" > "$WORK/db.cnf"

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

[ -z "$SKIP_DOCS" ] || exit 0

# ── Dokumentet ──
STORAGE=$(grep -E '^STORAGE_DIR=' "$ENV_FILE" | cut -d= -f2- | tr -d '"' || true)
STORAGE=${STORAGE:-/var/lib/kerkesaonline/storage}
[ -d "$STORAGE" ] || { echo "✗ Dosja e dokumenteve nuk u gjet: $STORAGE" >&2; exit 1; }
DOCS="$BACKUP_DIR/dokumentet"
mkdir -p "$DOCS"
chmod 700 "$DOCS"
SNAP="$DOCS/${STAMP}${LABEL:+_$LABEL}"
PREV=$(find "$DOCS" -mindepth 1 -maxdepth 1 -type d ! -name '*.tmp' | sort | tail -n 1)
echo "→ Dokumentet nga $STORAGE"
rm -rf "${SNAP:?}.tmp"
rsync -a --delete ${PREV:+--link-dest="$PREV"} "$STORAGE/" "$SNAP.tmp/"
# Kontrolli: i njëjti numër skedarësh si në burim
N_SRC=$(find "$STORAGE" -type f | wc -l)
N_DST=$(find "$SNAP.tmp" -type f | wc -l)
[ "$N_SRC" = "$N_DST" ] || { echo "✗ Kopja e dokumenteve nuk përputhet ($N_DST nga $N_SRC skedarë)" >&2; exit 1; }
mv "$SNAP.tmp" "$SNAP"
touch "$SNAP"
NEW=$(find "$SNAP" -type f -links 1 | wc -l)
echo "✓ $SNAP ($N_DST skedarë, $NEW të rinj; gjithsej në disk $(du -sh "$DOCS" | cut -f1))"

find "$DOCS" -mindepth 1 -maxdepth 1 -type d ! -name '????-??-01_*' ! -name '*.tmp' -mtime +"$KEEP_DAYS" -print -exec rm -rf {} + | sed 's/^/  fshihet /'
find "$DOCS" -mindepth 1 -maxdepth 1 -type d -name '????-??-01_*' ! -name '*.tmp' -mtime +"$((KEEP_MONTHS * 31))" -print -exec rm -rf {} + | sed 's/^/  fshihet /'
find "$DOCS" -mindepth 1 -maxdepth 1 -type d -name '*.tmp' -mmin +120 -exec rm -rf {} +
