#!/usr/bin/env bash
# Kalon databazën e Kërkesave Online në serverin e aplikacioneve (MySQL lokal, vetëm 127.0.0.1).
#   sudo /opt/kerkesaonline/deploy/local-db.sh
#
# Çfarë bën:
#   1. instalon MySQL Server nëse mungon (nëse ekziston, e përdor pa ndryshuar databazat e tjera);
#   2. krijon databazën kerkesa_online dhe përdoruesin kerkesaonline@localhost me fjalëkalim të ri;
#   3. ndal API-n, kopjon të dhënat nga databaza aktuale (DATABASE_URL te api.env) në atë lokale;
#   4. kalon api.env te databaza lokale (kopja e vjetër ruhet si api.env.para-db-lokale) dhe rinis API-n.
# Databaza e vjetër në serverin tjetër nuk preket: mbetet si rezervë.
set -euo pipefail

ENV_FILE=${ENV_FILE:-/etc/kerkesaonline/api.env}
DB_NAME=${DB_NAME:-kerkesa_online}
DB_USER=${DB_USER:-kerkesaonline}
SERVICE=${SERVICE:-kerkesaonline-api}
HEALTH=${HEALTH:-http://127.0.0.1:3000/api/health}
SYSTEMCTL=${SYSTEMCTL:-systemctl}
WORK=$(mktemp -d /root/kerkesaonline-db.XXXXXX)
chmod 700 "$WORK"

[ "$(id -u)" = 0 ] || { echo "Ekzekutojeni si root (sudo)." >&2; exit 1; }
[ -f "$ENV_FILE" ] || { echo "Mungon $ENV_FILE" >&2; exit 1; }

# ── Databaza aktuale ──
OLD_URL=$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"')
re='^mysql://([^:]+):([^@]+)@([^:/]+)(:([0-9]+))?/([^?]+)'
[[ $OLD_URL =~ $re ]] || { echo "DATABASE_URL nuk lexohet: format i papritur." >&2; exit 1; }
OLD_USER=${BASH_REMATCH[1]} OLD_PASS=${BASH_REMATCH[2]} OLD_HOST=${BASH_REMATCH[3]} OLD_PORT=${BASH_REMATCH[5]:-3306} OLD_DB=${BASH_REMATCH[6]}
case "$OLD_HOST" in
  localhost | 127.0.0.1 | ::1) echo "Databaza është tashmë lokale ($OLD_HOST). Asgjë për të bërë."; exit 0 ;;
esac
echo "→ Databaza aktuale: $OLD_DB në $OLD_HOST:$OLD_PORT"

# ── 1. MySQL lokal ──
if ! command -v mysqld >/dev/null 2>&1; then
  echo "→ Instalimi i MySQL Server"
  DEBIAN_FRONTEND=noninteractive apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mysql-server
else
  echo "→ MySQL ekziston në këtë server; do të përdoret pa prekur databazat e tjera"
fi
systemctl enable --now mysql >/dev/null 2>&1 || systemctl enable --now mariadb >/dev/null 2>&1 || service mysql start

# Në Ubuntu, root i MySQL hyn me socket (auth_socket) kur komanda ekzekutohet si root i sistemit
ROOT_MYSQL=(mysql --protocol=socket -uroot)
"${ROOT_MYSQL[@]}" -e 'SELECT 1' >/dev/null 2>&1 || {
  echo "Root i MySQL nuk hyn pa fjalëkalim. Shkruani fjalëkalimin e root-it të MySQL:"
  ROOT_MYSQL=(mysql -uroot -p)
}

# Pa mbishkruar të dhëna: databaza lokale duhet të jetë bosh
EXISTING=$("${ROOT_MYSQL[@]}" -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB_NAME'")
[ "$EXISTING" = 0 ] || { echo "Databaza lokale $DB_NAME ka tashmë $EXISTING tabela. U ndal, që të mos mbishkruhet asgjë." >&2; exit 1; }

NEW_PASS=$(openssl rand -hex 24)
echo "→ Databaza $DB_NAME dhe përdoruesi $DB_USER@localhost"
"${ROOT_MYSQL[@]}" <<SQL
CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$NEW_PASS';
CREATE USER IF NOT EXISTS '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$NEW_PASS';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$NEW_PASS';
ALTER USER '$DB_USER'@'127.0.0.1' IDENTIFIED BY '$NEW_PASS';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON \`$DB_NAME\`.* TO '$DB_USER'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL

# Fjalëkalimet kalojnë me skedarë konfigurimi (jo në rreshtin e komandës, ku duken te ps)
# MySQL: ssl-mode=REQUIRED; MariaDB: ssl (pa verifikim certifikate, si API-ja me sslaccept)
if mysql --version | grep -qi mariadb; then TLS='ssl'; GTID=''; else TLS='ssl-mode=REQUIRED'; GTID='--set-gtid-purged=OFF'; fi
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n%s\n' "$OLD_USER" "$OLD_PASS" "$OLD_HOST" "$OLD_PORT" "$TLS" > "$WORK/old.cnf"
printf '[client]\nuser=%s\npassword=%s\nhost=127.0.0.1\nport=3306\n' "$DB_USER" "$NEW_PASS" > "$WORK/new.cnf"
chmod 600 "$WORK"/*.cnf

# ── 2. Kopjimi i të dhënave ──
echo "→ Ndalimi i API-t (që të mos shkruhen të dhëna gjatë kopjimit)"
$SYSTEMCTL stop "$SERVICE" || true
restart_old() { echo "✗ Dështoi. API-ja rinis me databazën e vjetër." >&2; $SYSTEMCTL start "$SERVICE" || true; }
trap restart_old ERR

echo "→ Eksporti nga $OLD_HOST"
mysqldump --defaults-extra-file="$WORK/old.cnf" --single-transaction --skip-add-locks --no-tablespaces \
  $GTID --default-character-set=utf8mb4 "$OLD_DB" > "$WORK/dump.sql"
echo "  $(du -h "$WORK/dump.sql" | cut -f1)"

echo "→ Importi në databazën lokale"
mysql --defaults-extra-file="$WORK/new.cnf" --default-character-set=utf8mb4 "$DB_NAME" < "$WORK/dump.sql"

# Kontrolli: i njëjti numër rreshtash në çdo tabelë
echo "→ Krahasimi i tabelave"
DIFF=0
for t in $(mysql --defaults-extra-file="$WORK/old.cnf" -N -e "SELECT table_name FROM information_schema.tables WHERE table_schema='$OLD_DB' AND table_type='BASE TABLE'"); do
  a=$(mysql --defaults-extra-file="$WORK/old.cnf" -N -e "SELECT COUNT(*) FROM \`$OLD_DB\`.\`$t\`")
  b=$(mysql --defaults-extra-file="$WORK/new.cnf" -N -e "SELECT COUNT(*) FROM \`$DB_NAME\`.\`$t\`")
  if [ "$a" != "$b" ]; then echo "  ✗ $t: $a ≠ $b"; DIFF=1; else printf '  ✓ %-28s %s\n' "$t" "$a"; fi
done
[ "$DIFF" = 0 ] || { echo "Numri i rreshtave nuk përputhet." >&2; false; }

# ── 3. Kalimi i konfigurimit ──
echo "→ api.env te databaza lokale (kopja e vjetër: $ENV_FILE.para-db-lokale)"
cp -p "$ENV_FILE" "$ENV_FILE.para-db-lokale"
NEW_URL="mysql://$DB_USER:$NEW_PASS@127.0.0.1:3306/$DB_NAME"
sed -i "s|^DATABASE_URL=.*|DATABASE_URL=\"$NEW_URL\"|" "$ENV_FILE"

$SYSTEMCTL start "$SERVICE"
trap - ERR
for i in $(seq 1 30); do
  if curl -fsS "$HEALTH" >/dev/null 2>&1; then
    rm -rf "$WORK"
    echo "✓ Gati: API-ja punon me databazën lokale $DB_NAME."
    echo "  Databaza e vjetër në $OLD_HOST nuk u prek; mbajeni si rezervë derisa të siguroheni që gjithçka punon."
    exit 0
  fi
  sleep 1
done

echo "✗ API-ja nuk u përgjigj me databazën e re. Kthehet konfigurimi i vjetër." >&2
cp -p "$ENV_FILE.para-db-lokale" "$ENV_FILE"
$SYSTEMCTL restart "$SERVICE"
echo "  Shikoni: journalctl -u $SERVICE -n 50. Eksporti mbetet te $WORK." >&2
exit 1
