#!/bin/sh
set -eu

PLUGIN_ID="agy-powertools-mods-session-health"
PLUGIN_DIR="${HOME}/.gemini/config/plugins/${PLUGIN_ID}"

if [ -d "${PLUGIN_DIR}" ]; then
  rm -rf "${PLUGIN_DIR}"
  echo "[ptmod-health] Removed plugin directory: ${PLUGIN_DIR}"
else
  echo "[ptmod-health] Plugin directory not found: ${PLUGIN_DIR}"
fi
