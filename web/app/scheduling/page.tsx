export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { SchedulingClient } from './SchedulingClient'

export default async function SchedulingPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Scheduling</h1>
        <p className="text-sm text-muted-foreground mt-1">
          View, manage and monitor all scheduled analysis jobs.
        </p>
      </div>
      <SchedulingClient />
    </div>
  )
}
