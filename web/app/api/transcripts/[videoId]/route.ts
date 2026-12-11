import { NextResponse } from 'next/server'
import { getTranscript } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: { videoId: string } }
) {
  try {
    const transcript = await getTranscript(params.videoId)
    if (!transcript) return NextResponse.json({ error: 'No transcript available' }, { status: 404 })
    return NextResponse.json(transcript)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch transcript' }, { status: 500 })
  }
}

export async function POST(
  req: Request,
  { params }: { params: { videoId: string } }
) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  try {
    const { full_text } = await req.json()
    if (!full_text?.trim()) return NextResponse.json({ error: 'No text provided' }, { status: 400 })

    const wordCount = full_text.trim().split(/\s+/).length
    const { error } = await supabase.from('transcripts').upsert(
      { video_id: params.videoId, full_text: full_text.trim(), word_count: wordCount, is_auto_generated: false },
      { onConflict: 'video_id' }
    )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, wordCount })
  } catch {
    return NextResponse.json({ error: 'Failed to save transcript' }, { status: 500 })
  }
}
