import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _browserClient: SupabaseClient | null = null

export const supabaseBrowser = new Proxy({} as SupabaseClient, {
  get(_t, prop) {
    if (!_browserClient) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (!url || !key) throw new Error('Supabase env vars not configured')
      _browserClient = createClient(url, key)
    }
    const val = (_browserClient as any)[prop]
    return typeof val === 'function' ? val.bind(_browserClient) : val
  },
})
