import { redirect } from 'next/navigation'
import { getWatchHistory } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { WatchHistoryClient } from './WatchHistoryClient'
import type { WatchHistoryEntry } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function WatchHistoryPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let history: WatchHistoryEntry[] = []

  try {
    history = await getWatchHistory(user.id)
  } catch (err) {
    console.error('[/watch-history] Failed to load:', err)
  }

  return <WatchHistoryClient initialHistory={history} />
}
