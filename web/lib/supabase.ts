import 'server-only'
import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _client: SupabaseClient | null = null

// Server-side client with service role — initialised lazily so build-time
// static analysis doesn't crash when env vars aren't present yet.
export function getSupabase(): SupabaseClient {
  if (!_client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('Supabase env vars not configured')
    _client = createClient(url, key, { auth: { persistSession: false } })
  }
  return _client
}

// Named export kept for backwards compatibility — resolves on first call
// Methods are bound to the client so `this` is correct when called.
export const supabase = new Proxy({} as SupabaseClient, {
  get(_t, prop) {
    const client = getSupabase()
    const val = (client as any)[prop]
    return typeof val === 'function' ? val.bind(client) : val
  },
})
