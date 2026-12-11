import { NextRequest, NextResponse } from 'next/server'
import { getInterests, saveInterests } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const interests = await getInterests(user.id)
    return NextResponse.json({ interests })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch interests' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const body = await req.json() as { interests: string[] }
    if (!Array.isArray(body.interests)) {
      return NextResponse.json({ error: 'interests must be an array' }, { status: 400 })
    }
    const cleaned = body.interests
      .filter((i): i is string => typeof i === 'string' && i.trim().length > 0)
      .map(i => i.trim().slice(0, 100))
      .slice(0, 20)
    await saveInterests(user.id, cleaned)
    return NextResponse.json({ success: true, interests: cleaned })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to save interests' }, { status: 500 })
  }
}
