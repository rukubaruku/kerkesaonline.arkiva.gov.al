#!/usr/bin/env bash
# Instalon Node.js 22 vetëm për këtë projekt, në /opt/node-22.
# Node-i i sistemit (që përdorin aplikacionet e tjera) nuk preket.
#   sudo /opt/kerkesaonline/deploy/install-node.sh
set -euo pipefail

TARGET="${1:-/opt/node-22}"
BASE=https://nodejs.org/dist/latest-v22.x
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

FILE=$(curl -fsSL "$BASE/SHASUMS256.txt" | awk '/linux-x64\.tar\.xz$/ {print $2}')
[ -n "$FILE" ] || { echo "Nuk u gjet versioni i Node 22." >&2; exit 1; }

echo "→ Shkarkimi i $FILE"
curl -fsSL "$BASE/$FILE" -o "$TMP/$FILE"
curl -fsSL "$BASE/SHASUMS256.txt" | grep " $FILE\$" > "$TMP/SHASUMS256.txt"
(cd "$TMP" && sha256sum -c SHASUMS256.txt >/dev/null) || { echo "Kontrolli SHA256 dështoi." >&2; exit 1; }

rm -rf "$TARGET.new" && mkdir -p "$TARGET.new"
tar -xJf "$TMP/$FILE" -C "$TARGET.new" --strip-components=1
rm -rf "$TARGET" && mv "$TARGET.new" "$TARGET"

# pnpm (nëpërmjet corepack) instalohet brenda së njëjtës dosje
COREPACK_ENABLE_DOWNLOAD_PROMPT=0 "$TARGET/bin/corepack" enable --install-directory "$TARGET/bin"

echo "✓ $("$TARGET/bin/node" -v) në $TARGET (Node-i i sistemit: $(command -v node >/dev/null && node -v || echo 'nuk ka'))"
