export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { supabase } from '@/lib/supabase'
import { clearSessionCookie } from '@/lib/auth'

export async function POST() {
  const cookieStore = await cookies()
  const token = cookieStore.get('yt-session')?.value

  if (token) {
    await supabase.from('sessions').delete().eq('token', token)
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(clearSessionCookie())
  return res
}
