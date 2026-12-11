import { NextResponse } from 'next/server'
import { getTopics } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  try {
    const topics = await getTopics()
    return NextResponse.json(topics)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch topics' }, { status: 500 })
  }
}
