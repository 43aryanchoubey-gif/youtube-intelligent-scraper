export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { data } = await supabase
    .from('team_members')
    .select('role, joined_at, teams(id, name, owner_id, created_at)')
    .eq('user_id', user.id)

  const teams = (data ?? []).map((row) => {
    const raw = row.teams as unknown
    const team = Array.isArray(raw) ? raw[0] : raw as { id: string; name: string; owner_id: string; created_at: string } | null
    return { ...team, role: row.role, joined_at: row.joined_at }
  }).filter(Boolean)

  return NextResponse.json({ teams })
}

export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { name } = await req.json()
  if (!name?.trim()) return NextResponse.json({ error: 'Team name required' }, { status: 400 })


  const inviteCode = Math.random().toString(36).slice(2, 10)

  const { data: team, error } = await supabase
    .from('teams')
    .insert({ name: name.trim(), owner_id: user.id, invite_code: inviteCode })
    .select('id, name, owner_id, invite_code, created_at')
    .single()

  if (error || !team) return NextResponse.json({ error: 'Failed to create team' }, { status: 500 })

  await supabase.from('team_members').insert({ team_id: team.id, user_id: user.id, role: 'admin' })

  // Create default shared collections for the team
  await supabase.from('collections').insert([
    { name: 'Team Watch Later', type: 'team_watch_later', team_id: team.id, user_id: null },
    { name: 'Team Important', type: 'team_important', team_id: team.id, user_id: null },
  ])

  return NextResponse.json({ team }, { status: 201 })
}
