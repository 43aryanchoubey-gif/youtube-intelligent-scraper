import { NextResponse } from 'next/server'
import { getChannelById, deleteChannel, getVideosByChannel } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const channel = await getChannelById(params.id)
    if (!channel) return NextResponse.json({ error: 'Channel not found' }, { status: 404 })
    const videos = await getVideosByChannel(params.id)
    return NextResponse.json({ channel, videos })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch channel' }, { status: 500 })
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  try {
    const channel = await getChannelById(params.id)
    if (!channel) return NextResponse.json({ error: 'Channel not found' }, { status: 404 })
    await deleteChannel(params.id)
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete channel' }, { status: 500 })
  }
}
