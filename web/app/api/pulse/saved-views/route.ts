import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
)

const SETTINGS_KEY = 'pulse_saved_views'

interface SavedView {
  name: string
  sourceType: string | null
  tool: string | null
}

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { data } = await supabase
    .from('user_settings')
    .select('value')
    .eq('user_id', user.id)
    .eq('key', SETTINGS_KEY)
    .single()

  let views: SavedView[] = []
  try { if (data?.value) views = JSON.parse(data.value) } catch {}

  return NextResponse.json({ views })
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { name, sourceType, tool } = await req.json()
  if (!name?.trim()) return NextResponse.json({ error: 'Name is required' }, { status: 400 })

  const { data: existing } = await supabase
    .from('user_settings')
    .select('value')
    .eq('user_id', user.id)
    .eq('key', SETTINGS_KEY)
    .single()

  let views: SavedView[] = []
  try { if (existing?.value) views = JSON.parse(existing.value) } catch {}

  if (views.length >= 10) return NextResponse.json({ error: 'Maximum 10 saved views' }, { status: 400 })

  views.push({ name: name.trim(), sourceType: sourceType || null, tool: tool || null })

  await supabase.from('user_settings').upsert({
    user_id: user.id,
    key: SETTINGS_KEY,
    value: JSON.stringify(views),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,key' })

  return NextResponse.json({ views })
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const index = parseInt(req.nextUrl.searchParams.get('index') || '-1')
  if (index < 0) return NextResponse.json({ error: 'Invalid index' }, { status: 400 })

  const { data: existing } = await supabase
    .from('user_settings')
    .select('value')
    .eq('user_id', user.id)
    .eq('key', SETTINGS_KEY)
    .single()

  let views: SavedView[] = []
  try { if (existing?.value) views = JSON.parse(existing.value) } catch {}

  views.splice(index, 1)

  await supabase.from('user_settings').upsert({
    user_id: user.id,
    key: SETTINGS_KEY,
    value: JSON.stringify(views),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,key' })

  return NextResponse.json({ views })
}
