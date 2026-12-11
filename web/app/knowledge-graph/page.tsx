import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getInterests } from '@/lib/interests'
import { KnowledgeGraphClient } from './KnowledgeGraphClient'
import type { KnowledgeGraphData } from '../api/knowledge-graph/route'

export const dynamic = 'force-dynamic'

async function getKnowledgeGraphData(userId: string): Promise<KnowledgeGraphData> {
  const { supabase } = await import('@/lib/supabase')

  const { data: rows } = await supabase
    .from('relevance_scores')
    .select('key_topics, score, videos(id, title, url, thumbnail_url)')
    .or(`user_id.eq.${userId},user_id.is.null`)
    .gte('score', 30)
    .not('key_topics', 'is', null)
    .order('score', { ascending: false })
    .limit(500)

  if (!rows || rows.length === 0) {
    return { topics: [], suggestedTags: [], totalAnalysed: 0 }
  }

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
      if (!topicMap.has(key)) topicMap.set(key, { scores: [], videos: [], coOccurrences: new Map() })
      const entry = topicMap.get(key)!
      entry.scores.push(row.score as number)
      if (entry.videos.length < 5) entry.videos.push({ ...video, score: row.score as number })
      for (const other of topics) {
        const ok = other.trim()
        if (ok !== key) entry.coOccurrences.set(ok, (entry.coOccurrences.get(ok) ?? 0) + 1)
      }
    }
  }

  const topics = Array.from(topicMap.entries())
    .map(([name, data]) => ({
      name,
      videoCount: data.scores.length,
      avgScore: Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length),
      videos: data.videos,
      related: Array.from(data.coOccurrences.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t),
    }))
    .sort((a, b) => b.videoCount - a.videoCount)
    .slice(0, 60)

  const existing = (await getInterests(userId)).map((i: string) => i.toLowerCase())

  const suggestedTags = topics
    .filter(t => t.videoCount >= 3 && t.avgScore >= 60 &&
      !existing.some((i: string) => i.includes(t.name.toLowerCase()) || t.name.toLowerCase().includes(i.split(' ')[0])))
    .slice(0, 10)
    .map(t => t.name)

  return { topics, suggestedTags, totalAnalysed: rows.length }
}

export default async function KnowledgeGraphPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let data: KnowledgeGraphData = { topics: [], suggestedTags: [], totalAnalysed: 0 }
  let embedStatus = { total: 0, embedded: 0, pending: 0 }

  try {
    ;[data, embedStatus] = await Promise.all([
      getKnowledgeGraphData(user.id),
      (async () => {
        const { supabase } = await import('@/lib/supabase')
        const [t, e] = await Promise.all([
          supabase.from('videos').select('id', { count: 'exact', head: true }),
          supabase.from('video_vectors').select('video_id', { count: 'exact', head: true }),
        ])
        const total = t.count ?? 0
        const embedded = e.count ?? 0
        return { total, embedded, pending: total - embedded }
      })(),
    ])
  } catch (err) {
    console.error('[/knowledge-graph] Failed to load:', err)
  }

  const embeddingEnabled = Boolean(process.env.OPENAI_API_KEY)

  return (
    <KnowledgeGraphClient
      data={data}
      embeddingEnabled={embeddingEnabled}
      embeddingStats={embedStatus}
    />
  )
}
