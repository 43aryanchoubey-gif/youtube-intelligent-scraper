#!/usr/bin/env bash
# install-daemon.sh — installs daemon.mjs as a macOS LaunchAgent
#
# The LaunchAgent:
#   - Starts automatically at login
#   - Restarts automatically if it crashes
#   - Runs forever in the background
#   - Logs to ~/Library/Logs/yt-transcript-daemon.log
#
# Usage:
#   bash scripts/install-daemon.sh
#
# To uninstall:
#   bash scripts/uninstall-daemon.sh

set -euo pipefail

LABEL="com.youtube-intelligent-scraper.transcript-daemon"
PLIST_DIR="$HOME/Library/LaunchAgents"
PLIST_FILE="$PLIST_DIR/$LABEL.plist"
LOG_FILE="$HOME/Library/Logs/yt-transcript-daemon.log"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DAEMON_SCRIPT="$SCRIPT_DIR/daemon.mjs"

# Resolve node binary path
NODE_BIN="$(which node)"
if [[ -z "$NODE_BIN" ]]; then
  # Check common nvm/homebrew locations
  for p in "$HOME/.nvm/versions/node/$(ls "$HOME/.nvm/versions/node/" 2>/dev/null | sort -V | tail -1)/bin/node" \
            "/opt/homebrew/bin/node" "/usr/local/bin/node"; do
    [[ -x "$p" ]] && NODE_BIN="$p" && break
  done
fi

if [[ -z "$NODE_BIN" ]]; then
  echo "❌  Could not find node. Install Node.js first (https://nodejs.org)."
  exit 1
fi

echo "✅  Using node: $NODE_BIN"
echo "✅  Daemon script: $DAEMON_SCRIPT"
echo "✅  Log file: $LOG_FILE"

# Check APP_URL env var
if [[ -z "${APP_URL:-}" ]]; then
  read -rp "Enter your deployed app URL [https://youtubeintelligent-scraper.netlify.app]: " APP_URL
  APP_URL="${APP_URL:-https://youtubeintelligent-scraper.netlify.app}"
fi

echo "✅  App URL: $APP_URL"

mkdir -p "$PLIST_DIR"

cat > "$PLIST_FILE" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>

  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$DAEMON_SCRIPT</string>
  </array>

  <key>EnvironmentVariables</key>
  <dict>
    <key>APP_URL</key>
    <string>$APP_URL</string>
    <key>DELAY_MS</key>
    <string>1200</string>
    <key>CHECK_EVERY</key>
    <string>30</string>
    <key>LOG_FILE</key>
    <string>$LOG_FILE</string>
  </dict>

  <!-- Start at login -->
  <key>RunAtLoad</key>
  <true/>

  <!-- Auto-restart on crash -->
  <key>KeepAlive</key>
  <true/>

  <!-- Throttle restarts: wait 60s before restarting after crash -->
  <key>ThrottleInterval</key>
  <integer>60</integer>

  <key>StandardOutPath</key>
  <string>$LOG_FILE</string>
  <key>StandardErrorPath</key>
  <string>$LOG_FILE</string>
</dict>
</plist>
PLIST

# Unload any existing instance first
launchctl unload "$PLIST_FILE" 2>/dev/null || true

# Load (starts immediately)
launchctl load "$PLIST_FILE"

echo ""
echo "✅  Daemon installed and started!"
echo ""
echo "   Status:   launchctl list | grep yt-transcript"
echo "   Logs:     tail -f $LOG_FILE"
echo "   Stop:     launchctl unload $PLIST_FILE"
echo "   Remove:   bash $SCRIPT_DIR/uninstall-daemon.sh"
echo ""

# Show initial log
sleep 2
if [[ -f "$LOG_FILE" ]]; then
  echo "--- Recent log ---"
  tail -20 "$LOG_FILE"
fi
