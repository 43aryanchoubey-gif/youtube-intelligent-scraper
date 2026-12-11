import { NextResponse } from 'next/server'
import { getAnalysisStatus } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const status = await getAnalysisStatus(user.id)
    return NextResponse.json(status)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch analysis status' }, { status: 500 })
  }
}
