import { redirect } from 'next/navigation'
import { getInterests } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'
import { SearchClient } from './SearchClient'
import type { SearchResult } from './api/search/youtube/route'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

export default async function SearchPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  let interests: string[] = []
  const initialResults: SearchResult[] = []

  try {
    interests = await getInterests(user.id)

    // Load cached results for initial feed (no YouTube API call on page load)
    const queries = interests.slice(0, 5).map(i => i.split(' ').slice(0, 4).join(' '))
    const seen = new Set<string>()

    for (const q of queries) {
      const { data } = await supabase
        .from('search_cache')
        .select('results')
        .eq('query', q)
        .order('fetched_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (data?.results) {
        const results = data.results as SearchResult[]
        results.forEach(r => {
          if (!seen.has(r.id)) { seen.add(r.id); initialResults.push(r) }
        })
      }
    }

    initialResults.sort((a, b) => b.score - a.score)
  } catch (err) {
    console.error('[/] Failed to load:', err)
  }

  return <SearchClient interests={interests} initialResults={initialResults} />
}
