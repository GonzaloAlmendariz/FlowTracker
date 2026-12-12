#!/usr/bin/env bash
# Instala ~/Applications/FlowTracker.app: un clic abre la versión de desarrollo
# (Vite + Electron, lo mismo que scripts/mac/FlowTracker-dev.command) sin ventana de terminal
# y con el ícono oficial. Los datos de uso diario viven en ese origen de desarrollo.
#
#   bash scripts/mac/instalar-lanzador-mac.sh
set -euo pipefail

PROYECTO="$(cd "$(dirname "$0")/../.." && pwd)"
APP="$HOME/Applications/FlowTracker.app"
SYNC_ORIGIN="https://flowtracker-private.flowtracker-gonzalo.workers.dev"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$PROYECTO/electron/assets/FlowTracker.icns" "$APP/Contents/Resources/FlowTracker.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>FlowTracker</string>
  <key>CFBundleDisplayName</key><string>FlowTracker</string>
  <key>CFBundleIdentifier</key><string>com.flowtracker.launcher</string>
  <key>CFBundleExecutable</key><string>FlowTracker</string>
  <key>CFBundleIconFile</key><string>FlowTracker</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>dev</string>
  <!-- El lanzador no ocupa el Dock: el ícono ahí es el de la ventana de Electron. -->
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/FlowTracker" <<LAUNCHER
#!/bin/zsh
# Las apps del Finder no heredan el PATH de la terminal.
export PATH="/opt/homebrew/bin:/usr/local/bin:\$PATH"
export FLOWTRACKER_SYNC_ORIGIN="$SYNC_ORIGIN"
LOG="\$HOME/Library/Logs/FlowTracker-dev.log"
cd "$PROYECTO" || exit 1

fallar() {
  osascript -e "display alert \"FlowTracker no pudo abrir\" message \"\$1\" as critical" >/dev/null
  exit 1
}

command -v node >/dev/null || fallar "No se encontró Node.js. Instálalo con: brew install node"
if [ ! -d node_modules/electron ]; then
  npm install >"\$LOG" 2>&1 || fallar "Falló npm install. Revisa \$LOG"
fi

node scripts/electron-dev.mjs >"\$LOG" 2>&1 || fallar "\$(tail -n 5 "\$LOG")"
LAUNCHER
chmod +x "$APP/Contents/MacOS/FlowTracker"

# Que el Finder y el Dock lean el ícono nuevo, no el que tenían en caché.
touch "$APP"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$APP" >/dev/null 2>&1 || true
echo "✓ $APP → $PROYECTO"
