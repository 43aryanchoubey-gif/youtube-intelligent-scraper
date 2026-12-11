import { redirect } from 'next/navigation'
import { getInterests } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'
import { DiscoverClient } from './DiscoverClient'

export const dynamic = 'force-dynamic'

export default async function DiscoverPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let interests: string[] = []
  try {
    interests = await getInterests(user.id)
  } catch (err) {
    console.error('[/channels/discover] Failed to load:', err)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b border-border flex-none">
        <h1 className="text-lg font-semibold text-foreground">Discover</h1>
        <p className="text-sm text-muted-foreground">Find new channels and expand your interest tags</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        <DiscoverClient currentInterests={interests} />
      </div>
    </div>
  )
}
