#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# auto-pipeline.sh — Scrape + Analyse using claude -p (no API key needed)
# Run manually: bash scripts/auto-pipeline.sh
# Cron (every 4 hours): crontab -e → 0 */4 * * * /path/to/scripts/auto-pipeline.sh
# ─────────────────────────────────────────────────────────────────────────────

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$PROJECT_DIR/logs"
LOG_FILE="$LOG_DIR/pipeline-$(date +%Y-%m-%d).log"

mkdir -p "$LOG_DIR"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG_FILE"
}

log "═══════════════════════════════════════════════════════"
log "🚀 Pipeline started"
log "═══════════════════════════════════════════════════════"

cd "$PROJECT_DIR" || { log "❌ Cannot cd to $PROJECT_DIR"; exit 1; }

# Load nvm so node is available in cron context
export NVM_DIR="$HOME/.nvm"
[ -f "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh"

# Load .env
if [ -f ".env" ]; then
  set -a
  source .env
  set +a
fi

# ── Step 1: Scrape all channels ──────────────────────────────────────────────
log "📺 Step 1: Scraping channels..."
node src/cli/pipeline.js run 2>&1 | tee -a "$LOG_FILE"
SCRAPE_EXIT=$?
if [ $SCRAPE_EXIT -ne 0 ]; then
  log "⚠️  Scraper exited with code $SCRAPE_EXIT — continuing to analysis"
fi

# ── Step 2: Analyse with claude -p (all users) ───────────────────────────────
log ""
log "🤖 Step 2: Analysing videos with claude -p..."
node src/cli/terminal-analyze.js run 2>&1 | tee -a "$LOG_FILE"
ANALYZE_EXIT=$?

if [ $ANALYZE_EXIT -eq 0 ]; then
  log "✅ Analysis complete"
else
  log "❌ Analysis exited with code $ANALYZE_EXIT"
fi

log "═══════════════════════════════════════════════════════"
log "🏁 Pipeline finished"
log "═══════════════════════════════════════════════════════"
