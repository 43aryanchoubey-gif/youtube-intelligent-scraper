export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { data } = await supabase
    .from('user_settings')
    .select('value')
    .eq('user_id', user.id)
    .eq('key', 'user_projects')
    .single()

  const projects = data?.value ? JSON.parse(data.value) : []
  return NextResponse.json({ projects })
}

export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await request.json()
  const projects = body.projects ?? []

  await supabase
    .from('user_settings')
    .upsert(
      { user_id: user.id, key: 'user_projects', value: JSON.stringify(projects) },
      { onConflict: 'user_id,key' }
    )

  return NextResponse.json({ ok: true })
}
