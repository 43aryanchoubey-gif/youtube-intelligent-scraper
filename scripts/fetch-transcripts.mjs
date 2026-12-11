/**
 * fetch-transcripts.mjs
 *
 * Run on YOUR local machine (residential IP — YouTube never blocks this).
 * Fetches transcripts for all videos that don't have one yet, then posts
 * them to your deployed app API.
 *
 * For videos with NO captions, falls back to Groq Whisper transcription
 * (downloads audio locally via yt-dlp, sends to Groq API).
 *
 * Usage:
 *   node scripts/fetch-transcripts.mjs
 *
 * Optional env vars:
 *   APP_URL       — deployed app (default: https://youtubeintelligent-scraper.netlify.app)
 *   LIMIT         — max videos per run (default: 50)
 *   DELAY_MS      — ms between requests (default: 1500)
 *   GROQ_API_KEY  — enables Whisper fallback for caption-less videos
 *   YTDLP_PATH    — path to yt-dlp binary (default: yt-dlp)
 */

import { execFile } from 'child_process'
import { promisify } from 'util'
import { readFile, unlink, mkdtemp } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { createReadStream } from 'fs'

const execFileAsync = promisify(execFile)

const APP_URL = process.env.APP_URL ?? 'https://youtubeintelligent-scraper.netlify.app'
const LIMIT = parseInt(process.env.LIMIT ?? '50', 10)
const DELAY_MS = parseInt(process.env.DELAY_MS ?? '1500', 10)
const GROQ_API_KEY = process.env.GROQ_API_KEY ?? ''
const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms))
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function parseXml(xml) {
  const segs = []
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const d = decodeEntities(m[1].trim())
    if (d) segs.push(d)
  }
  if (segs.length) return segs.join(' ')
  for (const m of xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)) {
    const ss = [...m[1].matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const t = ss.length ? ss.map(s => s[1]).join('') : m[1].replace(/<[^>]+>/g, '')
    const d = decodeEntities(t.trim())
    if (d) segs.push(d)
  }
  return segs.join(' ')
}

async function fetchTranscript(videoId) {
  // Strategy 1: direct timedtext (fastest)
  for (const lang of ['en', 'en-US', 'a.en']) {
    try {
      const url = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3&xorp=true&xoaf=5&hl=en`
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' } })
      if (!res.ok) continue
      const data = await res.json()
      if (!data.events?.length) continue
      const text = data.events.flatMap(e => e.segs ?? []).map(s => s.utf8 ?? '').join('').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
      if (text) return { text, source: 'timedtext' }
    } catch { continue }
  }

  // Strategy 2: watch page HTML (works from residential IP)
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en&gl=US`, {
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Cookie': 'CONSENT=YES+cb.20231001-01-p0.en+FX+999; SOCS=CAI=',
      },
    })
    if (!res.ok) throw new Error(`Watch page ${res.status}`)
    const html = await res.text()

    const markerIdx = html.indexOf('ytInitialPlayerResponse')
    if (markerIdx !== -1) {
      const start = html.indexOf('{', markerIdx)
      if (start !== -1) {
        let depth = 0, end = start
        for (let i = start; i < Math.min(start + 600000, html.length); i++) {
          if (html[i] === '{') depth++
          else if (html[i] === '}') { depth--; if (depth === 0) { end = i; break } }
        }
        const pr = JSON.parse(html.slice(start, end + 1))
        const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
        if (tracks.length > 0) {
          const track = tracks.find(t => t.languageCode === 'en' && t.kind !== 'asr')
            ?? tracks.find(t => t.languageCode === 'en')
            ?? tracks.find(t => t.languageCode?.startsWith('en'))
            ?? tracks[0]
          const xmlRes = await fetch(track.baseUrl, { headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' } })
          if (xmlRes.ok) {
            const xml = await xmlRes.text()
            const text = parseXml(xml).replace(/\s+/g, ' ').trim()
            if (text) return { text, source: 'watchpage' }
          }
        }
      }
    }
  } catch (e) {
    // fall through
  }

  return null
}

// Groq Whisper fallback — downloads audio with yt-dlp, transcribes via Groq
// Only runs if GROQ_API_KEY is set and captions returned nothing
async function tryGroqWhisper(videoId) {
  if (!GROQ_API_KEY) return null
  const tmpDir = await mkdtemp(join(tmpdir(), 'yt-'))
  const audioPath = join(tmpDir, `${videoId}.m4a`)
  try {
    // Download audio only (mp4a/m4a, smallest format)
    await execFileAsync(YTDLP, [
      '-f', 'bestaudio[ext=m4a]/bestaudio/best',
      '--no-playlist',
      '--no-warnings',
      '-o', audioPath,
      `https://www.youtube.com/watch?v=${videoId}`,
    ], { timeout: 120_000 })

    // Send to Groq Whisper (distil-whisper — cheapest, $0.00033/min)
    const FormData = (await import('node:buffer')).Blob ? globalThis.FormData : (await import('undici')).FormData
    const form = new FormData()
    form.append('file', createReadStream(audioPath), { filename: `${videoId}.m4a`, contentType: 'audio/mp4' })
    form.append('model', 'distil-whisper-large-v3-en')
    form.append('response_format', 'text')

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: form,
    })
    if (!res.ok) return null
    const text = (await res.text()).trim()
    return text || null
  } catch { return null }
  finally {
    await unlink(audioPath).catch(() => {})
    await import('fs/promises').then(fs => fs.rmdir(tmpDir)).catch(() => {})
  }
}

async function getVideosMissingTranscripts() {
  const res = await fetch(`${APP_URL}/api/videos/missing-transcripts?limit=${LIMIT}`)
  if (!res.ok) throw new Error(`Failed to get video list: ${res.status}`)
  const data = await res.json()
  return data.videos ?? []
}

async function saveTranscript(videoId, text) {
  const res = await fetch(`${APP_URL}/api/transcripts/bookmarklet`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId, text }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? `Save failed: ${res.status}`)
  return data.wordCount
}

async function main() {
  console.log(`\nFetching videos missing transcripts from ${APP_URL}...\n`)

  let videos
  try {
    videos = await getVideosMissingTranscripts()
  } catch (e) {
    console.error('Error fetching video list:', e.message)
    process.exit(1)
  }

  if (videos.length === 0) {
    console.log('All videos already have transcripts.')
    return
  }

  console.log(`Found ${videos.length} videos without transcripts. Processing...\n`)

  let success = 0, failed = 0, noCaption = 0

  for (let i = 0; i < videos.length; i++) {
    const { id, title } = videos[i]
    const prefix = `[${i + 1}/${videos.length}]`
    process.stdout.write(`${prefix} ${title?.slice(0, 60) ?? id}... `)

    try {
      let result = await fetchTranscript(id)
      if (!result && GROQ_API_KEY) {
        process.stdout.write('no captions → trying Groq Whisper... ')
        const groqText = await tryGroqWhisper(id)
        if (groqText) result = { text: groqText, source: 'groq-whisper' }
      }
      if (!result) {
        console.log('no captions')
        noCaption++
      } else {
        const wordCount = await saveTranscript(id, result.text)
        console.log(`saved (${wordCount} words, via ${result.source})`)
        success++
      }
    } catch (e) {
      console.log(`ERROR: ${e.message}`)
      failed++
    }

    if (i < videos.length - 1) await sleep(DELAY_MS)
  }

  console.log(`\nDone. Success: ${success} | No captions: ${noCaption} | Errors: ${failed}\n`)
}

main()
