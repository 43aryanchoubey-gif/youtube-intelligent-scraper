import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

async function verifyOwnership(collectionId: string, userId: string): Promise<boolean> {
  const { data: col } = await supabase
    .from('collections')
    .select('id, user_id, team_id')
    .eq('id', collectionId)
    .single()
  if (!col) return false
  // Personal collection
  if (col.user_id === userId) return true
  // Team collection — verify the user is a member of the team
  if (col.team_id) {
    const { data: membership } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('team_id', col.team_id)
      .eq('user_id', userId)
      .single()
    return !!membership
  }
  return false
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  if (!await verifyOwnership(params.id, user.id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { data, error } = await supabase
    .from('collection_videos')
    .select('video_id')
    .eq('collection_id', params.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ video_ids: (data || []).map((r: any) => r.video_id) })
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await req.json() as { video_id: string }
  if (!body.video_id) return NextResponse.json({ error: 'video_id required' }, { status: 400 })

  if (!await verifyOwnership(params.id, user.id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { error } = await supabase
    .from('collection_videos')
    .upsert(
      { collection_id: params.id, video_id: body.video_id },
      { onConflict: 'collection_id,video_id' }
    )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { video_id } = await req.json() as { video_id: string }
  if (!video_id) return NextResponse.json({ error: 'video_id required' }, { status: 400 })

  if (!await verifyOwnership(params.id, user.id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { error } = await supabase
    .from('collection_videos')
    .delete()
    .eq('collection_id', params.id)
    .eq('video_id', video_id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
