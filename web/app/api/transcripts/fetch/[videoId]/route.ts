import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 45

async function trySupadata(videoId: string): Promise<{ text: string; language: string } | null> {
  const apiKey = process.env.SUPADATA_API_KEY
  if (!apiKey) return null
  try {
    const res = await fetch(
      `https://api.supadata.ai/v1/transcript?url=https://www.youtube.com/watch?v=${videoId}&text=true&mode=auto`,
      { headers: { 'x-api-key': apiKey } }
    )
    if (res.status === 202 || !res.ok) return null
    const data = await res.json() as { content?: string; lang?: string }
    const text = data.content?.trim()
    if (!text) return null
    return { text, language: data.lang ?? 'en' }
  } catch { return null }
}

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Cookie': 'CONSENT=YES+cb.20231001-01-p0.en+FX+999; SOCS=CAI',
}

interface CaptionTrack {
  baseUrl: string
  languageCode: string
  kind?: string
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function parseTranscriptXml(xml: string): string {
  const segments: string[] = []

  const pMatches = xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)
  for (const m of pMatches) {
    const inner = m[1]
    const sMatches = [...inner.matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const text = sMatches.length > 0
      ? sMatches.map(s => s[1]).join('')
      : inner.replace(/<[^>]+>/g, '')
    const decoded = decodeHtmlEntities(text.trim())
    if (decoded) segments.push(decoded)
  }
  if (segments.length > 0) return segments.join(' ')

  const textMatches = xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)
  for (const m of textMatches) {
    const decoded = decodeHtmlEntities(m[1].trim())
    if (decoded) segments.push(decoded)
  }
  return segments.join(' ')
}

async function getTracksFromWatchPage(videoId: string): Promise<CaptionTrack[]> {
  const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: HEADERS,
  })
  if (!res.ok) throw new Error(`Watch page returned ${res.status}`)

  const html = await res.text()

  const marker = 'ytInitialPlayerResponse'
  const markerIdx = html.indexOf(marker)
  if (markerIdx === -1) throw new Error('ytInitialPlayerResponse not found in page HTML')

  const startBrace = html.indexOf('{', markerIdx)
  if (startBrace === -1) throw new Error('Could not find opening brace')

  let depth = 0
  let end = startBrace
  for (let i = startBrace; i < html.length; i++) {
    if (html[i] === '{') depth++
    else if (html[i] === '}') {
      depth--
      if (depth === 0) { end = i; break }
    }
  }

  const playerResponse = JSON.parse(html.slice(startBrace, end + 1))
  return playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
}

export async function POST(
  _req: Request,
  { params }: { params: { videoId: string } }
) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { videoId } = params

  // Try Supadata first — works from any server IP
  const supadata = await trySupadata(videoId)
  if (supadata) {
    const { text: fullText, language } = supadata
    const wordCount = fullText.split(/\s+/).length
    const { error } = await supabase.from('transcripts').upsert(
      { video_id: videoId, full_text: fullText, language, word_count: wordCount, is_auto_generated: true },
      { onConflict: 'video_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, wordCount })
  }

  try {
    const tracks = await getTracksFromWatchPage(videoId)

    if (tracks.length === 0) {
      return NextResponse.json(
        { error: 'No captions available for this video, or YouTube is blocking this server. Use "Paste manually" instead.' },
        { status: 404 }
      )
    }

    const track =
      tracks.find(t => t.languageCode === 'en' && t.kind !== 'asr') ??
      tracks.find(t => t.languageCode === 'en') ??
      tracks.find(t => t.languageCode?.startsWith('en')) ??
      tracks[0]

    const xmlRes = await fetch(track.baseUrl, {
      headers: {
        'User-Agent': HEADERS['User-Agent'],
        'Referer': 'https://www.youtube.com/',
      },
    })

    if (!xmlRes.ok) {
      return NextResponse.json(
        { error: 'Could not download caption file from YouTube.' },
        { status: 502 }
      )
    }

    const xml = await xmlRes.text()
    const fullText = parseTranscriptXml(xml).replace(/\s+/g, ' ').trim()

    if (!fullText) {
      return NextResponse.json(
        { error: 'Caption file was empty or could not be parsed.' },
        { status: 404 }
      )
    }

    const wordCount = fullText.split(/\s+/).length
    const language = track.languageCode ?? 'en'

    const { error } = await supabase.from('transcripts').upsert(
      { video_id: videoId, full_text: fullText, language, word_count: wordCount, is_auto_generated: true },
      { onConflict: 'video_id' }
    )

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, wordCount })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Failed to fetch transcript. Try pasting it manually.' },
      { status: 500 }
    )
  }
}
