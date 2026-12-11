import { NextResponse } from 'next/server'
import { getSupabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function POST() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const supabase = getSupabase()

  // Write trigger to Supabase — the local watcher picks this up via Realtime
  const { error } = await supabase.from('settings').upsert(
    {
      key: 'pipeline_trigger',
      value: `${user.email} @ ${new Date().toISOString()}`,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  )

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ ok: true, message: 'Analysis triggered — running on your machine via claude -p' })
}
