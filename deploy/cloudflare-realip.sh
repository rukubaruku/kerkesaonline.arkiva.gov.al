#!/usr/bin/env bash
# Krijon /etc/nginx/snippets/kerkesaonline-cloudflare-realip.conf me IP-të aktuale të Cloudflare.
# Me to, Nginx dhe API-ja shohin IP-në reale të qytetarit edhe kur proxy i Cloudflare
# (reja portokalli) është aktiv. Pa proxy, ky konfigurim nuk ndikon në asgjë.
#   sudo /opt/kerkesaonline/deploy/cloudflare-realip.sh
set -euo pipefail

OUT=/etc/nginx/snippets/kerkesaonline-cloudflare-realip.conf
TMP=$(mktemp)

v4=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4)
v6=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6)

{
  echo "# Gjeneruar nga cloudflare-realip.sh më $(date -I)"
  for ip in $v4 $v6; do echo "set_real_ip_from $ip;"; done
  echo "real_ip_header CF-Connecting-IP;"
} > "$TMP"

# Kontroll i thjeshtë që lista nuk është bosh
if [ "$(grep -c set_real_ip_from "$TMP")" -lt 10 ]; then
  echo "Lista e IP-ve të Cloudflare duket e paplotë; nuk u ndryshua asgjë." >&2
  rm -f "$TMP"; exit 1
fi

install -m 644 "$TMP" "$OUT" && rm -f "$TMP"
echo "✓ $OUT u përditësua ($(grep -c set_real_ip_from "$OUT") rrjete)"
