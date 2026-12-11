import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

// Mark a video as pending so the local daemon picks it up within 30s
export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { videoId } = await req.json()
  if (!videoId) return NextResponse.json({ error: 'videoId required' }, { status: 400 })

  const { error } = await supabase
    .from('videos')
    .update({ transcript_pending: true })
    .eq('id', videoId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ queued: true })
}

// Clear the pending flag (called by daemon after processing)
export async function DELETE(req: Request) {
  const { videoId } = await req.json()
  if (!videoId) return NextResponse.json({ error: 'videoId required' }, { status: 400 })

  const { error } = await supabase
    .from('videos')
    .update({ transcript_pending: false })
    .eq('id', videoId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ cleared: true })
}
