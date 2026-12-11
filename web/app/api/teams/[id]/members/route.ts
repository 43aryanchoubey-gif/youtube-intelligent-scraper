export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'
import { sendTeamInviteEmail } from '@/lib/email'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { id: team_id } = await params
  const { email, role = 'member' } = await req.json()
  if (!email) return NextResponse.json({ error: 'Email required' }, { status: 400 })


  const { data: requester } = await supabase
    .from('team_members')
    .select('role')
    .eq('team_id', team_id)
    .eq('user_id', user.id)
    .single()

  if (!requester || requester.role === 'member') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
  }

  // Fetch team details for the email
  const { data: team } = await supabase
    .from('teams')
    .select('name, invite_code')
    .eq('id', team_id)
    .single()

  if (!team) return NextResponse.json({ error: 'Team not found' }, { status: 404 })

  const { data: invitee } = await supabase
    .from('users')
    .select('id, email, name')
    .eq('email', email.toLowerCase())
    .single()

  // If user doesn't exist yet, store pending invite + send email
  if (!invitee) {
    await supabase.from('team_pending_invites').upsert(
      { team_id, email: email.toLowerCase(), role, invited_by: user.id },
      { onConflict: 'team_id,email' }
    )
    await sendTeamInviteEmail({
      toEmail: email.toLowerCase(),
      toName: null,
      invitedByName: user.name,
      teamName: team.name,
      inviteCode: team.invite_code,
      userExists: false,
    }).catch(() => {})
    return NextResponse.json({
      ok: true,
      invited: true,
      pending: { email: email.toLowerCase(), role, invited_at: new Date().toISOString() },
      message: 'Invite email sent — they need to register first',
    })
  }

  const { error } = await supabase
    .from('team_members')
    .upsert({ team_id, user_id: invitee.id, role }, { onConflict: 'team_id,user_id' })

  if (error) return NextResponse.json({ error: 'Failed to add member' }, { status: 500 })

  await supabase.from('notifications').insert({
    user_id: invitee.id,
    type: 'team_invite',
    payload: { team_id, invited_by: user.name },
  })

  // Send email notification to existing user
  await sendTeamInviteEmail({
    toEmail: invitee.email,
    toName: invitee.name,
    invitedByName: user.name,
    teamName: team.name,
    inviteCode: team.invite_code,
    userExists: true,
  }).catch(() => {}) // never block the response on email failure

  return NextResponse.json({ ok: true, member: { ...invitee, role } })
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { id: team_id } = await params
  const { userId } = await req.json()


  const { data: requester } = await supabase
    .from('team_members')
    .select('role')
    .eq('team_id', team_id)
    .eq('user_id', user.id)
    .single()

  const isSelf = userId === user.id
  if (!isSelf && (!requester || requester.role === 'member')) {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
  }

  await supabase.from('team_members').delete().eq('team_id', team_id).eq('user_id', userId)

  return NextResponse.json({ ok: true })
}
