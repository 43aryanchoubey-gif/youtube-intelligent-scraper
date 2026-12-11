import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getVideos, getAllChannels } from '@/lib/db'
import { VideoLibraryClient } from './VideoLibraryClient'

export const dynamic = 'force-dynamic'

export default async function VideosPage({ searchParams }: { searchParams: { has_transcript?: string } }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  const hasTranscript = searchParams.has_transcript === 'true'

  let videos: Awaited<ReturnType<typeof getVideos>>['videos'] = []
  let total = 0
  let channels: Awaited<ReturnType<typeof getAllChannels>> = []

  try {
    const [videosResult, channelsResult] = await Promise.all([
      getVideos({ limit: 50, sort: 'date', has_transcript: hasTranscript || undefined, user_id: user.id }),
      getAllChannels(),
    ])
    videos = videosResult.videos
    total = videosResult.total
    channels = channelsResult
  } catch (err) {
    console.error('[/videos] Failed to load:', err)
    // Render with empty state rather than crashing the page
  }

  return (
    <VideoLibraryClient
      initialVideos={videos}
      initialTotal={total}
      channels={channels}
      initialHasTranscript={hasTranscript || undefined}
    />
  )
}
