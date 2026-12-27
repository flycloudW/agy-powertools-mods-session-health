#!/bin/sh
set -eu

PLUGIN_ID="agy-powertools-mods-session-health"
SOURCE_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
TARGET_DIR="${HOME}/.gemini/config/plugins/${PLUGIN_ID}"

mkdir -p "${TARGET_DIR}"

for rel in plugin.json LICENSE README.md assets lib sidecars; do
  src="${SOURCE_ROOT}/${rel}"
  dst="${TARGET_DIR}/${rel}"
  if [ ! -e "${src}" ]; then
    echo "[ptmod-health] Missing required plugin asset: ${rel}" >&2
    exit 1
  fi
  rm -rf "${dst}"
  cp -R "${src}" "${dst}"
done

echo "[ptmod-health] Installed to ${TARGET_DIR}"
echo "[ptmod-health] Read-only monitor: writes zero user data; requires Antigravity running with --remote-debugging-port=0 (shared with Agy Powertools)."
