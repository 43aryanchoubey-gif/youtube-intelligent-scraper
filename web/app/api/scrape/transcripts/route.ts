import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // 5 minutes

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Cookie': 'CONSENT=YES+cb.20231001-01-p0.en+FX+999; SOCS=CAI',
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function parseTranscriptXml(xml: string): string {
  const segments: string[] = []
  const pMatches = xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)
  for (const m of pMatches) {
    const sMatches = [...m[1].matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const text = sMatches.length > 0
      ? sMatches.map(s => s[1]).join('')
      : m[1].replace(/<[^>]+>/g, '')
    const decoded = decodeHtmlEntities(text.trim())
    if (decoded) segments.push(decoded)
  }
  if (segments.length > 0) return segments.join(' ')
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const decoded = decodeHtmlEntities(m[1].trim())
    if (decoded) segments.push(decoded)
  }
  return segments.join(' ')
}

async function fetchTranscriptForVideo(videoId: string): Promise<{ text: string; language: string } | null> {
  // Strategy 1: Supadata API (works reliably from server IPs)
  const apiKey = process.env.SUPADATA_API_KEY
  if (apiKey) {
    try {
      const res = await fetch(
        `https://api.supadata.ai/v1/transcript?url=https://www.youtube.com/watch?v=${videoId}&text=true&mode=auto`,
        { headers: { 'x-api-key': apiKey } }
      )
      if (res.ok) {
        const data = await res.json() as { content?: string; lang?: string }
        const text = data.content?.trim()
        if (text) return { text, language: data.lang ?? 'en' }
      }
    } catch { /* fall through */ }
  }

  // Strategy 2: Parse caption tracks from watch page
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, { headers: HEADERS })
    if (!res.ok) return null
    const html = await res.text()

    const marker = 'ytInitialPlayerResponse'
    const markerIdx = html.indexOf(marker)
    if (markerIdx === -1) return null

    const startBrace = html.indexOf('{', markerIdx)
    if (startBrace === -1) return null

    let depth = 0, end = startBrace
    for (let i = startBrace; i < html.length; i++) {
      if (html[i] === '{') depth++
      else if (html[i] === '}') { depth--; if (depth === 0) { end = i; break } }
    }

    const playerResponse = JSON.parse(html.slice(startBrace, end + 1))
    const tracks: Array<{ baseUrl: string; languageCode: string; kind?: string }> =
      playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
    if (!tracks.length) return null

    const track =
      tracks.find(t => t.languageCode === 'en' && t.kind !== 'asr') ??
      tracks.find(t => t.languageCode === 'en') ??
      tracks.find(t => t.languageCode?.startsWith('en')) ??
      tracks[0]

    const xmlRes = await fetch(track.baseUrl, {
      headers: { 'User-Agent': HEADERS['User-Agent'], 'Referer': 'https://www.youtube.com/' },
    })
    if (!xmlRes.ok) return null

    const xml = await xmlRes.text()
    const text = parseTranscriptXml(xml).replace(/\s+/g, ' ').trim()
    if (!text) return null
    return { text, language: track.languageCode ?? 'en' }
  } catch { return null }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await req.json() as { limit?: number }
  const batchLimit = Math.min(body.limit ?? 50, 100)

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      try {
        send({ type: 'start', message: 'Fetching missing transcripts...' })

        // Get all video IDs that already have transcripts
        const { data: existing } = await supabase
          .from('transcripts').select('video_id')
        const existingSet = new Set((existing ?? []).map(r => r.video_id))

        // Get videos without transcripts, ordered by relevance score desc
        const { data: scores } = await supabase
          .from('relevance_scores')
          .select('video_id, score')
          .order('score', { ascending: false })
          .limit(500)

        let videosToProcess: string[] = []

        if (scores?.length) {
          videosToProcess = scores
            .map(s => s.video_id)
            .filter(id => !existingSet.has(id))
            .slice(0, batchLimit)
        }

        // Fallback: newest videos without transcripts
        if (!videosToProcess.length) {
          const { data: allVideos } = await supabase
            .from('videos').select('id').order('upload_date', { ascending: false }).limit(200)
          videosToProcess = (allVideos ?? [])
            .map(v => v.id)
            .filter(id => !existingSet.has(id))
            .slice(0, batchLimit)
        }

        send({ type: 'log', message: `Found ${videosToProcess.length} videos without transcripts` })

        let inserted = 0, skipped = 0, failed = 0

        for (const videoId of videosToProcess) {
          send({ type: 'log', message: `Processing ${videoId}...` })

          const result = await fetchTranscriptForVideo(videoId)

          if (!result) {
            send({ type: 'log', message: `  Skipped — no captions available` })
            skipped++
            continue
          }

          const wordCount = result.text.split(/\s+/).length
          const { error } = await supabase.from('transcripts').upsert(
            {
              video_id: videoId,
              full_text: result.text,
              language: result.language,
              word_count: wordCount,
              is_auto_generated: true,
            },
            { onConflict: 'video_id' }
          )

          if (error) {
            send({ type: 'error', message: `  Insert failed: ${error.message}` })
            failed++
          } else {
            send({ type: 'saved', videoId, words: wordCount, message: `  ✅ ${videoId} — ${wordCount} words` })
            inserted++
          }

          // Brief pause to avoid hammering YouTube
          await new Promise(r => setTimeout(r, 800))
        }

        send({
          type: 'done',
          code: 0,
          success: true,
          message: `Done — inserted: ${inserted}, skipped (no captions): ${skipped}, failed: ${failed}`,
        })
      } catch (err: any) {
        send({ type: 'error', message: err.message })
        send({ type: 'done', code: 1, success: false })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
