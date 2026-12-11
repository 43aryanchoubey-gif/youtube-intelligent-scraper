import { NextResponse } from 'next/server'
import { getLearningPath } from '@/lib/learning-path'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const plan = await getLearningPath()
  if (!plan) return NextResponse.json({ plan: null })
  return NextResponse.json({ plan })
}
