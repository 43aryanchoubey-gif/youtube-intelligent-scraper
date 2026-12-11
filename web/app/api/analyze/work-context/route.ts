import { NextRequest, NextResponse } from 'next/server'
import { getWorkContext, saveWorkContext } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    return NextResponse.json({ work_context: await getWorkContext(user.id) })
  } catch {
    return NextResponse.json({ error: 'Failed to fetch work context' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const body = await req.json() as { work_context: string }
    if (typeof body.work_context !== 'string') {
      return NextResponse.json({ error: 'work_context must be a string' }, { status: 400 })
    }
    await saveWorkContext(user.id, body.work_context)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Failed to save work context' }, { status: 500 })
  }
}
