export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { randomUUID } from 'crypto'
import { supabase } from '@/lib/supabase'
import { sessionCookieOptions } from '@/lib/auth'

export async function POST(req: Request) {
  const { email, name, password } = await req.json()
  if (!email || !name || !password) {
    return NextResponse.json({ error: 'All fields required' }, { status: 400 })
  }


  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('email', email.toLowerCase())
    .single()

  if (existing) {
    return NextResponse.json({ error: 'Email already registered' }, { status: 409 })
  }

  const password_hash = await bcrypt.hash(password, 12)

  const { data: user, error } = await supabase
    .from('users')
    .insert({ email: email.toLowerCase(), name, password_hash })
    .select('id, email, name')
    .single()

  if (error || !user) {
    return NextResponse.json({ error: 'Registration failed' }, { status: 500 })
  }

  const token = randomUUID()
  const expires_at = new Date()
  expires_at.setDate(expires_at.getDate() + 30)

  await supabase.from('sessions').insert({ user_id: user.id, token, expires_at })

  // Auto-join any teams that sent a pending invite to this email
  const { data: pendingInvites } = await supabase
    .from('team_pending_invites')
    .select('team_id, role')
    .eq('email', email.toLowerCase())

  if (pendingInvites?.length) {
    await supabase.from('team_members').upsert(
      pendingInvites.map(inv => ({ team_id: inv.team_id, user_id: user.id, role: inv.role })),
      { onConflict: 'team_id,user_id' }
    )
    await supabase.from('team_pending_invites').delete().eq('email', email.toLowerCase())
  }

  const res = NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } })
  res.cookies.set(sessionCookieOptions(token))
  return res
}
