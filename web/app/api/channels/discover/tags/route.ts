export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getInterests } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const [currentInterests, { data: scores }] = await Promise.all([
    getInterests(user.id),
    supabase
      .from('relevance_scores')
      .select('key_topics')
      .not('key_topics', 'is', null)
      .limit(200),
  ])

  const existing = new Set(currentInterests.map((t: string) => t.toLowerCase()))

  const freq: Record<string, number> = {}
  for (const row of scores ?? []) {
    let topics: string[] = []
    try {
      topics = JSON.parse(row.key_topics ?? '[]')
    } catch {
      topics = (row.key_topics ?? '').split(',').map((s: string) => s.trim()).filter(Boolean)
    }
    for (const topic of topics) {
      const key = topic.toLowerCase().trim()
      if (key && !existing.has(key)) {
        freq[key] = (freq[key] ?? 0) + 1
      }
    }
  }

  const suggestions = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([tag, count]) => ({ tag, count }))

  return NextResponse.json({ suggestions })
}
