export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getInterests, saveInterests } from '@/lib/interests'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const interests = await getInterests(user.id)
  return NextResponse.json({ interests })
}

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await request.json()
  const interests: string[] = Array.isArray(body.interests) ? body.interests : []

  await saveInterests(user.id, interests)
  return NextResponse.json({ ok: true })
}
