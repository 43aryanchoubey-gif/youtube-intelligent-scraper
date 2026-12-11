import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { DiscoverClient } from './DiscoverClient'

export const dynamic = 'force-dynamic'

export default async function DiscoverPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  return <DiscoverClient />
}
