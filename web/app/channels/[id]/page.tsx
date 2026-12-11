import { redirect, notFound } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { getChannelById, getVideosByChannel } from '@/lib/db'
import Image from 'next/image'
import { Tv2, Users, Video } from 'lucide-react'
import { formatSubscribers } from '@/lib/utils'
import { VideoLibraryClient } from '@/app/videos/VideoLibraryClient'

export const dynamic = 'force-dynamic'

export default async function ChannelDetailPage({ params }: { params: { id: string } }) {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let channel: Awaited<ReturnType<typeof getChannelById>>
  let videos: Awaited<ReturnType<typeof getVideosByChannel>> = []

  try {
    ;[channel, videos] = await Promise.all([
      getChannelById(params.id),
      getVideosByChannel(params.id),
    ])
  } catch (err) {
    console.error('[/channels/[id]] Failed to load:', err)
    notFound()
  }

  if (!channel) notFound()

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      {/* Channel header */}
      <div className="flex items-center gap-4">
        {channel.thumbnail_url ? (
          <Image
            src={channel.thumbnail_url}
            alt={channel.name}
            width={64}
            height={64}
            className="rounded-full"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <Tv2 className="w-7 h-7 text-muted-foreground" />
          </div>
        )}
        <div>
          <h1 className="text-2xl font-bold">{channel.name}</h1>
          <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
            {channel.subscriber_count && (
              <span className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {formatSubscribers(channel.subscriber_count)} subscribers
              </span>
            )}
            <span className="flex items-center gap-1">
              <Video className="w-4 h-4" />
              {videos.length} videos scraped
            </span>
          </div>
        </div>
      </div>

      {/* Videos */}
      <VideoLibraryClient initialVideos={videos} initialTotal={videos.length} hideFilters initialChannelId={params.id} />
    </div>
  )
}
