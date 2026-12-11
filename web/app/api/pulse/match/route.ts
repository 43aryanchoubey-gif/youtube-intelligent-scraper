import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'
const MAX_UPDATES = 24        // 2 per tool across ~12 tools per run
const MAX_VIDEOS_PER_UPDATE = 5

// Human-readable tool label for search
const TOOL_LABEL: Record<string, string> = {
  'claude-code': 'Claude Code',
  'claude-api': 'Claude API',
  'anthropic': 'Anthropic Claude',
  'openai': 'OpenAI',
  'gemini': 'Google Gemini AI',
  'google-ai': 'Google Gemini AI',
  'langchain': 'LangChain',
  'continue': 'Continue dev AI',
  'cursor': 'Cursor AI editor',
  'reddit-claudeai': 'Claude AI',
  'reddit-chatgpt': 'ChatGPT',
  'reddit-cursor': 'Cursor AI',
}

/**
 * Build a broad, popular-friendly search query from an update title.
 * For Reddit posts the title IS the topic — use it directly with the AI tool label.
 * For RSS/GitHub strips version numbers and package prefixes.
 */
function buildSearchQuery(title: string, toolName: string, sourceType?: string): string {
  const label = TOOL_LABEL[toolName] || toolName.replace(/-/g, ' ')
  // Strip leading "tool_name: " prefix that we prepend when storing
  let s = title
    .replace(new RegExp(`^${toolName}[:\\s]+`, 'i'), '')
    .replace(/\s+/g, ' ')
    .trim()

  if (sourceType === 'reddit') {
    // Reddit titles are already human-readable topics — use up to 8 words for precision
    const words = s.split(' ').filter(Boolean).slice(0, 8).join(' ')
    return words.length > 5 ? words : `${label} ${words}`.trim()
  }

  // RSS/GitHub: strip version numbers, keep meaningful topic words
  s = s
    .replace(/v?\d+\.\d+[\d.]*/g, '')
    .replace(/[-—–,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const words = s.split(' ').filter(Boolean).slice(0, 5).join(' ')
  return `${label} ${words}`.trim()
}

export async function POST() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) {
    return NextResponse.json({ error: 'YOUTUBE_API_KEY not set', matched: 0 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  await supabase.from('settings').upsert(
    { key: 'pulse_match_last_run', value: new Date().toISOString(), updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  )

  // Fetch all updates within 14 days so no tool is starved by newer posts
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
  const { data: updates } = await supabase
    .from('ai_pulse_updates')
    .select('id, tool_name, title, published_at, source_type')
    .gte('published_at', since)
    .order('published_at', { ascending: false })
    .limit(200)

  if (!updates?.length) return NextResponse.json({ matched: 0 })

  // Delete sentinel rows (match_score -1 = previously failed) so they get retried
  await supabase.from('ai_pulse_video_matches').delete().eq('match_score', -1)

  const { data: existingMatches } = await supabase
    .from('ai_pulse_video_matches')
    .select('update_id')
    .in('update_id', updates.map(u => u.id))
    .gt('match_score', -1)

  const alreadyMatched = new Set((existingMatches || []).map((m: any) => m.update_id))
  const unmatched = updates.filter(u => !alreadyMatched.has(u.id))

  // Round-robin: pick up to ceil(MAX_UPDATES/toolCount) per tool so every
  // tool gets coverage each run, not just the most-recently-published ones.
  // Sort tools by ascending existing-match-count so under-matched tools (e.g.
  // wordpress, reddit-chatgpt) are processed first before quota is exhausted.
  const byTool = new Map<string, typeof unmatched>()
  for (const u of unmatched) {
    const list = byTool.get(u.tool_name) ?? []
    list.push(u)
    byTool.set(u.tool_name, list)
  }
  const matchedCountByTool = new Map<string, number>()
  for (const u of updates) {
    if (alreadyMatched.has(u.id)) {
      matchedCountByTool.set(u.tool_name, (matchedCountByTool.get(u.tool_name) ?? 0) + 1)
    }
  }
  const sortedTools = Array.from(byTool.entries()).sort(
    (a, b) => (matchedCountByTool.get(a[0]) ?? 0) - (matchedCountByTool.get(b[0]) ?? 0)
  )
  const perTool = Math.ceil(MAX_UPDATES / Math.max(sortedTools.length, 1))
  const toProcess: typeof unmatched = []
  for (const [, toolUpdates] of sortedTools) {
    toProcess.push(...toolUpdates.slice(0, perTool))
    if (toProcess.length >= MAX_UPDATES) break
  }
  toProcess.splice(MAX_UPDATES)

  if (!toProcess.length) return NextResponse.json({ matched: 0, message: 'All already matched' })

  let totalMatched = 0
  const now = new Date().toISOString()

  for (const update of toProcess) {
    try {
      const query = buildSearchQuery(update.title, update.tool_name, (update as any).source_type)

      // Search broadly — no date window, order by viewCount to surface popular creators
      const url = `${YOUTUBE_API}/search?part=snippet&q=${encodeURIComponent(query)}&type=video&maxResults=20&relevanceLanguage=en&order=viewCount&key=${apiKey}`
      const res = await fetch(url)
      if (!res.ok) {
        console.error(`[pulse/match] YouTube API ${res.status} for ${update.id}`)
        if (res.status === 403) break  // quota exceeded — stop all processing
        continue
      }

      const data = await res.json()
      let candidates: any[] = data.items || []

      // Fallback: label-only search if specific returned nothing
      if (!candidates.length) {
        const label = TOOL_LABEL[update.tool_name] || update.tool_name.replace(/-/g, ' ')
        const broadUrl = `${YOUTUBE_API}/search?part=snippet&q=${encodeURIComponent(label)}&type=video&maxResults=20&relevanceLanguage=en&order=viewCount&key=${apiKey}`
        const broadRes = await fetch(broadUrl)
        if (!broadRes.ok) {
          console.error(`[pulse/match] YouTube API ${broadRes.status} (fallback) for ${update.id}`)
          if (broadRes.status === 403) break
          continue
        }
        const broadData = await broadRes.json()
        candidates = broadData.items || []
      }

      if (!candidates.length) {
        continue
      }

      // Fetch view counts for all candidates and sort best-first (1 quota unit per batch)
      const videoIds = candidates.map((i: any) => i.id?.videoId).filter(Boolean)
      const viewMap: Record<string, number> = {}
      if (videoIds.length > 0) {
        const statsRes = await fetch(`${YOUTUBE_API}/videos?part=statistics&id=${videoIds.join(',')}&key=${apiKey}`)
        if (!statsRes.ok) {
          console.error(`[pulse/match] YouTube stats API ${statsRes.status}`)
          if (statsRes.status === 403) break
          continue
        }
        const statsData = await statsRes.json()
        for (const v of (statsData.items || [])) {
          viewMap[v.id] = parseInt(v.statistics?.viewCount || '0', 10)
        }
        candidates.sort((a: any, b: any) => (viewMap[b.id?.videoId] || 0) - (viewMap[a.id?.videoId] || 0))
      }

      const items = candidates.slice(0, MAX_VIDEOS_PER_UPDATE)

      for (const item of items) {
        const videoId = item.id?.videoId
        if (!videoId) continue

        const videoTitle = item.snippet?.title || null
        const channelName = item.snippet?.channelTitle || null
        const videoPublished = item.snippet?.publishedAt || null
        const hoursAfter = videoPublished
          ? (new Date(videoPublished).getTime() - new Date(update.published_at).getTime()) / 3_600_000
          : null
        const viewCount = viewMap[videoId] || 0

        const { data: inDb } = await supabase.from('videos').select('id').eq('id', videoId).maybeSingle()

        const externalUrl = inDb ? null : `https://www.youtube.com/watch?v=${videoId}`
        const { error } = await supabase.from('ai_pulse_video_matches').insert({
          update_id: update.id,
          video_id: inDb ? videoId : null,
          external_video_url: externalUrl,
          external_video_title: videoTitle,
          external_channel_name: channelName,
          hours_after_update: hoursAfter,
          match_score: viewCount > 0 ? Math.round(viewCount / 1000) : 75,
        })
        if (!error) totalMatched++
        else if (error.code !== '23505') console.error(`[pulse/match] Insert error ${error.code}: ${error.message}`)
      }
    } catch (err: any) {
      console.error(`[pulse/match] Error on ${update.id}: ${err.message}`)
    }
  }

  return NextResponse.json({ matched: totalMatched, processed: toProcess.length })
}
