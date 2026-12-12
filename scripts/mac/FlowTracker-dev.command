#!/usr/bin/env bash
# FlowTracker — lanzador Electron de desarrollo para macOS.
set -euo pipefail

cd "$(dirname "$0")/../.."

pausar_y_salir() {
  echo ""
  echo "Presiona Enter para cerrar esta ventana…"
  read -r
  exit "${1:-1}"
}

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "❌ FlowTracker necesita Node.js y npm para el modo de desarrollo."
  echo "   Instala la versión LTS desde https://nodejs.org."
  pausar_y_salir 1
fi

echo "✓ Node $(node -v) · npm v$(npm -v)"

if [ ! -d "node_modules/electron" ]; then
  echo "→ Instalando dependencias de FlowTracker…"
  npm install || pausar_y_salir 1
fi

FLOWTRACKER_SYNC_ORIGIN="${FLOWTRACKER_SYNC_ORIGIN:-https://flowtracker-private.flowtracker-gonzalo.workers.dev}"
export FLOWTRACKER_SYNC_ORIGIN

echo "✓ Captura móvil: $FLOWTRACKER_SYNC_ORIGIN"
echo "▶ Abriendo FlowTracker como aplicación Electron…"
npm run desktop:dev || pausar_y_salir 1
