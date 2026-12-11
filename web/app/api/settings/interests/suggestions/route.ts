import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/settings/interests/suggestions
 *
 * Returns two sets of interest suggestions for the current user:
 *  1. `fromLibrary`  — topics extracted from already-analysed videos in the DB,
 *     ranked by how many videos cover them (most popular first).
 *  2. `defaults`     — the platform-wide default interests stored in the
 *     `settings` table (key = 'default_interests'), so admins can update
 *     them without a code deploy.
 *
 * The caller (settings page / onboarding) merges and de-dupes these.
 */
export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  // ── 1. Aggregate topics from existing relevance_scores ──────────────────────
  const { data: rows } = await supabase
    .from('relevance_scores')
    .select('key_topics')
    .not('key_topics', 'is', null)
    .gte('score', 50) // only well-scored videos contribute

  const topicFreq = new Map<string, number>()
  for (const row of rows ?? []) {
    try {
      const topics: string[] = JSON.parse(row.key_topics)
      for (const t of topics) {
        const k = t.trim()
        if (k) topicFreq.set(k, (topicFreq.get(k) ?? 0) + 1)
      }
    } catch { /* skip malformed */ }
  }

  const fromLibrary = Array.from(topicFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([topic, count]) => ({ topic, count }))

  // ── 2. Platform defaults from DB ─────────────────────────────────────────────
  const { data: defaultRow } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'default_interests')
    .single()

  let defaults: string[] = []
  try {
    if (defaultRow?.value) defaults = JSON.parse(defaultRow.value) as string[]
  } catch { /* ignore */ }

  return NextResponse.json({ fromLibrary, defaults })
}
