import { redirect } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'
import { CollectionsClient } from './CollectionsClient'

export const dynamic = 'force-dynamic'

const DEFAULT_COLLECTIONS = [
  { name: 'Favourites', type: 'favourites' },
  { name: 'Watch Later', type: 'watch_later' },
]

export default async function CollectionsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let collections: { id: string; name: string; type: string; team_id?: string | null; team_name?: string | null; created_at: string; video_count: number }[] = []

  try {
    // Ensure default collections exist for this user
    const { data: existingDefaults } = await supabase
      .from('collections')
      .select('type')
      .eq('user_id', user.id)
      .in('type', ['favourites', 'watch_later'])

    const existingTypes = new Set((existingDefaults || []).map(c => c.type))
    const missing = DEFAULT_COLLECTIONS.filter(c => !existingTypes.has(c.type))
    if (missing.length > 0) {
      await supabase.from('collections').insert(
        missing.map(c => ({ ...c, user_id: user.id, team_id: null }))
      )
    }

    const { data: personalData } = await supabase
      .from('collections')
      .select('id, name, type, team_id, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })

    // Fetch team collections for teams the user belongs to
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

      const { data: teamsData } = await supabase
        .from('teams')
        .select('id, name')
        .in('id', teamIds)
      ;(teamsData || []).forEach(t => teamNameMap.set(t.id, t.name))
    }

    const all = [...(personalData || []), ...teamCollections]

    // Get video counts
    collections = await Promise.all(all.map(async c => {
      const { count } = await supabase
        .from('collection_videos')
        .select('*', { count: 'exact', head: true })
        .eq('collection_id', c.id)
      return { ...c, video_count: count ?? 0, team_name: c.team_id ? (teamNameMap.get(c.team_id) ?? null) : null }
    }))
  } catch (err) {
    console.error('[/collections] Failed to load:', err)
  }

  return <CollectionsClient initialCollections={collections} />
}
