import { NextRequest, NextResponse } from 'next/server'
import { getVideos } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const { searchParams } = req.nextUrl
    // SQL includes both user-specific and global (null user_id) scores
    const result = await getVideos({
      channel_id: searchParams.get('channel_id') || undefined,
      min_score: searchParams.has('min_score') ? Number(searchParams.get('min_score')) : undefined,
      max_score: searchParams.has('max_score') ? Number(searchParams.get('max_score')) : undefined,
      min_duration: searchParams.has('min_duration') ? Number(searchParams.get('min_duration')) : undefined,
      max_duration: searchParams.has('max_duration') ? Number(searchParams.get('max_duration')) : undefined,
      level: searchParams.get('level') || undefined,
      has_transcript: searchParams.get('has_transcript') === 'true' ? true : undefined,
      search: searchParams.get('search') || undefined,
      sort: (searchParams.get('sort') as 'score' | 'date' | 'views' | 'duration') || 'date',
      page: searchParams.has('page') ? Number(searchParams.get('page')) : 1,
      limit: searchParams.has('limit') ? Number(searchParams.get('limit')) : 50,
      user_id: user.id,
    })
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch videos' }, { status: 500 })
  }
}
