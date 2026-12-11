import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { AIPulseClient } from './AIPulseClient'

export const dynamic = 'force-dynamic'

export default async function AIPulsePage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let initialUpdates: any[] = []

  try {
    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()

    const { data: updates } = await supabase
      .from('ai_pulse_updates')
      .select('id, tool_name, title, summary, url, published_at, source_type')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(1000)

    const updateIds = (updates || []).map(u => u.id)
    const { data: matches } = updateIds.length
      ? await supabase
          .from('ai_pulse_video_matches')
          .select('update_id, video_id, external_video_url, external_video_title, external_channel_name, hours_after_update, match_score, videos(id, title, url, thumbnail_url, channels(name))')
          .in('update_id', updateIds)
          .order('hours_after_update', { ascending: true })
      : { data: [] }

    const matchesByUpdate = new Map<string, any[]>()
    for (const m of matches || []) {
      const list = matchesByUpdate.get(m.update_id) || []
      list.push(m)
      matchesByUpdate.set(m.update_id, list)
    }

    initialUpdates = (updates || []).map(u => ({
      ...u,
      video_matches: (matchesByUpdate.get(u.id) || []).filter((m: any) => m.match_score >= 0).map((m: any) => ({
        hours_after_update: m.hours_after_update,
        match_score: m.match_score,
        video_id: m.video_id,
        title: m.videos?.title || m.external_video_title || null,
        url: m.videos?.url || m.external_video_url,
        channel_name: m.videos?.channels?.name || m.external_channel_name,
        in_library: !!m.video_id,
      })),
    }))
  } catch (err) {
    console.error('[/ai-pulse] Failed to load:', err)
  }

  return <AIPulseClient initialUpdates={initialUpdates} />
}
