import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export interface TopicNode {
  name: string
  videoCount: number
  avgScore: number
  videos: { id: string; title: string; url: string; thumbnail_url: string | null; score: number }[]
  related: string[]
}

export interface KnowledgeGraphData {
  topics: TopicNode[]
  suggestedTags: string[]
  totalAnalysed: number
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { data: rows } = await supabase
    .from('relevance_scores')
    .select(`
      key_topics,
      score,
      videos (id, title, url, thumbnail_url)
    `)
    .or(`user_id.eq.${user.id},user_id.is.null`)
    .gte('score', 30)
    .not('key_topics', 'is', null)
    .order('score', { ascending: false })
    .limit(500)

  if (!rows || rows.length === 0) {
    return NextResponse.json({ topics: [], suggestedTags: [], totalAnalysed: 0 })
  }

  // Build topic → videos map
  const topicMap = new Map<string, {
    scores: number[]
    videos: { id: string; title: string; url: string; thumbnail_url: string | null; score: number }[]
    coOccurrences: Map<string, number>
  }>()

  for (const row of rows) {
    let topics: string[] = []
    try { topics = JSON.parse(row.key_topics as string) } catch { continue }
    if (!Array.isArray(topics) || topics.length === 0) continue

    const videoRaw = row.videos as unknown
    const video = Array.isArray(videoRaw) ? videoRaw[0] : videoRaw as { id: string; title: string; url: string; thumbnail_url: string | null } | null
    if (!video) continue

    for (const topic of topics) {
      const key = topic.trim()
      if (!key) continue
      if (!topicMap.has(key)) {
        topicMap.set(key, { scores: [], videos: [], coOccurrences: new Map() })
      }
      const entry = topicMap.get(key)!
      entry.scores.push(row.score as number)
      if (entry.videos.length < 5) {
        entry.videos.push({ ...video, score: row.score as number })
      }

      // Track co-occurrences for edges
      for (const other of topics) {
        const otherKey = other.trim()
        if (otherKey !== key) {
          entry.coOccurrences.set(otherKey, (entry.coOccurrences.get(otherKey) ?? 0) + 1)
        }
      }
    }
  }

  // Convert to TopicNode array, sort by video count
  const topics: TopicNode[] = Array.from(topicMap.entries())
    .map(([name, data]) => ({
      name,
      videoCount: data.scores.length,
      avgScore: Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length),
      videos: data.videos,
      related: Array.from(data.coOccurrences.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([t]) => t),
    }))
    .sort((a, b) => b.videoCount - a.videoCount)
    .slice(0, 60)

  // Suggested tags: topics with high frequency + high avg score that could be interests
  const { data: interestsRow } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'interests')
    .single()

  const existingInterests: string[] = interestsRow?.value
    ? JSON.parse(interestsRow.value).map((i: string) => i.toLowerCase())
    : []

  const suggestedTags = topics
    .filter(t =>
      t.videoCount >= 3 &&
      t.avgScore >= 60 &&
      !existingInterests.some(i => i.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(i.split(' ')[0]))
    )
    .slice(0, 10)
    .map(t => t.name)

  return NextResponse.json({
    topics,
    suggestedTags,
    totalAnalysed: rows.length,
  } satisfies KnowledgeGraphData)
}
