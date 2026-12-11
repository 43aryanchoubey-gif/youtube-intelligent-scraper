export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

interface YouTubeChannelItem {
  id: { channelId: string }
  snippet: {
    channelId: string
    title: string
    description: string
    thumbnails: { medium?: { url: string }; default?: { url: string } }
    publishedAt: string
  }
}

export interface DiscoveredChannel {
  id: string
  name: string
  description: string
  thumbnail: string
  url: string
  alreadyTracked: boolean
}

export async function GET(req: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const query = searchParams.get('q')?.trim()

  if (!query) return NextResponse.json({ error: 'Query required' }, { status: 400 })

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'YouTube API key not configured' }, { status: 500 })

  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'channel')
  url.searchParams.set('q', query)
  url.searchParams.set('maxResults', '12')
  url.searchParams.set('key', apiKey)

  const res = await fetch(url.toString())
  if (!res.ok) {
    return NextResponse.json({ error: 'YouTube API error' }, { status: 502 })
  }

  const data = await res.json() as { items?: YouTubeChannelItem[] }
  const items = data.items ?? []

  const channelIds = items.map(i => i.id.channelId ?? i.snippet.channelId)

  const { data: tracked } = await supabase
    .from('channels')
    .select('id')
    .in('id', channelIds)

  const trackedSet = new Set((tracked ?? []).map(c => c.id))

  const channels: DiscoveredChannel[] = items.map(item => {
    const id = item.id.channelId ?? item.snippet.channelId
    return {
      id,
      name: item.snippet.title,
      description: item.snippet.description,
      thumbnail: item.snippet.thumbnails.medium?.url ?? item.snippet.thumbnails.default?.url ?? '',
      url: `https://www.youtube.com/channel/${id}`,
      alreadyTracked: trackedSet.has(id),
    }
  })

  return NextResponse.json({ channels })
}
