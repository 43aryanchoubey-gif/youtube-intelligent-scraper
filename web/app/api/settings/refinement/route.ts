export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { getRefinement, saveRefinement } from '@/lib/interests'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const refinement = await getRefinement(user.id)
  return NextResponse.json(refinement)
}

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await request.json()
  await saveRefinement(user.id, body)
  return NextResponse.json({ ok: true })
}
