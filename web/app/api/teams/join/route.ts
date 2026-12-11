export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export async function POST(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { code } = await req.json() as { code: string }
  if (!code?.trim()) return NextResponse.json({ error: 'Invite code required' }, { status: 400 })

  const { data: team } = await supabase
    .from('teams')
    .select('id, name, owner_id, invite_code')
    .eq('invite_code', code.trim().toLowerCase())
    .single()

  if (!team) return NextResponse.json({ error: 'Invalid invite code' }, { status: 404 })

  // Already a member?
  const { data: existing } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('team_id', team.id)
    .eq('user_id', user.id)
    .single()

  if (existing) return NextResponse.json({ team, alreadyMember: true })

  await supabase.from('team_members').insert({ team_id: team.id, user_id: user.id, role: 'member' })

  return NextResponse.json({ team, joined: true }, { status: 201 })
}
