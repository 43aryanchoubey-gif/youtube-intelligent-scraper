import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { TeamsClient } from './TeamsClient'

export const dynamic = 'force-dynamic'

export default async function TeamsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let teams: { id: string; name: string; owner_id: string; role: string }[] = []

  try {
    const { data } = await supabase
      .from('team_members')
      .select('role, teams(id, name, owner_id, created_at)')
      .eq('user_id', user.id)

    teams = (data ?? []).map((row) => {
      const raw = row.teams as unknown
      const team = Array.isArray(raw) ? raw[0] : raw as { id: string; name: string; owner_id: string; created_at: string } | null
      return team ? { ...team, role: row.role } : null
    }).filter(Boolean) as { id: string; name: string; owner_id: string; role: string }[]
  } catch (err) {
    console.error('[/teams] Failed to load:', err)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b border-border flex-none">
        <h1 className="text-lg font-semibold text-foreground">Teams</h1>
        <p className="text-sm text-muted-foreground">Collaborate and share collections with your team</p>
      </div>
      <div className="flex-1 overflow-hidden">
        <TeamsClient
          initialTeams={teams}
          currentUserId={user.id}
        />
      </div>
    </div>
  )
}
