import { NextRequest, NextResponse } from 'next/server'
import { getTopRecommendations } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const { searchParams } = req.nextUrl
    const limit = searchParams.has('limit') ? Number(searchParams.get('limit')) : 100
    // SQL includes both user-specific and global (null user_id) scores
    const recommendations = await getTopRecommendations(limit, false, 60, user.id)
    return NextResponse.json(recommendations)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch recommendations' }, { status: 500 })
  }
}
