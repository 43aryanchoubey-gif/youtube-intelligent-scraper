export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { randomUUID } from 'crypto'
import { supabase } from '@/lib/supabase'
import { sessionCookieOptions } from '@/lib/auth'

export async function POST(req: Request) {
  const { email, password } = await req.json()
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password required' }, { status: 400 })
  }


  const { data: user } = await supabase
    .from('users')
    .select('id, email, name, password_hash')
    .eq('email', email.toLowerCase())
    .single()

  if (!user) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
  }

  const valid = await bcrypt.compare(password, user.password_hash)
  if (!valid) {
    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 })
  }

  const token = randomUUID()
  const expires_at = new Date()
  expires_at.setDate(expires_at.getDate() + 30)

  await supabase.from('sessions').insert({ user_id: user.id, token, expires_at })

  const res = NextResponse.json({ user: { id: user.id, email: user.email, name: user.name } })
  res.cookies.set(sessionCookieOptions(token))
  return res
}
