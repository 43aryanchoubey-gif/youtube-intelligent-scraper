import type { Handler } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'

/**
 * HTTP trigger — matches updates to YouTube videos on demand
 * Fully self-contained — uses fetch() for YouTube API, no googleapis
 */

const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'
const MAX_SEARCHES = 4
const SEARCH_WINDOW_DAYS = 7

async function ytGet(path: string, key: string) {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${YOUTUBE_API}${path}${sep}key=${key}`)
  if (!res.ok) throw new Error(`YouTube API ${path}: ${res.status}`)
  return res.json() as Promise<any>
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' }

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return { statusCode: 200, body: JSON.stringify({ matched: 0, error: 'YOUTUBE_API_KEY not set' }) }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  // Get IDs of all updates that already have video matches
  const { data: allMatchedRows } = await supabase
    .from('ai_pulse_video_matches')
    .select('update_id')

  const alreadyMatched = new Set((allMatchedRows || []).map((m: any) => m.update_id))

  // Fetch recent updates — wide enough to find unmatched ones
  const { data: updates } = await supabase
    .from('ai_pulse_updates')
    .select('id, tool_name, title, published_at, source_type')
    .gte('published_at', new Date(Date.now() - 14 * 86_400_000).toISOString())
    .order('published_at', { ascending: false })
    .limit(500)

  if (!updates?.length) return { statusCode: 200, body: JSON.stringify({ matched: 0 }) }

  // Filter to only unmatched, then round-robin by tool so every tool gets coverage
  const unmatchedByTool = new Map<string, any[]>()
  for (const u of updates) {
    if (alreadyMatched.has(u.id)) continue
    const arr = unmatchedByTool.get(u.tool_name) || []
    arr.push(u)
    unmatchedByTool.set(u.tool_name, arr)
  }

  // Pick up to 2 per tool, then fill remaining slots with any unmatched
  const toProcess: any[] = []
  for (const [, arr] of unmatchedByTool) {
    toProcess.push(...arr.slice(0, 2))
  }
  // Trim to MAX_SEARCHES, prioritising newer updates
  toProcess.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
  toProcess.splice(MAX_SEARCHES)

  // Log run start
  const runStart = Date.now()
  const { data: runRow } = await supabase.from('job_run_history').insert({ job_id: 'pulse-match', status: 'running', metadata: { to_process: toProcess.length } }).select('id').single()
  const runId = runRow?.id

  let totalMatched = 0
  const errors: string[] = []

  for (const update of toProcess) {
    try {
      const stripped = update.title.replace(new RegExp(`^${update.tool_name}:\\s*`, 'i'), '')
      const query = `${update.tool_name.replace(/-/g, ' ')} ${stripped.split(/\s+/).slice(0, 5).join(' ')}`.trim()
      const publishedAfter = new Date(update.published_at).toISOString()
      const publishedBefore = new Date(new Date(update.published_at).getTime() + SEARCH_WINDOW_DAYS * 86_400_000).toISOString()

      const searchRes = await ytGet(
        `/search?part=snippet&q=${encodeURIComponent(query)}&type=video&publishedAfter=${publishedAfter}&publishedBefore=${publishedBefore}&maxResults=3&relevanceLanguage=en&order=date`,
        apiKey
      )

      const items = searchRes.items || []
      if (!items.length) continue

      const videoIds = items.map((i: any) => i.id?.videoId).filter(Boolean).join(',')
      const videosRes = await ytGet(`/videos?part=snippet&id=${videoIds}`, apiKey)
      const publishedDates = new Map((videosRes.items || []).map((v: any) => [v.id, v.snippet?.publishedAt]))

      const { data: inDb } = await supabase.from('videos').select('id').in('id', videoIds.split(','))
      const inDbSet = new Set((inDb || []).map((v: any) => v.id))

      for (const item of items) {
        const videoId = item.id?.videoId
        if (!videoId) continue
        const videoPublishedAt = publishedDates.get(videoId)
        const hoursAfter = videoPublishedAt
          ? (new Date(videoPublishedAt).getTime() - new Date(update.published_at).getTime()) / 3_600_000
          : null

        const videoUrl = `https://www.youtube.com/watch?v=${videoId}`
        await supabase.from('ai_pulse_video_matches').upsert({
          update_id: update.id,
          video_id: inDbSet.has(videoId) ? videoId : null,
          external_video_url: videoUrl,
          external_video_title: item.snippet?.title || null,
          external_channel_name: item.snippet?.channelTitle || null,
          hours_after_update: hoursAfter,
          match_score: 70,
        }, { onConflict: 'update_id,external_video_url', ignoreDuplicates: true })
        totalMatched++
      }
      console.log(`[pulse-match-trigger] Matched ${items.length} for: ${update.tool_name}`)
    } catch (err: any) {
      errors.push(`${update.tool_name}: ${err.message}`)
      console.error(`[pulse-match-trigger] Error ${update.id}: ${err.message}`)
    }
  }

  // Log run completion
  if (runId) {
    await supabase.from('job_run_history').update({
      finished_at: new Date().toISOString(),
      duration_ms: Date.now() - runStart,
      status: errors.length > toProcess.length / 2 ? 'error' : 'success',
      items_processed: totalMatched,
      error_message: errors.length ? errors.slice(0, 3).join('; ') : null,
      metadata: { to_process: toProcess.length, searches: toProcess.length, errors: errors.length },
    }).eq('id', runId)
  }

  return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matched: totalMatched, ...(errors.length ? { errors: errors.slice(0, 3) } : {}) }) }
}
