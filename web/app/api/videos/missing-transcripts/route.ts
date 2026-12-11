import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const limit = Math.min(parseInt(searchParams.get('limit') ?? '50', 10), 500)
  const pendingOnly = searchParams.get('pending') === '1'

  const noCache = { 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Surrogate-Control': 'no-store' }

  if (pendingOnly) {
    // Return only videos explicitly requested by the UI via the priority queue
    const { data, error } = await supabase
      .from('videos')
      .select('id, title')
      .eq('transcript_pending', true)
      .limit(limit)

    if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: noCache })
    return NextResponse.json({ videos: data ?? [], count: data?.length ?? 0 }, { headers: noCache })
  }

  // Normal mode: fetch all videos without transcripts
  const { data: existing } = await supabase.from('transcripts').select('video_id')
  const transcribedIds = (existing ?? []).map(r => r.video_id)

  let query = supabase.from('videos').select('id, title').limit(limit)
  if (transcribedIds.length > 0) {
    query = query.not('id', 'in', `(${transcribedIds.join(',')})`)
  }

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: noCache })
  return NextResponse.json({ videos: data ?? [], count: data?.length ?? 0 }, { headers: noCache })
}
