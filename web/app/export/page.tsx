import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getStats } from '@/lib/db'
import { ExportClient } from './ExportClient'
import type { DbStats } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function ExportPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let stats: DbStats = {
    total_channels: 0,
    total_videos: 0,
    total_transcripts: 0,
    total_analyzed: 0,
    total_watched: 0,
    avg_relevance_score: null,
  }

  try {
    stats = await getStats(user.id)
  } catch (err) {
    console.error('[/export] Failed to load stats:', err)
  }

  return <ExportClient stats={stats} />
}
