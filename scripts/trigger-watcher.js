#!/usr/bin/env node
/**
 * trigger-watcher.js — Polls Supabase every 20s for pipeline triggers
 * When the web UI "Run Analysis" button is clicked, this script detects it
 * within 20 seconds and runs auto-pipeline.sh using claude -p (no API key needed).
 *
 * Start manually: node scripts/trigger-watcher.js
 * Runs as Mac LaunchAgent (auto-starts on login): node scripts/trigger-watcher.js --install
 */

import { createClient } from '@supabase/supabase-js'
import { execFile } from 'child_process'
import { fileURLToPath } from 'url'
import path from 'path'
import dotenv from 'dotenv'

dotenv.config()

const PROJECT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PIPELINE_SCRIPT = path.join(PROJECT_DIR, 'scripts', 'auto-pipeline.sh')
const POLL_INTERVAL_MS = 20_000

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
)

let isRunning = false
let lastSeenTrigger = null

function runPipeline(triggeredBy) {
  if (isRunning) {
    console.log(`[watcher] Pipeline already running — ignoring trigger from ${triggeredBy}`)
    return
  }

  isRunning = true
  console.log(`[watcher] 🚀 Triggered by: ${triggeredBy}`)

  supabase.from('settings').upsert(
    { key: 'pipeline_running', value: 'true', updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  ).then(() => {})

  execFile('bash', [PIPELINE_SCRIPT], { cwd: PROJECT_DIR }, (error, stdout, stderr) => {
    isRunning = false
    if (error) {
      console.error(`[watcher] ❌ Pipeline error: ${error.message}`)
    } else {
      console.log(`[watcher] ✅ Pipeline complete`)
    }
    if (stdout) process.stdout.write(stdout)
    if (stderr) process.stderr.write(stderr)

    supabase.from('settings').upsert(
      { key: 'pipeline_running', value: 'false', updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    ).then(() => {})
  })
}

async function poll() {
  try {
    const { data } = await supabase
      .from('settings')
      .select('value, updated_at')
      .eq('key', 'pipeline_trigger')
      .single()

    if (!data) return

    // First run — record current value, don't fire
    if (lastSeenTrigger === null) {
      lastSeenTrigger = data.value
      console.log(`[watcher] Initialised — last trigger: ${data.value}`)
      return
    }

    // New trigger detected
    if (data.value !== lastSeenTrigger) {
      lastSeenTrigger = data.value
      runPipeline(data.value)
    }
  } catch (err) {
    console.error(`[watcher] Poll error: ${err.message}`)
  }
}

async function start() {
  console.log('[watcher] 👀 Watching for pipeline triggers (polling every 20s)...')
  console.log(`[watcher] Project: ${PROJECT_DIR}`)

  // Poll immediately, then on interval
  await poll()
  const interval = setInterval(poll, POLL_INTERVAL_MS)

  process.on('SIGINT', () => {
    clearInterval(interval)
    console.log('\n[watcher] Stopped.')
    process.exit(0)
  })
}

// ── --install: register as Mac LaunchAgent ────────────────────────────────────
if (process.argv[2] === '--install') {
  const { writeFileSync, mkdirSync } = await import('fs')
  const plistPath = `${process.env.HOME}/Library/LaunchAgents/com.youtube-scraper.watcher.plist`
  const nodePath = process.execPath
  const scriptPath = path.join(PROJECT_DIR, 'scripts', 'trigger-watcher.js')
  const logsDir = path.join(PROJECT_DIR, 'logs')

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.youtube-scraper.watcher</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodePath}</string>
    <string>${scriptPath}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${PROJECT_DIR}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${logsDir}/watcher.log</string>
  <key>StandardErrorPath</key>
  <string>${logsDir}/watcher-error.log</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/usr/local/bin:/usr/bin:/bin:/opt/homebrew/bin:${path.dirname(nodePath)}</string>
    <key>HOME</key>
    <string>${process.env.HOME}</string>
    <key>NVM_DIR</key>
    <string>${process.env.HOME}/.nvm</string>
  </dict>
</dict>
</plist>`

  mkdirSync(logsDir, { recursive: true })
  writeFileSync(plistPath, plist)
  console.log(`✅ LaunchAgent installed: ${plistPath}`)
  console.log(`Run: launchctl load ${plistPath}`)
  process.exit(0)
}

start().catch(err => {
  console.error('[watcher] Fatal:', err.message)
  process.exit(1)
})
