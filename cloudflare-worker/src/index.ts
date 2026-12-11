/**
 * Cloudflare Worker — YouTube transcript fetcher
 *
 * Cloudflare IPs are less aggressively blocked by YouTube than AWS/Vercel.
 * Uses the same two-step InnerTube API that YouTube's own transcript panel uses.
 *
 * Strategy order:
 *  1. get_transcript InnerTube (what YouTube's UI uses — most reliable)
 *  2. timedtext direct URL (fastest, no parsing)
 *  3. watch page → ytInitialPlayerResponse (HTML extraction)
 *
 * Deploy:
 *   cd cloudflare-worker && npm i && npx wrangler deploy
 *
 * Free tier: 100,000 requests/day
 * Endpoint: GET /?videoId=VIDEO_ID
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const INNERTUBE_CLIENT = {
  clientName: 'WEB',
  clientVersion: '2.20240726.00.00',
  hl: 'en',
  gl: 'US',
}
const INNERTUBE_CONTEXT = { client: INNERTUBE_CLIENT }

interface Env {
  ALLOWED_ORIGIN?: string
}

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
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const d = decodeEntities(m[1].trim())
    if (d) segs.push(d)
  }
  if (segs.length) return segs.join(' ')
  for (const m of xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)) {
    const ss = [...m[1].matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const t = ss.length ? ss.map((s) => s[1]).join('') : m[1].replace(/<[^>]+>/g, '')
    const d = decodeEntities(t.trim())
    if (d) segs.push(d)
  }
  return segs.join(' ')
}

function parseJson3(data: { events?: Array<{ segs?: Array<{ utf8?: string }> }> }): string {
  return (data.events ?? [])
    .flatMap((e) => e.segs ?? [])
    .map((s) => (s.utf8 ?? '').replace(/\n/g, ' '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ── Strategy 1: Two-step InnerTube get_transcript (what YouTube's own UI uses) ──
async function tryGetTranscript(videoId: string): Promise<string | null> {
  try {
    // Step 1: call /next to get the transcript params blob
    const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ context: INNERTUBE_CONTEXT, videoId }),
    })
    if (!nextRes.ok) return null
    const nextData = await nextRes.json() as any

    // Walk the engagement panels to find getTranscriptEndpoint.params
    let params: string | null = null
    const panels = nextData?.engagementPanels ?? []
    for (const panel of panels) {
      const renderer = panel?.engagementPanelSectionListRenderer
      if (!renderer) continue
      const header = renderer?.header?.engagementPanelTitleHeaderRenderer
      const titleText = header?.title?.runs?.[0]?.text ?? ''
      if (!titleText.toLowerCase().includes('transcript')) continue
      const endpoint = renderer?.content?.continuationItemRenderer?.continuationEndpoint
        ?? renderer?.header?.engagementPanelTitleHeaderRenderer?.menu?.sortFilterSubMenuRenderer?.subMenuItems?.[0]?.continuation?.reloadContinuationData
      // Search recursively for getTranscriptEndpoint
      const str = JSON.stringify(renderer)
      const match = str.match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/)
      if (match) { params = match[1]; break }
    }
    if (!params) {
      // Fallback: search entire response for getTranscriptEndpoint
      const str = JSON.stringify(nextData)
      const match = str.match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/)
      if (match) params = match[1]
    }
    if (!params) return null

    // Step 2: call get_transcript with those params
    const transcriptRes = await fetch('https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ context: INNERTUBE_CONTEXT, params }),
    })
    if (!transcriptRes.ok) return null
    const transcriptData = await transcriptRes.json() as any

    // Parse transcript cue groups
    const actions = transcriptData?.actions ?? []
    const segs: string[] = []
    for (const action of actions) {
      const segments = action?.updateEngagementPanelAction?.content
        ?.transcriptRenderer?.content?.transcriptSearchPanelRenderer
        ?.body?.transcriptSegmentListRenderer?.initialSegments ?? []
      for (const seg of segments) {
        const text = seg?.transcriptSegmentRenderer?.snippet?.runs?.[0]?.text ?? ''
        if (text.trim()) segs.push(text.trim())
      }
    }
    if (segs.length === 0) return null
    return segs.join(' ').replace(/\s+/g, ' ').trim()
  } catch { return null }
}

// ── Strategy 2: Direct timedtext URL ──
async function tryTimedtext(videoId: string): Promise<string | null> {
  for (const lang of ['en', 'en-US', 'a.en']) {
    try {
      const res = await fetch(
        `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3&xorp=true&xoaf=5&hl=en`,
        { headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' } }
      )
      if (!res.ok) continue
      const data = await res.json() as { events?: Array<{ segs?: Array<{ utf8?: string }> }> }
      if (!data.events?.length) continue
      const text = parseJson3(data)
      if (text) return text
    } catch { continue }
  }
  return null
}

// ── Strategy 3: Watch page → ytInitialPlayerResponse ──
async function tryWatchPage(videoId: string): Promise<string | null> {
  try {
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

    const idx = html.indexOf('ytInitialPlayerResponse')
    if (idx === -1) return null
    const start = html.indexOf('{', idx)
    if (start === -1) return null
    let depth = 0, end = start
    for (let i = start; i < Math.min(start + 600_000, html.length); i++) {
      if (html[i] === '{') depth++
      else if (html[i] === '}') { depth--; if (depth === 0) { end = i; break } }
    }
    const pr = JSON.parse(html.slice(start, end + 1))
    const tracks: CaptionTrack[] = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
    if (!tracks.length) return null

    const track = tracks.find((t) => t.languageCode === 'en' && t.kind !== 'asr')
      ?? tracks.find((t) => t.languageCode === 'en')
      ?? tracks.find((t) => t.languageCode?.startsWith('en'))
      ?? tracks[0]

    const xmlRes = await fetch(track.baseUrl + '&fmt=json3', {
      headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
    })
    if (xmlRes.ok) {
      const data = await xmlRes.json() as { events?: Array<{ segs?: Array<{ utf8?: string }> }> }
      const text = parseJson3(data)
      if (text) return text
    }

    const xmlRes2 = await fetch(track.baseUrl, {
      headers: { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' },
    })
    if (xmlRes2.ok) {
      const xml = await xmlRes2.text()
      return parseXml(xml).replace(/\s+/g, ' ').trim() || null
    }
  } catch { /* failed */ }
  return null
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = env.ALLOWED_ORIGIN ?? '*'
    const corsHeaders = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders })
    }

    const url = new URL(request.url)
    const videoId = url.searchParams.get('videoId')

    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return Response.json({ error: 'Invalid videoId' }, { status: 400, headers: corsHeaders })
    }

    // Try strategies in order — first result wins
    const text = await tryGetTranscript(videoId)
      ?? await tryTimedtext(videoId)
      ?? await tryWatchPage(videoId)

    if (!text) {
      return Response.json(
        { error: 'No captions found for this video' },
        { status: 404, headers: corsHeaders }
      )
    }

    return Response.json(
      { text: text.replace(/\s+/g, ' ').trim(), wordCount: text.split(/\s+/).length, language: 'en' },
      { headers: corsHeaders }
    )
  },
}
