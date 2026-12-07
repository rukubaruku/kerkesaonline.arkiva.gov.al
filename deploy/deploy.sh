#!/usr/bin/env bash
# Ndërton dhe publikon versionin e ri. Ekzekutohet në serverin e aplikacioneve:
#   sudo /opt/kerkesaonline/deploy/deploy.sh
set -euo pipefail

# Node 22 i këtij projekti (install-node.sh), jo Node-i i sistemit
NODE_DIR=/opt/node-22
export PATH="$NODE_DIR/bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
[ -x "$NODE_DIR/bin/node" ] || { echo "Mungon $NODE_DIR. Ekzekutoni më parë deploy/install-node.sh" >&2; exit 1; }

APP_DIR=/opt/kerkesaonline
WEB_DIR=/var/www/kerkesaonline
ENV_FILE=/etc/kerkesaonline/api.env

cd "$APP_DIR"

echo "→ Instalimi i paketave"
pnpm install --frozen-lockfile

echo "→ Ndërtimi"
pnpm build

echo "→ Migrimet e databazës"
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2-)"
export DATABASE_URL
pnpm --filter @arkiva/api exec prisma migrate deploy

echo "→ Publikimi i portalit"
# Kopjohet në një dosje të re dhe zëvendësohet menjëherë, që vizitorët të mos shohin gjysmë versioni
rm -rf "$WEB_DIR.new" && cp -a apps/portal/dist "$WEB_DIR.new"
chmod -R a+rX "$WEB_DIR.new"
[ -d "$WEB_DIR" ] && mv "$WEB_DIR" "$WEB_DIR.old"
mv "$WEB_DIR.new" "$WEB_DIR" && rm -rf "$WEB_DIR.old"

# Skedarët e të dhënave bankare të faturës: krijohen bosh vetëm herën e parë, pastaj i plotëson arkivi
bank_template() {
  [ -e "$1" ] && return 0
  {
    echo "# Të dhënat bankare për pagesat $2, siç do të shtypen në faturë."
    echo "# Shkruajini poshtë këtyre rreshtave, një të dhënë për rresht"
    echo "# (p.sh. banka, dega, kodi i degës, nr. i llogarisë, IBAN$3)."
    echo "# Për disa banka, lini një rresht bosh mes tyre."
    echo "# Rreshtat që nisin me # nuk shtypen. Ndryshimet vlejnë menjëherë, pa rinisje."
    echo
  } > "$1"
  chown root:kerkesaonline "$1" && chmod 640 "$1"
  echo "  u krijua $1 (plotësojeni me të dhënat bankare)"
}
bank_template /etc/kerkesaonline/banka-shqiperi.txt "brenda Shqipërisë" ""
bank_template /etc/kerkesaonline/banka-jashte.txt "nga jashtë Shqipërisë" ", SWIFT/BIC"

echo "→ Rinisja e API-t"
systemctl restart kerkesaonline-api

for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "✓ Gati: API-ja punon dhe arrin databazën"
    exit 0
  fi
  sleep 1
done

echo "✗ API-ja nuk u përgjigj. Shikoni: journalctl -u kerkesaonline-api -n 50" >&2
exit 1
