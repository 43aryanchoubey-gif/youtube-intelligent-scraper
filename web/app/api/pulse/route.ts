import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { searchParams } = req.nextUrl
  const toolName = searchParams.get('tool') || null
  const days = Math.min(Number(searchParams.get('days') || '14'), 90)
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

  let updatesQuery = supabase
    .from('ai_pulse_updates')
    .select('id, tool_name, title, summary, url, published_at, source_type')
    .gte('published_at', since)
    .order('published_at', { ascending: false })
    .limit(1000)

  if (toolName) updatesQuery = updatesQuery.eq('tool_name', toolName)

  const { data: updates, error } = await updatesQuery
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (!updates?.length) return NextResponse.json({ updates: [] })

  // Fetch video matches for all updates in one query
  const updateIds = updates.map(u => u.id)
  const { data: matches } = await supabase
    .from('ai_pulse_video_matches')
    .select('update_id, video_id, external_video_url, external_video_title, external_channel_name, hours_after_update, match_score, videos(id, title, url, thumbnail_url, channels(name))')
    .in('update_id', updateIds)
    .order('hours_after_update', { ascending: true })

  // Group matches by update_id
  const matchesByUpdate = new Map<string, typeof matches>()
  for (const m of matches || []) {
    const list = matchesByUpdate.get(m.update_id) || []
    list.push(m)
    matchesByUpdate.set(m.update_id, list)
  }

  const result = updates.map(u => ({
    ...u,
    video_matches: (matchesByUpdate.get(u.id) || []).map((m: any) => ({
      hours_after_update: m.hours_after_update,
      match_score: m.match_score,
      video_id: m.video_id,
      title: m.videos?.title || m.external_video_title || null,
      url: m.videos?.url || m.external_video_url,
      channel_name: m.videos?.channels?.name || m.external_channel_name,
      in_library: !!m.video_id,
    })),
  }))

  return NextResponse.json({ updates: result })
}
