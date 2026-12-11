import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getInterests } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'
import type { SearchResult } from '../youtube/route'

export const dynamic = 'force-dynamic'
// Max runtime 60s — scraping multiple interest queries
export const maxDuration = 60

const STALE_HOURS = 4

function preScore(title: string, description: string, interests: string[]): number {
  const text = (title + ' ' + description).toLowerCase()
  let totalScore = 0
  for (const interest of interests) {
    const keywords = interest.toLowerCase().split(/\s+/).filter(k => k.length > 3)
    if (keywords.length === 0) continue
    const matches = keywords.filter(k => text.includes(k)).length
    totalScore += (matches / keywords.length) * 100
  }
  return Math.min(100, Math.round(totalScore / interests.length))
}

export async function POST() {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'YOUTUBE_API_KEY not configured' }, { status: 500 })

  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const interests = await getInterests(user.id)

  // Use top 5 interest tags as search queries
  const queries = interests.slice(0, 5).map(i => i.split(' ').slice(0, 4).join(' '))

  const allResults: SearchResult[] = []
  const seen = new Set<string>()

  for (const q of queries) {
    // Check cache staleness
    const { data: cached } = await supabase
      .from('search_cache')
      .select('fetched_at')
      .eq('query', q)
      .order('fetched_at', { ascending: false })
      .limit(1)
      .single()

    if (cached?.fetched_at) {
      const ageHours = (Date.now() - new Date(cached.fetched_at).getTime()) / 3_600_000
      if (ageHours < STALE_HOURS) continue // still fresh
    }

    const params = new URLSearchParams({
      part: 'snippet',
      q,
      type: 'video',
      maxResults: '10',
      order: 'relevance',
      key: apiKey,
    })

    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`)
    if (!res.ok) continue

    const data = await res.json() as {
      items: {
        id: { videoId: string }
        snippet: {
          title: string
          description: string
          channelId: string
          channelTitle: string
          publishedAt: string
          thumbnails: { medium?: { url: string } }
        }
      }[]
    }

    const results: SearchResult[] = (data.items || []).map(item => ({
      id: item.id.videoId,
      title: item.snippet.title,
      description: item.snippet.description,
      channelId: item.snippet.channelId,
      channelName: item.snippet.channelTitle,
      publishedAt: item.snippet.publishedAt,
      thumbnail: item.snippet.thumbnails?.medium?.url || '',
      url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
      score: preScore(item.snippet.title, item.snippet.description, interests),
    }))

    // Store in cache
    await supabase.from('search_cache').upsert(
      { query: q, results, fetched_at: new Date().toISOString() },
      { onConflict: 'query' }
    )

    results.forEach(r => {
      if (!seen.has(r.id)) { seen.add(r.id); allResults.push(r) }
    })
  }

  allResults.sort((a, b) => b.score - a.score)

  return NextResponse.json({ refreshed: queries.length, results: allResults.length })
}

export async function GET() {
  // Return cached results for the home feed
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const interests = await getInterests(user.id)
  const queries = interests.slice(0, 5).map(i => i.split(' ').slice(0, 4).join(' '))

  const allResults: SearchResult[] = []
  const seen = new Set<string>()

  for (const q of queries) {
    const { data } = await supabase
      .from('search_cache')
      .select('results, fetched_at')
      .eq('query', q)
      .order('fetched_at', { ascending: false })
      .limit(1)
      .single()

    if (data?.results) {
      const results = data.results as SearchResult[]
      results.forEach(r => {
        if (!seen.has(r.id)) { seen.add(r.id); allResults.push(r) }
      })
    }
  }

  allResults.sort((a, b) => b.score - a.score)
  return NextResponse.json({ results: allResults })
}
