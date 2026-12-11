import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export async function POST(req: Request) {
  try {
    const { videoId, text, clearPending } = await req.json() as {
      videoId?: string; text?: string | null; clearPending?: boolean
    }

    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return NextResponse.json({ error: 'Invalid videoId' }, { status: 400, headers: CORS_HEADERS })
    }

    // Daemon clearing the pending flag after a failed fetch (no captions)
    if (clearPending && !text) {
      await supabase.from('videos').update({ transcript_pending: false }).eq('id', videoId)
      return NextResponse.json({ cleared: true }, { headers: CORS_HEADERS })
    }

    if (!text || text.trim().length < 10) {
      return NextResponse.json({ error: 'Transcript text too short' }, { status: 400, headers: CORS_HEADERS })
    }

    const fullText = text.trim()
    const wordCount = fullText.split(/\s+/).length

    const { error: upsertError } = await supabase.from('transcripts').upsert(
      { video_id: videoId, full_text: fullText, language: 'en', word_count: wordCount, is_auto_generated: false },
      { onConflict: 'video_id' }
    )
    if (upsertError) {
      return NextResponse.json({ error: upsertError.message }, { status: 500, headers: CORS_HEADERS })
    }

    // Clear the pending flag now that the transcript is saved
    await supabase.from('videos').update({ transcript_pending: false }).eq('id', videoId)

    return NextResponse.json({ success: true, wordCount }, { headers: CORS_HEADERS })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to save' }, { status: 500, headers: CORS_HEADERS })
  }
}
