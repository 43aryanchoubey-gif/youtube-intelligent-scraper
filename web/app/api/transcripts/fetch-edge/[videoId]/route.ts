// Node runtime — multiple strategies for YouTube transcript fetching
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)'

interface CaptionTrack {
  baseUrl: string
  languageCode: string
  kind?: string
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function parseXml(xml: string): string {
  const segs: string[] = []
  for (const m of xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)) {
    const ss = [...m[1].matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const t = ss.length ? ss.map(s => s[1]).join('') : m[1].replace(/<[^>]+>/g, '')
    const d = decodeEntities(t.trim())
    if (d) segs.push(d)
  }
  if (segs.length) return segs.join(' ')
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const d = decodeEntities(m[1].trim())
    if (d) segs.push(d)
  }
  return segs.join(' ')
}

// ── Strategy 0a: Our own Cloudflare Worker (CF IPs not blacklisted by YouTube) ──
async function tryCloudflareWorker(videoId: string): Promise<string | null> {
  const workerUrl = process.env.CF_TRANSCRIPT_WORKER_URL
  if (!workerUrl) return null
  try {
    const res = await fetch(`${workerUrl}?videoId=${videoId}`)
    if (!res.ok) return null
    const data = await res.json() as { text?: string }
    return data.text?.trim() || null
  } catch { return null }
}

// ── Strategy 0b: Supadata API (managed fallback, 100 free/month) ──
async function trySupadata(videoId: string): Promise<string | null> {
  const apiKey = process.env.SUPADATA_API_KEY
  if (!apiKey) return null
  try {
    const res = await fetch(
      `https://api.supadata.ai/v1/transcript?url=https://www.youtube.com/watch?v=${videoId}&text=true&mode=auto`,
      { headers: { 'x-api-key': apiKey } }
    )
    if (res.status === 202) return null // async job (video >20 min) — skip
    if (!res.ok) return null
    const data = await res.json() as { content?: string; lang?: string }
    return data.content?.trim() || null
  } catch { return null }
}

// ── Strategy 1: Direct timedtext URL (simple, no auth, works if not geo-blocked) ──
async function tryTimedtext(videoId: string): Promise<string | null> {
  const langs = ['en', 'en-US', 'en-GB', 'a.en']
  for (const lang of langs) {
    try {
      const url = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3&xorp=true&xoaf=5&hl=en`
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
      })
      if (!res.ok) continue
      const data = await res.json() as { events?: Array<{ segs?: Array<{ utf8?: string }> }> }
      if (!data.events?.length) continue
      const text = data.events
        .flatMap(e => e.segs ?? [])
        .map(s => s.utf8 ?? '')
        .join('')
        .replace(/\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (text) return text
    } catch { continue }
  }

  // Also try the XML format
  for (const lang of ['en', 'en-US']) {
    try {
      const url = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=srv3&hl=en`
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
      })
      if (!res.ok) continue
      const xml = await res.text()
      const text = parseXml(xml).replace(/\s+/g, ' ').trim()
      if (text) return text
    } catch { continue }
  }

  return null
}

// ── Strategy 2: Watch page HTML → ytInitialPlayerResponse ─────────────────────
async function tryWatchPage(videoId: string): Promise<string | null> {
  const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en&gl=US`, {
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Cookie': 'CONSENT=YES+cb.20231001-01-p0.en+FX+999; SOCS=CAI=',
    },
  })
  if (!res.ok) return null

  const html = await res.text()

  // Try multiple patterns to find caption data
  // Pattern 1: full ytInitialPlayerResponse with brace counting
  const markerIdx = html.indexOf('ytInitialPlayerResponse')
  if (markerIdx !== -1) {
    const start = html.indexOf('{', markerIdx)
    if (start !== -1) {
      let depth = 0, end = start
      for (let i = start; i < Math.min(start + 600000, html.length); i++) {
        if (html[i] === '{') depth++
        else if (html[i] === '}') { depth--; if (depth === 0) { end = i; break } }
      }
      try {
        const pr = JSON.parse(html.slice(start, end + 1))
        const tracks: CaptionTrack[] = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
        if (tracks.length > 0) {
          const track = tracks.find(t => t.languageCode === 'en' && t.kind !== 'asr')
            ?? tracks.find(t => t.languageCode === 'en')
            ?? tracks.find(t => t.languageCode?.startsWith('en'))
            ?? tracks[0]
          const xmlRes = await fetch(track.baseUrl, {
            headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
          })
          if (xmlRes.ok) {
            const xml = await xmlRes.text()
            const text = parseXml(xml).replace(/\s+/g, ' ').trim()
            if (text) return text
          }
        }
      } catch { /* JSON parse failed */ }
    }
  }

  // Pattern 2: look for captionTracks array directly (faster regex)
  const ctMatch = html.match(/"captionTracks":\[(\{.+?\}(?:,\{.+?\})*)\]/)
  if (ctMatch) {
    try {
      const tracks: CaptionTrack[] = JSON.parse(`[${ctMatch[1]}]`)
      if (tracks.length > 0) {
        const track = tracks.find(t => t.languageCode === 'en') ?? tracks[0]
        const xmlRes = await fetch(track.baseUrl, {
          headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
        })
        if (xmlRes.ok) {
          const xml = await xmlRes.text()
          const text = parseXml(xml).replace(/\s+/g, ' ').trim()
          if (text) return text
        }
      }
    } catch { /* parse failed */ }
  }

  return null
}

// ── Strategy 2b: Two-step get_transcript InnerTube (YouTube's own transcript panel API) ──
async function tryGetTranscript(videoId: string): Promise<string | null> {
  try {
    const ctx = { client: { clientName: 'WEB', clientVersion: '2.20240726.00.00', hl: 'en', gl: 'US' } }
    const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ context: ctx, videoId }),
    })
    if (!nextRes.ok) return null
    const nextData = await nextRes.json() as any
    const str = JSON.stringify(nextData)
    const match = str.match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/)
    if (!match) return null
    const params = match[1]

    const transcriptRes = await fetch('https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ context: ctx, params }),
    })
    if (!transcriptRes.ok) return null
    const data = await transcriptRes.json() as any
    const segs: string[] = []
    for (const action of (data?.actions ?? [])) {
      const segments = action?.updateEngagementPanelAction?.content
        ?.transcriptRenderer?.content?.transcriptSearchPanelRenderer
        ?.body?.transcriptSegmentListRenderer?.initialSegments ?? []
      for (const seg of segments) {
        const text = seg?.transcriptSegmentRenderer?.snippet?.runs?.[0]?.text ?? ''
        if (text.trim()) segs.push(text.trim())
      }
    }
    return segs.length ? segs.join(' ').replace(/\s+/g, ' ').trim() : null
  } catch { return null }
}

// ── Strategy 3: InnerTube — Android client first (proven to bypass bot detection), then web clients ──
async function tryInnerTube(videoId: string): Promise<string | null> {
  // Android client: same approach used by the pipeline background function — most reliable
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': ANDROID_UA },
      body: JSON.stringify({
        context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38' } },
        videoId,
      }),
    })
    if (res.ok) {
      const data = await res.json()
      const tracks: CaptionTrack[] = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
      if (tracks.length > 0) {
        const track = tracks.find(t => t.languageCode === 'en') ?? tracks[0]
        const xmlRes = await fetch(track.baseUrl, { headers: { 'User-Agent': ANDROID_UA } })
        if (xmlRes.ok) {
          const xml = await xmlRes.text()
          const text = parseXml(xml).replace(/\s+/g, ' ').trim()
          if (text) return text
        }
      }
    }
  } catch { /* fall through to web clients */ }

  // Web/IOS clients as fallback
  const clients = [
    { clientName: 'WEB', clientVersion: '2.20240726.00.00', hl: 'en', gl: 'US' },
    { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'en', gl: 'US' },
    { clientName: 'IOS', clientVersion: '19.09.3', hl: 'en', gl: 'US' },
  ]
  for (const client of clients) {
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': UA,
          'Origin': 'https://www.youtube.com',
          'Referer': `https://www.youtube.com/watch?v=${videoId}`,
          'X-Youtube-Client-Name': '1',
          'X-Youtube-Client-Version': client.clientVersion,
        },
        body: JSON.stringify({ context: { client }, videoId }),
      })
      if (!res.ok) continue
      const data = await res.json()
      const tracks: CaptionTrack[] = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
      if (tracks.length === 0) continue
      const track = tracks.find(t => t.languageCode === 'en') ?? tracks[0]
      const xmlRes = await fetch(track.baseUrl, {
        headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
      })
      if (!xmlRes.ok) continue
      const xml = await xmlRes.text()
      const text = parseXml(xml).replace(/\s+/g, ' ').trim()
      if (text) return text
    } catch { continue }
  }
  return null
}

import { getSessionUser } from '@/lib/auth'
import { NextRequest } from 'next/server'

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ videoId: string }> }
) {
  const user = await getSessionUser()
  if (!user) return Response.json({ error: 'Unauthorised' }, { status: 401 })

  const { videoId } = await params
  const errors: string[] = []

  // 1. yt-dlp with YouTube cookies — works when YOUTUBE_COOKIES_B64 env var is set
  try {
    const origin = new URL(_req.url).origin
    const fnRes = await fetch(`${origin}/.netlify/functions/transcript-ytdlp?videoId=${videoId}`)
    if (fnRes.ok) {
      const d = await fnRes.json() as { text: string; language: string; wordCount: number }
      if (d.text) return Response.json({ text: d.text, wordCount: d.wordCount, language: d.language ?? 'en', source: 'ytdlp-bundled' })
    }
  } catch (e: any) { errors.push(`ytdlp-bundled: ${e?.message}`) }

  // 1b. Cloudflare Worker — if CF_TRANSCRIPT_WORKER_URL is set
  try {
    const text = await tryCloudflareWorker(videoId)
    if (text) return Response.json({ text, wordCount: text.split(/\s+/).length, language: 'en', source: 'cloudflare-worker' })
  } catch (e: any) { errors.push(`cf-worker: ${e?.message}`) }

  // 2. InnerTube — Android client (blocked on most server IPs since 2025)
  try {
    const text = await tryInnerTube(videoId)
    if (text) return Response.json({ text, wordCount: text.split(/\s+/).length, language: 'en', source: 'innertube' })
  } catch (e: any) { errors.push(`innertube: ${e?.message}`) }

  // 2. Direct timedtext (lightweight, no parsing needed)
  try {
    const text = await tryTimedtext(videoId)
    if (text) return Response.json({ text, wordCount: text.split(/\s+/).length, language: 'en', source: 'timedtext' })
  } catch (e: any) { errors.push(`timedtext: ${e?.message}`) }

  // 3. get_transcript InnerTube (YouTube's own transcript panel API)
  try {
    const text = await tryGetTranscript(videoId)
    if (text) return Response.json({ text, wordCount: text.split(/\s+/).length, language: 'en', source: 'get_transcript' })
  } catch (e: any) { errors.push(`get_transcript: ${e?.message}`) }

  // 4. Watch page HTML extraction (slow — downloads full page)
  try {
    const text = await tryWatchPage(videoId)
    if (text) return Response.json({ text, wordCount: text.split(/\s+/).length, language: 'en', source: 'watchpage' })
  } catch (e: any) { errors.push(`watchpage: ${e?.message}`) }

  // 5. External transcript microservice (optional Railway/Render deployment)
  const svcUrl = (globalThis as any).process?.env?.TRANSCRIPT_API_URL
  if (svcUrl) {
    try {
      const secret = (globalThis as any).process?.env?.TRANSCRIPT_API_SECRET ?? ''
      const svcRes = await fetch(`${svcUrl}/transcript/${videoId}`, {
        method: 'POST',
        headers: { 'x-api-secret': secret },
      })
      if (svcRes.ok) {
        const d = await svcRes.json() as { text: string; language: string }
        if (d.text) return Response.json({ text: d.text, wordCount: d.text.split(/\s+/).length, language: d.language ?? 'en', source: 'ytdlp-service' })
      }
    } catch (e: any) { errors.push(`service: ${e?.message}`) }
  }

  return Response.json(
    { error: 'YouTube is blocking transcript access from this server. Please use "Paste manually" instead.' },
    { status: 404 }
  )
}
