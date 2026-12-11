import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/**
 * POST — Called after pipeline completes to create in-app notifications
 * for high-score (≥80) videos scored in the last hour.
 * Protected by CRON_SECRET — only the pipeline background function should call this.
 */
export async function POST(req: Request) {
  const auth = (req.headers as Headers).get('authorization') ?? (req.headers as Headers).get('x-cron-secret')
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && auth !== `Bearer ${cronSecret}` && auth !== cronSecret) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()

  // Find high-score videos scored recently
  const { data: scores } = await supabase
    .from('relevance_scores')
    .select('video_id, score, videos(title, url)')
    .gte('score', 80)
    .gte('created_at', oneHourAgo)
    .order('score', { ascending: false })
    .limit(10)

  if (!scores || scores.length === 0) {
    return NextResponse.json({ notified: 0 })
  }

  // Get all users to notify
  const { data: users } = await supabase.from('users').select('id')
  if (!users || users.length === 0) {
    return NextResponse.json({ notified: 0 })
  }

  const notifications = users.flatMap(user =>
    scores.map(score => {
      const videoRaw = score.videos as unknown
      const video = Array.isArray(videoRaw) ? videoRaw[0] : videoRaw as { title: string; url: string } | null
      return {
        user_id: user.id,
        type: 'high_score_video',
        payload: {
          video_id: score.video_id,
          title: video?.title ?? 'Unknown video',
          url: video?.url ?? '',
          score: score.score,
        },
        read: false,
      }
    })
  )

  await supabase.from('notifications').insert(notifications)

  // Clear pipeline running lock
  await supabase.from('settings').upsert(
    { key: 'pipeline_running', value: 'false', updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  )

  return NextResponse.json({ notified: notifications.length })
}

/**
 * GET — Returns current pipeline status
 */
export async function GET() {
  const { data: rows } = await supabase
    .from('settings')
    .select('key, value')
    .in('key', ['pipeline_last_run', 'pipeline_last_summary', 'pipeline_last_trigger', 'pipeline_running'])

  const map = Object.fromEntries((rows ?? []).map(r => [r.key, r.value]))

  return NextResponse.json({
    lastRun: map['pipeline_last_run'] ?? null,
    lastTrigger: map['pipeline_last_trigger'] ?? null,
    isRunning: map['pipeline_running'] === 'true',
    summary: map['pipeline_last_summary'] ? JSON.parse(map['pipeline_last_summary']) : null,
  })
}
