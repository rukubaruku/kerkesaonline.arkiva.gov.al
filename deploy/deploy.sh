#!/usr/bin/env bash
# Ndërton dhe publikon versionin e ri. Ekzekutohet në serverin e aplikacioneve:
#   sudo /opt/arkiva-online/deploy/deploy.sh
set -euo pipefail

APP_DIR=/opt/arkiva-online
WEB_DIR=/var/www/arkiva-online
ENV_FILE=/etc/arkiva/api.env

cd "$APP_DIR"

echo "→ Instalimi i paketave"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
corepack enable >/dev/null 2>&1 || true
pnpm install --frozen-lockfile

echo "→ Ndërtimi"
pnpm build

echo "→ Migrimet e databazës"
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2-)"
export DATABASE_URL
pnpm --filter @arkiva/api exec prisma migrate deploy

echo "→ Publikimi i portalit"
mkdir -p "$WEB_DIR"
rsync -a --delete apps/portal/dist/ "$WEB_DIR/"

echo "→ Rinisja e API-t"
systemctl restart arkiva-api

for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "✓ Gati: API-ja punon dhe arrin databazën"
    exit 0
  fi
  sleep 1
done

echo "✗ API-ja nuk u përgjigj. Shikoni: journalctl -u arkiva-api -n 50" >&2
exit 1
