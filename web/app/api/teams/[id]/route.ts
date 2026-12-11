export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { id } = await params

  const { data: membership } = await supabase
    .from('team_members')
    .select('role')
    .eq('team_id', id)
    .eq('user_id', user.id)
    .single()

  if (!membership) return NextResponse.json({ error: 'Not a member' }, { status: 403 })

  const { data: team } = await supabase
    .from('teams')
    .select('id, name, owner_id, invite_code, created_at')
    .eq('id', id)
    .single()

  const { data: members } = await supabase
    .from('team_members')
    .select('role, joined_at, users(id, email, name)')
    .eq('team_id', id)

  const memberList = (members ?? []).map((m) => {
    const raw = m.users as unknown
    const u = Array.isArray(raw) ? raw[0] : raw as { id: string; email: string; name: string } | null
    return { ...u, role: m.role, joined_at: m.joined_at }
  })

  const { data: pending } = await supabase
    .from('team_pending_invites')
    .select('email, role, invited_at')
    .eq('team_id', id)

  return NextResponse.json({ team, members: memberList, pending: pending ?? [] })
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { id } = await params

  const { data: team } = await supabase.from('teams').select('owner_id').eq('id', id).single()
  if (!team || team.owner_id !== user.id) {
    return NextResponse.json({ error: 'Only the owner can delete a team' }, { status: 403 })
  }

  await supabase.from('team_members').delete().eq('team_id', id)
  await supabase.from('teams').delete().eq('id', id)

  return NextResponse.json({ ok: true })
}
