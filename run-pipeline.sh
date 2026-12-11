#!/usr/bin/env bash
# YouTube Intelligent Scraper — Auto Pipeline
# Runs every 4 hours via cron. Scrapes all tracked channels,
# fetches transcripts, analyses with Claude, saves to Supabase.
#
# To install the cron job:
#   crontab -e
#   Add: 0 */4 * * * /Users/aryanchoubey/Documents/MasterClaude/projects/youtube-intelligent-scraper/run-pipeline.sh

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_FILE="$PROJECT_DIR/logs/pipeline.log"

mkdir -p "$PROJECT_DIR/logs"

echo "" >> "$LOG_FILE"
echo "=== Pipeline run: $(date '+%Y-%m-%d %H:%M:%S') ===" >> "$LOG_FILE"

cd "$PROJECT_DIR"

# Load nvm if available (needed for node in cron context)
export NVM_DIR="$HOME/.nvm"
if [ -f "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  source "$NVM_DIR/nvm.sh"
fi

# Run the pipeline — scrape all channels + analyse new videos
node src/cli/pipeline.js run --new-only --batch-size 5 >> "$LOG_FILE" 2>&1

echo "=== Done: $(date '+%Y-%m-%d %H:%M:%S') ===" >> "$LOG_FILE"
