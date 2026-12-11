import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

async function canAccess(collectionId: string, userId: string): Promise<boolean> {
  const { data: col } = await supabase
    .from('collections')
    .select('id, user_id, team_id')
    .eq('id', collectionId)
    .single()
  if (!col) return false
  if (col.user_id === userId) return true
  if (col.team_id) {
    const { data } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('team_id', col.team_id)
      .eq('user_id', userId)
      .single()
    return !!data
  }
  return false
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  if (!await canAccess(params.id, user.id)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { data: collection } = await supabase
    .from('collections')
    .select('id, name, type, created_at')
    .eq('id', params.id)
    .single()

  const { data: cv } = await supabase
    .from('collection_videos')
    .select(`
      added_at,
      videos (
        id, title, url, thumbnail_url, duration, views, upload_date, channel_id,
        channels (name)
      )
    `)
    .eq('collection_id', params.id)
    .order('added_at', { ascending: false })

  const videos = (cv || []).map(row => {
    const v = row.videos as unknown as Record<string, unknown>
    return {
      ...v,
      channel_name: (v?.channels as { name: string } | null)?.name ?? '',
      added_at: row.added_at,
    }
  })

  return NextResponse.json({ collection, videos })
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  // Favourites and watch_later are core system collections — never deletable
  const { data: col } = await supabase
    .from('collections')
    .select('type, user_id, team_id')
    .eq('id', params.id)
    .single()

  if (!col) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (['favourites', 'watch_later'].includes(col.type)) {
    return NextResponse.json({ error: 'Cannot delete this collection' }, { status: 400 })
  }

  // For user-owned collections, require ownership
  if (!col.team_id && col.user_id !== user.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  // For team collections, require team membership
  if (col.team_id) {
    const { data: membership } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('team_id', col.team_id)
      .eq('user_id', user.id)
      .single()
    if (!membership) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { error } = await supabase.from('collections').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
