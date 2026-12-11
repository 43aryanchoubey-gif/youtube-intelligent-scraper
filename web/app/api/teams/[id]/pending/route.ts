export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { id: team_id } = await params
  const email = new URL(req.url).searchParams.get('email')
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

  await supabase.from('team_pending_invites').delete().eq('team_id', team_id).eq('email', email.toLowerCase())

  return NextResponse.json({ ok: true })
}
