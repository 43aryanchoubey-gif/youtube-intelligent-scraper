import { NextRequest } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'

function parseDuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (parseInt(m[1] ?? '0') * 3600) + (parseInt(m[2] ?? '0') * 60) + parseInt(m[3] ?? '0')
}

async function ytGet(path: string, apiKey: string) {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${YOUTUBE_API}${path}${sep}key=${apiKey}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as any
    throw new Error(err?.error?.message ?? `YouTube API error ${res.status}`)
  }
  return res.json() as Promise<any>
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorised' }), { status: 401 })

  const body = await req.json() as { channel: string; maxVideos?: number }
  const { channel } = body
  const maxVideos = Math.min(Math.max(1, Number(body.maxVideos ?? 50)), 500)

  if (!channel?.trim()) {
    return new Response(JSON.stringify({ error: 'Channel URL or ID is required' }), { status: 400 })
  }

  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'YOUTUBE_API_KEY not configured' }), { status: 503 })
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch {}
      }

      try {
        send({ type: 'start', message: `Starting scrape: ${channel.trim()}` })

        // ── Resolve channel ID ──
        const channelInput = channel.trim()
        let channelId = channelInput

        // Extract from URL if needed
        const handleMatch = channelInput.match(/youtube\.com\/@([\w-]+)/)
        const channelIdMatch = channelInput.match(/youtube\.com\/channel\/(UC[\w-]{22})/)
        const handle = handleMatch?.[1] ?? (channelInput.startsWith('@') ? channelInput.slice(1) : null)

        send({ type: 'log', message: 'Resolving channel...' })

        let channelData: any = null

        if (channelIdMatch) {
          channelId = channelIdMatch[1]
          const data = await ytGet(`/channels?part=snippet,statistics,contentDetails&id=${channelId}`, apiKey)
          channelData = data.items?.[0]
        } else if (handle) {
          const data = await ytGet(`/channels?part=snippet,statistics,contentDetails&forHandle=${handle}`, apiKey)
          channelData = data.items?.[0]
        } else if (channelInput.startsWith('UC') && channelInput.length === 24) {
          const data = await ytGet(`/channels?part=snippet,statistics,contentDetails&id=${channelInput}`, apiKey)
          channelData = data.items?.[0]
        } else {
          // Try as handle without @
          const data = await ytGet(`/channels?part=snippet,statistics,contentDetails&forHandle=${channelInput}`, apiKey)
          channelData = data.items?.[0]
        }

        if (!channelData) {
          send({ type: 'error', message: `Channel not found: ${channel}` })
          send({ type: 'done', code: 1, success: false })
          controller.close()
          return
        }

        channelId = channelData.id
        const channelName = channelData.snippet.title
        const uploadsPlaylistId = channelData.contentDetails?.relatedPlaylists?.uploads

        send({ type: 'log', message: `Found channel: ${channelName} (${channelId})` })

        // ── Upsert channel ──
        await supabase.from('channels').upsert(
          {
            id: channelId,
            name: channelName,
            url: `https://www.youtube.com/channel/${channelId}`,
            thumbnail_url: channelData.snippet.thumbnails?.high?.url ?? channelData.snippet.thumbnails?.default?.url ?? '',
            subscriber_count: parseInt(channelData.statistics?.subscriberCount ?? '0'),
            video_count: parseInt(channelData.statistics?.videoCount ?? '0'),
          },
          { onConflict: 'id' },
        )

        if (!uploadsPlaylistId) {
          send({ type: 'error', message: 'Could not find uploads playlist' })
          send({ type: 'done', code: 1, success: false })
          controller.close()
          return
        }

        // ── Fetch video IDs ──
        send({ type: 'log', message: `Fetching video list (max ${maxVideos})...` })

        const videoIds: string[] = []
        let pageToken = ''
        while (videoIds.length < maxVideos) {
          const page = pageToken ? `&pageToken=${pageToken}` : ''
          const data = await ytGet(
            `/playlistItems?part=contentDetails&playlistId=${uploadsPlaylistId}&maxResults=50${page}`,
            apiKey,
          )
          for (const item of data.items ?? []) {
            videoIds.push(item.contentDetails.videoId)
            if (videoIds.length >= maxVideos) break
          }
          pageToken = data.nextPageToken ?? ''
          if (!pageToken) break
        }

        send({ type: 'log', message: `Found ${videoIds.length} videos` })

        // ── Find new videos ──
        const { data: existing } = await supabase.from('videos').select('id').eq('channel_id', channelId)
        const existingIds = new Set((existing ?? []).map((v: any) => v.id))
        const newIds = videoIds.filter(id => !existingIds.has(id))

        send({ type: 'log', message: `${newIds.length} new videos to process` })

        if (newIds.length === 0) {
          await supabase.from('channels').update({ last_scraped: new Date().toISOString() }).eq('id', channelId)
          send({ type: 'done', code: 0, success: true, newVideos: 0 })
          controller.close()
          return
        }

        // ── Fetch video details in batches of 50 ──
        let savedCount = 0
        for (let i = 0; i < newIds.length; i += 50) {
          const batch = newIds.slice(i, i + 50)
          const data = await ytGet(
            `/videos?part=snippet,contentDetails,statistics&id=${batch.join(',')}`,
            apiKey,
          )

          for (const v of data.items ?? []) {
            await supabase.from('videos').upsert(
              {
                id: v.id,
                channel_id: channelId,
                title: v.snippet.title,
                description: v.snippet.description?.slice(0, 2000) ?? '',
                duration: parseDuration(v.contentDetails.duration),
                views: parseInt(v.statistics.viewCount ?? '0'),
                likes: parseInt(v.statistics.likeCount ?? '0'),
                upload_date: v.snippet.publishedAt,
                thumbnail_url: v.snippet.thumbnails?.high?.url ?? v.snippet.thumbnails?.default?.url ?? '',
                url: `https://www.youtube.com/watch?v=${v.id}`,
                language: v.snippet.defaultLanguage ?? v.snippet.defaultAudioLanguage ?? 'en',
              },
              { onConflict: 'id' },
            )
            savedCount++
          }

          send({ type: 'log', message: `Saved ${Math.min(i + 50, newIds.length)}/${newIds.length} videos` })
        }

        // Update last_scraped
        await supabase.from('channels').update({ last_scraped: new Date().toISOString() }).eq('id', channelId)

        send({ type: 'log', message: `✓ Scraped ${savedCount} new videos — triggering analysis...` })
        send({ type: 'done', code: 0, success: true, newVideos: savedCount })

        // ── Trigger background analysis (fire-and-forget) ──
        const deployUrl = process.env.URL ?? process.env.DEPLOY_URL
        if (deployUrl && savedCount > 0) {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (process.env.CRON_SECRET) headers['x-cron-secret'] = process.env.CRON_SECRET
          fetch(`${deployUrl}/.netlify/functions/pipeline-run-background`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ triggered_by: 'scrape', channel_id: channelId }),
          }).catch(() => {})
        }

        controller.close()
      } catch (err: any) {
        send({ type: 'error', message: err.message ?? 'Unknown error' })
        send({ type: 'done', code: 1, success: false })
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
