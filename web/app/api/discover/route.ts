import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

const YT_SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search'
const YT_VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos'

interface YouTubeSearchItem {
  id: { videoId: string }
  snippet: {
    title: string
    channelTitle: string
    description: string
    publishedAt: string
    thumbnails: { medium?: { url: string }; high?: { url: string } }
  }
}

interface YouTubeVideoDetails {
  id: string
  statistics: { viewCount: string }
  contentDetails: { duration: string }
}

function parseDuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (parseInt(m[1] || '0') * 3600) + (parseInt(m[2] || '0') * 60) + parseInt(m[3] || '0')
}

/**
 * GET /api/discover?q=optional+search&sort=relevance|date|viewCount
 *
 * Searches YouTube for videos matching user interests/goals, then filters out
 * videos already in our library. Returns fresh discovery results.
 */
export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) return NextResponse.json({ error: 'YouTube API key not configured' }, { status: 500 })

  const { searchParams } = req.nextUrl
  const customQuery = searchParams.get('q') || ''
  const sort = searchParams.get('sort') || 'relevance'
  const maxResults = Math.min(parseInt(searchParams.get('limit') || '24'), 50)

  // Build search query from user interests/goals or custom query
  let query = customQuery
  if (!query) {
    // Read user interests and goals to build an automatic query
    const [interestsRow, refinementRow] = await Promise.all([
      supabase.from('user_settings').select('value').eq('user_id', user.id).eq('key', 'interests').single(),
      supabase.from('user_settings').select('value').eq('user_id', user.id).eq('key', 'refinement').single(),
    ])

    const interests: string[] = interestsRow.data?.value ? JSON.parse(interestsRow.data.value) : []
    const refinement = refinementRow.data?.value ? JSON.parse(refinementRow.data.value) : null
    const goals: string[] = refinement?.goals || []

    // Combine interests + goals into search terms
    const terms = [...goals.slice(0, 2), ...interests.slice(0, 3)]
    query = terms.length > 0 ? terms.join(' ') : 'Claude Code AI development'
  }

  try {
    // Step 1: Search YouTube
    const searchUrl = new URL(YT_SEARCH_URL)
    searchUrl.searchParams.set('part', 'snippet')
    searchUrl.searchParams.set('q', query)
    searchUrl.searchParams.set('type', 'video')
    searchUrl.searchParams.set('order', sort)
    searchUrl.searchParams.set('maxResults', String(maxResults))
    searchUrl.searchParams.set('relevanceLanguage', 'en')
    searchUrl.searchParams.set('key', apiKey)

    const searchRes = await fetch(searchUrl.toString())
    if (!searchRes.ok) {
      const err = await searchRes.json()
      return NextResponse.json({ error: err.error?.message || 'YouTube search failed' }, { status: searchRes.status })
    }

    const searchData = await searchRes.json()
    const items: YouTubeSearchItem[] = searchData.items || []
    const videoIds = items.map(i => i.id.videoId)

    if (videoIds.length === 0) {
      return NextResponse.json({ videos: [], query })
    }

    // Step 2: Get video details (views, duration)
    const detailsUrl = new URL(YT_VIDEOS_URL)
    detailsUrl.searchParams.set('part', 'statistics,contentDetails')
    detailsUrl.searchParams.set('id', videoIds.join(','))
    detailsUrl.searchParams.set('key', apiKey)

    const detailsRes = await fetch(detailsUrl.toString())
    const detailsData = detailsRes.ok ? await detailsRes.json() : { items: [] }
    const detailsMap = new Map<string, YouTubeVideoDetails>(
      (detailsData.items || []).map((d: YouTubeVideoDetails) => [d.id, d])
    )

    // Step 3: Check which videos are already in our library
    const { data: existingVideos } = await supabase
      .from('videos')
      .select('id')
      .in('id', videoIds)

    const existingIds = new Set((existingVideos || []).map(v => v.id))

    // Step 4: Build response
    const videos = items.map(item => {
      const details = detailsMap.get(item.id.videoId)
      const views = details ? parseInt(details.statistics.viewCount) : null
      const duration = details ? parseDuration(details.contentDetails.duration) : null

      return {
        id: item.id.videoId,
        title: item.snippet.title,
        channel_name: item.snippet.channelTitle,
        description: item.snippet.description,
        upload_date: item.snippet.publishedAt,
        thumbnail_url: item.snippet.thumbnails?.high?.url || item.snippet.thumbnails?.medium?.url || null,
        url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
        views,
        duration,
        in_library: existingIds.has(item.id.videoId),
      }
    })

    return NextResponse.json({ videos, query })
  } catch (error) {
    console.error('[/api/discover] Error:', error)
    return NextResponse.json({ error: 'Failed to search YouTube' }, { status: 500 })
  }
}
