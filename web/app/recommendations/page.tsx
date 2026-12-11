import { redirect } from 'next/navigation'
import { getTopRecommendations, getTopics, isAnalysisStale } from '@/lib/db'
import { getWorkContext, getRefinement, type RefinementData } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'
import { RecommendationsClient } from './RecommendationsClient'
import type { Video } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function RecommendationsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const userId = user.id

  let recommendations: Video[] = []
  let topics: Array<{ topic: string; count: number }> = []
  let stale = false
  let workContext = ''
  let refinement: RefinementData = { goals: [], roadblocks: [], priorKnowledge: [], skillLevel: '', maxDuration: 0, minDuration: 0, recencyDays: 0, minViews: 0 }

  try {
    ;[recommendations, topics, stale, workContext, refinement] = await Promise.all([
      getTopRecommendations(2500, false, 0, userId),
      getTopics(),
      isAnalysisStale(),
      getWorkContext(userId),
      getRefinement(userId),
    ])
  } catch (err) {
    console.error('[/recommendations] Failed to load:', err)
  }

  return (
    <RecommendationsClient
      initialVideos={recommendations}
      topics={topics.slice(0, 30)}
      analysisStale={stale}
      workContext={workContext}
      initialRefinement={refinement}
    />
  )
}
