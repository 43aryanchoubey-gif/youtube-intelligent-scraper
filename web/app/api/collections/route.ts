import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const DEFAULT_COLLECTIONS = [
  { name: 'Favourites', type: 'favourites' },
  { name: 'Watch Later', type: 'watch_later' },
]

async function ensureDefaults(userId: string) {
  const { data } = await supabase
    .from('collections')
    .select('type')
    .eq('user_id', userId)
    .in('type', ['favourites', 'watch_later'])

  const existingTypes = new Set((data || []).map(c => c.type))
  const missing = DEFAULT_COLLECTIONS.filter(c => !existingTypes.has(c.type))
  if (missing.length > 0) {
    await supabase.from('collections').insert(
      missing.map(c => ({ ...c, user_id: userId, team_id: null }))
    )
  }
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  await ensureDefaults(user.id)

  // Fetch personal collections
  const { data: personalData, error } = await supabase
    .from('collections')
    .select('id, name, type, team_id, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Fetch team collections for all teams the user belongs to
  const { data: memberships } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', user.id)

  const teamIds = (memberships || []).map(m => m.team_id)
  let teamCollections: typeof personalData = []
  const teamNameMap = new Map<string, string>()
  if (teamIds.length > 0) {
    const { data: teamData } = await supabase
      .from('collections')
      .select('id, name, type, team_id, created_at')
      .in('team_id', teamIds)
      .order('created_at', { ascending: true })
    teamCollections = teamData || []

    // Fetch team names for labelling
    const { data: teamsData } = await supabase
      .from('teams')
      .select('id, name')
      .in('id', teamIds)
    ;(teamsData || []).forEach(t => teamNameMap.set(t.id, t.name))
  }

  const all = [...(personalData || []), ...teamCollections]

  const collections = await Promise.all(all.map(async c => {
    const { count } = await supabase
      .from('collection_videos')
      .select('*', { count: 'exact', head: true })
      .eq('collection_id', c.id)
    return { ...c, video_count: count ?? 0, team_name: c.team_id ? (teamNameMap.get(c.team_id) ?? null) : null }
  }))

  return NextResponse.json({ collections })
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await req.json() as { name: string }
  if (!body.name?.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 })
  }

  const { data, error } = await supabase
    .from('collections')
    .insert({ name: body.name.trim(), type: 'custom', user_id: user.id, team_id: null })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ collection: data })
}
