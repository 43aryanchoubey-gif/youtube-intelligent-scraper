import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { videoId: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { data, error } = await supabase
    .from('video_notes')
    .select('id, content, timestamp_sec, created_at')
    .eq('video_id', params.videoId)
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ notes: data || [] })
}

export async function POST(req: NextRequest, { params }: { params: { videoId: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await req.json() as { content: string; timestamp_sec?: number }
  if (!body.content?.trim()) return NextResponse.json({ error: 'content required' }, { status: 400 })
  if (body.content.trim().length > 10_000) return NextResponse.json({ error: 'content too long (max 10,000 chars)' }, { status: 400 })

  const tsRaw = body.timestamp_sec
  const timestamp_sec = (typeof tsRaw === 'number' && isFinite(tsRaw) && tsRaw >= 0) ? Math.floor(tsRaw) : null

  const { data, error } = await supabase
    .from('video_notes')
    .insert({
      video_id: params.videoId,
      user_id: user.id,
      content: body.content.trim(),
      timestamp_sec,
    })
    .select('id, content, timestamp_sec, created_at')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ note: data })
}
