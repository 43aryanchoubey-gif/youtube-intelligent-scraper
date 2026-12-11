import { createClient } from '@supabase/supabase-js'
import type { Config } from '@netlify/functions'

// Netlify Function — runs on AWS Lambda (same infrastructure as the pipeline).
// Uses the ANDROID InnerTube approach proven to work from Lambda IPs.
// Called from TranscriptViewer as a direct fallback when the Next.js edge route fails.

const YT_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)'

async function fetchTranscript(videoId: string): Promise<string | null> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': YT_UA },
      body: JSON.stringify({
        context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38' } },
        videoId,
      }),
    })
    if (!res.ok) return null
    const data = await res.json() as any
    const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks
    if (!Array.isArray(tracks) || !tracks.length) return null

    const track = tracks.find((t: any) => t.languageCode === 'en') ?? tracks[0]
    if (!track?.baseUrl) return null

    const captionRes = await fetch(track.baseUrl, { headers: { 'User-Agent': YT_UA } })
    if (!captionRes.ok) return null
    const xml = await captionRes.text()

    const segments: string[] = []
    const regex = /<text[^>]*>([\s\S]*?)<\/text>/g
    let m
    while ((m = regex.exec(xml)) !== null) {
      const text = m[1]
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim()
      if (text) segments.push(text)
    }
    return segments.length ? segments.join(' ').replace(/\s+/g, ' ').trim() : null
  } catch {
    return null
  }
}

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url)
  const videoId = url.searchParams.get('videoId')

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return Response.json({ error: 'Invalid videoId' }, { status: 400 })
  }

  const text = await fetchTranscript(videoId)

  if (!text) {
    return Response.json({ error: 'No transcript available for this video' }, { status: 404 })
  }

  // Save to Supabase if credentials are available
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  if (supabaseUrl && supabaseKey) {
    try {
      const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
      await supabase.from('transcripts').upsert(
        {
          video_id: videoId,
          full_text: text,
          language: 'en',
          word_count: text.split(/\s+/).length,
        },
        { onConflict: 'video_id' },
      )
    } catch {
      // Return the text anyway even if DB save fails
    }
  }

  return Response.json({
    text,
    wordCount: text.split(/\s+/).length,
    language: 'en',
    source: 'lambda-android',
  })
}

export const config: Config = {
  path: '/.netlify/functions/fetch-transcript',
}
