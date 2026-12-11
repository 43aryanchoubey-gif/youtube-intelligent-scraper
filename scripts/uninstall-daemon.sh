#!/usr/bin/env bash
# uninstall-daemon.sh — removes the LaunchAgent and stops the daemon

set -euo pipefail

LABEL="com.youtube-intelligent-scraper.transcript-daemon"
PLIST_FILE="$HOME/Library/LaunchAgents/$LABEL.plist"

if [[ ! -f "$PLIST_FILE" ]]; then
  echo "Daemon not installed (plist not found)."
  exit 0
fi

launchctl unload "$PLIST_FILE" 2>/dev/null && echo "Stopped daemon." || echo "Daemon was not running."
rm -f "$PLIST_FILE"
echo "Removed $PLIST_FILE"
echo "Uninstall complete. Log file kept at: $HOME/Library/Logs/yt-transcript-daemon.log"
