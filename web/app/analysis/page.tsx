import { redirect } from 'next/navigation'
import { getAnalysisStatus } from '@/lib/db'
import { getInterests, getWorkContext } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'
import { AnalysisClient } from './AnalysisClient'

export const dynamic = 'force-dynamic'

export default async function AnalysisPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  const userId = user.id

  let status = { total: 0, analyzed: 0, unanalyzed: 0, transcripts: 0, missing_transcripts: 0 }
  let interests: string[] = []
  let workContext = ''

  try {
    ;[status, interests, workContext] = await Promise.all([
      getAnalysisStatus(userId),
      getInterests(userId),
      getWorkContext(userId),
    ])
  } catch (err) {
    console.error('[/analysis] Failed to load:', err)
  }

  return <AnalysisClient initialStatus={status} initialInterests={interests} initialWorkContext={workContext} />
}
