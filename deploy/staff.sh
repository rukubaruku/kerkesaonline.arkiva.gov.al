#!/usr/bin/env bash
# Vetëm për emergjenca; punonjësit menaxhohen nga paneli (Punonjësit). Shembuj:
#   sudo /opt/kerkesaonline/deploy/staff.sh superadmin emri@arkiva.gov.al Emri Mbiemri
#   sudo /opt/kerkesaonline/deploy/staff.sh rikuperim emri@arkiva.gov.al
#   sudo /opt/kerkesaonline/deploy/staff.sh lista
set -euo pipefail
ENV_FILE=/etc/kerkesaonline/api.env
DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
export DATABASE_URL
cd /opt/kerkesaonline/apps/api
exec /opt/node-22/bin/node dist/cli/staff.js "$@"
