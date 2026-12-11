/**
 * daemon.mjs — Background transcript processor
 *
 * Runs continuously, checks for new videos every 30 minutes,
 * processes them automatically. Designed to run as a macOS LaunchAgent
 * (starts at login, restarts on crash, runs forever).
 *
 * Install as background service:
 *   node scripts/install-daemon.sh   (or run install-daemon.sh directly)
 *
 * Run manually (foreground, Ctrl+C to stop):
 *   node scripts/daemon.mjs
 *
 * Env vars:
 *   APP_URL       — deployed app URL
 *   DELAY_MS      — ms between videos (default 1200)
 *   CHECK_EVERY   — minutes between full checks (default 30)
 *   LOG_FILE      — path to log file (default: logs to stdout)
 */

import { appendFileSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

const APP_URL     = process.env.APP_URL ?? 'https://youtubeintelligent-scraper.netlify.app'
const DELAY_MS    = parseInt(process.env.DELAY_MS ?? '1200', 10)
const CHECK_EVERY = parseInt(process.env.CHECK_EVERY ?? '30', 10) * 60 * 1000
const LOG_FILE    = process.env.LOG_FILE ?? null

// Android InnerTube client — same approach as the youtube-transcript npm package.
// This endpoint returns caption tracks directly without bot-detection or signing issues.
const ANDROID_VERSION = '20.10.38'
const ANDROID_UA = `com.google.android.youtube/${ANDROID_VERSION} (Linux; U; Android 14)`
const ANDROID_CTX = { client: { clientName: 'ANDROID', clientVersion: ANDROID_VERSION } }
const WEB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// ── Logging ────────────────────────────────────────────────────────────────────
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`
  console.log(line)
  if (LOG_FILE) {
    try { appendFileSync(LOG_FILE, line + '\n') } catch { /* ignore */ }
  }
}

// ── Transcript fetching (residential IP — never blocked) ───────────────────────
function decodeEntities(s) {
  return s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&apos;/g,"'")
    .replace(/&#x([0-9a-fA-F]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16)))
    .replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(parseInt(d,10)))
}
function parseXmlCaptions(xml) {
  // Format A: <text start="..." dur="...">content</text>
  const textTags = [...xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
  if (textTags.length) {
    return textTags.map(m => decodeEntities(m[1].trim())).filter(Boolean).join(' ')
  }
  // Format B (Android/timedtext v3): <p t="..."><s ...>word</s></p>
  const lines = []
  for (const para of xml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const words = [...para[1].matchAll(/<s[^>]*>([^<]+)<\/s>/g)].map(s => s[1])
    const line = decodeEntities(words.join('').trim())
    if (line) lines.push(line)
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim()
}

async function fetchCaptionFromTracks(tracks) {
  const track = tracks.find(t=>t.languageCode==='en'&&t.kind!=='asr')
    ?? tracks.find(t=>t.languageCode==='en')
    ?? tracks.find(t=>t.languageCode?.startsWith('en'))
    ?? tracks[0]
  if (!track?.baseUrl) return null
  // Try XML format
  const res = await fetch(track.baseUrl, { headers: { 'User-Agent': ANDROID_UA } })
  if (!res.ok) return null
  const xml = await res.text()
  if (!xml || xml.length < 50) return null
  return parseXmlCaptions(xml) || null
}

async function fetchTranscript(videoId) {
  // Strategy 1: Android InnerTube player endpoint — returns captionTracks directly,
  // no BotGuard, no signature issues. Same technique as the youtube-transcript npm package.
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': ANDROID_UA },
      body: JSON.stringify({ context: ANDROID_CTX, videoId })
    })
    if (res.ok) {
      const data = await res.json()
      const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks
      if (Array.isArray(tracks) && tracks.length) {
        const text = await fetchCaptionFromTracks(tracks)
        if (text) return { text, source: 'android-player' }
      }
    }
  } catch { /* fall through */ }

  // Strategy 2: Web watch page (fallback — parses ytInitialPlayerResponse)
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: { 'User-Agent': WEB_UA, 'Accept-Language': 'en-US,en;q=0.9' }
    })
    if (res.ok) {
      const html = await res.text()
      const idx = html.indexOf('"captionTracks"')
      if (idx !== -1) {
        // Quick regex extract instead of JSON parsing the full 500KB response
        const slice = html.slice(idx, idx + 8000)
        const m = slice.match(/"baseUrl":"(https:\/\/www\.youtube\.com\/api\/timedtext[^"]+)"/)
        if (m) {
          const baseUrl = m[1].replace(/\\u0026/g, '&').replace(/\\/g, '')
          const captRes = await fetch(baseUrl, { headers: { 'User-Agent': WEB_UA } })
          if (captRes.ok) {
            const xml = await captRes.text()
            const text = parseXmlCaptions(xml)
            if (text) return { text, source: 'watchpage' }
          }
        }
      }
    }
  } catch { /* fall through */ }

  return null
}

async function saveTranscript(videoId, text) {
  const res = await fetch(`${APP_URL}/api/transcripts/bookmarklet`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ videoId, text })
  })
  if (!res.ok) throw new Error(`Save failed: ${res.status}`)
  return (await res.json()).wordCount
}

// ── Priority queue — on-demand requests from the UI ───────────────────────────
async function processPending() {
  let videos
  try {
    const res = await fetch(`${APP_URL}/api/videos/missing-transcripts?pending=1&limit=20`, {
      headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
    })
    const d = await res.json()
    videos = d.videos ?? []
  } catch { return }

  if (videos.length === 0) return

  log(`[PRIORITY] ${videos.length} video(s) requested from UI`)
  for (const { id, title } of videos) {
    try {
      const result = await fetchTranscript(id)
      if (!result) {
        log(`[PRIORITY] SKIP  ${title?.slice(0,60)??id} — no captions`)
        // Clear pending flag so UI stops waiting
        await fetch(`${APP_URL}/api/transcripts/bookmarklet`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoId: id, text: null, clearPending: true })
        }).catch(() => {})
      } else {
        const wordCount = await saveTranscript(id, result.text)
        log(`[PRIORITY] SAVED ${title?.slice(0,60)??id} — ${wordCount} words (${result.source})`)
      }
    } catch (e) {
      log(`[PRIORITY] ERR   ${title?.slice(0,60)??id} — ${e.message}`)
    }
  }
}

// ── One processing cycle ───────────────────────────────────────────────────────
async function runCycle() {
  log('Checking for videos without transcripts…')
  let videos
  try {
    const res = await fetch(`${APP_URL}/api/videos/missing-transcripts?limit=500`, {
      headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
    })
    const d = await res.json()
    videos = d.videos ?? []
  } catch (e) {
    log(`Failed to fetch video list: ${e.message}`)
    return
  }

  if (videos.length === 0) {
    log('All videos have transcripts — nothing to do')
    return
  }

  log(`Found ${videos.length} videos to process`)
  let saved=0, skipped=0, failed=0

  for (let i=0; i<videos.length; i++) {
    const { id, title } = videos[i]
    try {
      const result = await fetchTranscript(id)
      if (!result) {
        skipped++
        log(`[${i+1}/${videos.length}] SKIP  ${title?.slice(0,60)??id} — no captions`)
      } else {
        const wordCount = await saveTranscript(id, result.text)
        saved++
        log(`[${i+1}/${videos.length}] SAVED ${title?.slice(0,60)??id} — ${wordCount} words (${result.source})`)
      }
    } catch (e) {
      failed++
      log(`[${i+1}/${videos.length}] ERR   ${title?.slice(0,60)??id} — ${e.message}`)
    }
    if (i < videos.length-1) await new Promise(r => setTimeout(r, DELAY_MS))
  }

  log(`Cycle complete — saved:${saved} skipped:${skipped} errors:${failed}`)
}

// ── Main loop ──────────────────────────────────────────────────────────────────
async function main() {
  log(`Daemon started — app: ${APP_URL}, check every ${CHECK_EVERY/60000}min, priority queue every 30s`)

  // Priority queue loop — runs every 30s independently
  const priorityLoop = async () => {
    while (true) {
      try { await processPending() } catch { /* ignore */ }
      await new Promise(r => setTimeout(r, 30_000))
    }
  }
  priorityLoop()

  while (true) {
    try {
      await runCycle()
    } catch (e) {
      log(`Cycle error: ${e.message}`)
    }
    log(`Next check in ${CHECK_EVERY/60000} minutes`)
    await new Promise(r => setTimeout(r, CHECK_EVERY))
  }
}

main()
