import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getAllChannels } from '@/lib/db'
import { getInterests } from '@/lib/interests'
import { ChannelsClient } from './ChannelsClient'
import type { Channel } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function ChannelsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let channels: Channel[] = []
  let interests: string[] = []

  try {
    ;[channels, interests] = await Promise.all([getAllChannels(), getInterests(user.id)])
  } catch (err) {
    console.error('[/channels] Failed to load:', err)
  }

  return <ChannelsClient initialChannels={channels} currentInterests={interests} />
}
