import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getLearningPath } from '@/lib/learning-path'
import { LearningPathClient } from './LearningPathClient'
import type { LearningPlan } from '@/lib/learning-path'

export const dynamic = 'force-dynamic'

export default async function LearningPathPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let plan: LearningPlan | null = null

  try {
    plan = await getLearningPath()
  } catch (err) {
    console.error('[/learning-path] Failed to load:', err)
  }

  return <LearningPathClient initialPlan={plan} />
}
