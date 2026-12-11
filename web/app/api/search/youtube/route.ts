import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export interface SearchResult {
  id: string
  title: string
  description: string
  channelId: string
  channelName: string
  publishedAt: string
  thumbnail: string
  url: string
  score: number
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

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

export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const q = searchParams.get('q')?.trim()
  const order = (searchParams.get('order') || 'relevance') as 'relevance' | 'date' | 'viewCount'
  const publishedAfter = searchParams.get('publishedAfter') || ''
  const interestsParam = searchParams.get('interests') || ''
  const interests = interestsParam ? interestsParam.split('|').filter(Boolean) : []

  if (!q) return NextResponse.json({ error: 'q is required' }, { status: 400 })

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'YOUTUBE_API_KEY not configured' }, { status: 500 })

  const params = new URLSearchParams({
    part: 'snippet',
    q,
    type: 'video',
    maxResults: '20',
    order,
    key: apiKey,
    ...(publishedAfter ? { publishedAfter } : {}),
  })

  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`)
  if (!res.ok) {
    const err = await res.text()
    return NextResponse.json({ error: 'YouTube API error', detail: err }, { status: 502 })
  }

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
    title: decodeEntities(item.snippet.title),
    description: decodeEntities(item.snippet.description),
    channelId: item.snippet.channelId,
    channelName: item.snippet.channelTitle,
    publishedAt: item.snippet.publishedAt,
    thumbnail: item.snippet.thumbnails?.medium?.url || '',
    url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
    score: interests.length > 0 ? preScore(item.snippet.title, item.snippet.description, interests) : -1,
  }))

  // Sort by score desc if interests provided
  if (interests.length > 0) results.sort((a, b) => b.score - a.score)

  return NextResponse.json({ results, total: results.length })
}
