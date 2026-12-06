#!/usr/bin/env bash
# Menaxhimi i punonjësve të panelit. Shembuj:
#   sudo /opt/kerkesaonline/deploy/staff.sh shto emri@arkiva.gov.al Emri Mbiemri ADMIN
#   sudo /opt/kerkesaonline/deploy/staff.sh fjalekalim emri@arkiva.gov.al
#   sudo /opt/kerkesaonline/deploy/staff.sh lista
set -euo pipefail
ENV_FILE=/etc/kerkesaonline/api.env
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
export DATABASE_URL
cd /opt/kerkesaonline/apps/api
exec /opt/node-22/bin/node dist/cli/staff.js "$@"
