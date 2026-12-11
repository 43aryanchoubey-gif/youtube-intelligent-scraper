import { cookies } from 'next/headers'
import { supabase } from '@/lib/supabase'

const SESSION_COOKIE = 'yt-session'
const SESSION_TTL_DAYS = 30

export interface SessionUser {
  id: string
  email: string
  name: string
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token) return null

  const { data } = await supabase
    .from('sessions')
    .select('user_id, expires_at, users(id, email, name)')
    .eq('token', token)
    .single()

  if (!data) return null
  if (new Date(data.expires_at) < new Date()) return null

  const raw = data.users as unknown
  const user = Array.isArray(raw) ? raw[0] : raw as SessionUser | null
  return user ?? null
}

export function sessionCookieOptions(token: string) {
  const expires = new Date()
  expires.setDate(expires.getDate() + SESSION_TTL_DAYS)
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    expires,
    path: '/',
  }
}

export function clearSessionCookie() {
  return {
    name: SESSION_COOKIE,
    value: '',
    httpOnly: true,
    expires: new Date(0),
    path: '/',
  }
}
