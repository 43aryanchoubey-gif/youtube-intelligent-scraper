import { NextRequest, NextResponse } from 'next/server'
import { markWatched, unmarkWatched, updateWatchEntry } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  { params }: { params: { videoId: string } }
) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    await markWatched(params.videoId, user.id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to mark as watched' }, { status: 500 })
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { videoId: string } }
) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    const body = await req.json() as { rating?: number | null; notes?: string | null }
    const rating = body.rating != null ? Math.min(5, Math.max(1, Math.round(Number(body.rating)))) : null
    const notes = body.notes != null ? String(body.notes).slice(0, 5_000) : null
    await updateWatchEntry(params.videoId, user.id, rating, notes)
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update watch entry' }, { status: 500 })
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: { videoId: string } }
) {
  try {
    const user = await getSessionUser()
    if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
    await unmarkWatched(params.videoId, user.id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to unwatch video' }, { status: 500 })
  }
}
