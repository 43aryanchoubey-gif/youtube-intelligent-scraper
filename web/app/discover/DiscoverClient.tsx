'use client'

import { useState, useEffect, useCallback } from 'react'
import Image from 'next/image'
import { Search, RefreshCw, ExternalLink, Plus, Check, Loader2, Sparkles } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDuration, formatViews } from '@/lib/utils'

interface DiscoverVideo {
  id: string
  title: string
  channel_name: string
  description: string
  upload_date: string
  thumbnail_url: string | null
  url: string
  views: number | null
  duration: number | null
  in_library: boolean
}

function getRelativeTime(dateStr: string): string {
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24))
  if (days === 0) return 'Today'
  if (days === 1) return '1 day ago'
  if (days < 7) return `${days} days ago`
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`
  if (days < 365) return `${Math.floor(days / 30)} months ago`
  return `${Math.floor(days / 365)} years ago`
}

export function DiscoverClient() {
  const [videos, setVideos] = useState<DiscoverVideo[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [sort, setSort] = useState('relevance')
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [addingId, setAddingId] = useState<string | null>(null)
  const [lastFetched, setLastFetched] = useState<string>('')

  const fetchVideos = useCallback(async (q: string = '', s: string = 'relevance') => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      params.set('sort', s)
      params.set('limit', '24')

      const res = await fetch(`/api/discover?${params}`)
      if (!res.ok) throw new Error('Failed to fetch')
      const data = await res.json()
      setVideos(data.videos || [])
      setActiveQuery(data.query || q)
      setLastFetched('just now')
    } catch {
      setVideos([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchVideos()
  }, [fetchVideos])

  const handleSearch = () => {
    fetchVideos(searchQuery, sort)
  }

  const handleRefresh = () => {
    fetchVideos(searchQuery || '', sort)
  }

  const handleSortChange = (newSort: string) => {
    setSort(newSort)
    fetchVideos(searchQuery || '', newSort)
  }

  const handleAddToLibrary = async (video: DiscoverVideo) => {
    setAddingId(video.id)
    try {
      const res = await fetch('/api/videos/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: video.id,
          title: video.title,
          channel_name: video.channel_name,
          description: video.description,
          upload_date: video.upload_date,
          thumbnail_url: video.thumbnail_url,
          url: video.url,
          views: video.views,
          duration: video.duration,
        }),
      })
      if (res.ok) {
        setAddedIds(prev => new Set([...prev, video.id]))
      }
    } catch {
      // silent
    } finally {
      setAddingId(null)
    }
  }

  return (
    <div className="p-6 space-y-5 max-w-7xl">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="w-4 h-4 text-primary" />
          <h1 className="text-xl font-bold">Find Videos</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Click any video to add it to your library for AI analysis.
        </p>
      </div>

      {/* Search bar */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
            placeholder="Search for a specific topic..."
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>
      </div>

      {/* Controls bar */}
      <div className="flex items-center gap-3">
        {activeQuery && (
          <p className="text-xs text-muted-foreground">
            Searching: <span className="text-foreground font-medium">&quot;{activeQuery}&quot;</span>
          </p>
        )}

        <div className="ml-auto flex items-center gap-2">
          {lastFetched && (
            <span className="text-xs text-muted-foreground">{lastFetched}</span>
          )}

          <button
            onClick={handleRefresh}
            disabled={loading}
            className="h-8 w-8 rounded-md border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors disabled:opacity-50"
            title="Refresh results"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <Select value={sort} onValueChange={handleSortChange}>
            <SelectTrigger className="w-28 h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="relevance">Default</SelectItem>
              <SelectItem value="date">Recent</SelectItem>
              <SelectItem value="viewCount">Views</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Video grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : videos.length === 0 ? (
        <div className="text-center py-20">
          <Search className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-sm font-medium text-foreground mb-1">No videos found</p>
          <p className="text-sm text-muted-foreground">Try a different search query or check your interests in Settings</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {videos.map(video => {
            const isAdded = video.in_library || addedIds.has(video.id)
            const isAdding = addingId === video.id

            return (
              <div key={video.id} className="group rounded-lg overflow-hidden border border-border hover:border-primary/40 transition-colors">
                {/* Thumbnail */}
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block relative aspect-video bg-muted overflow-hidden"
                >
                  {video.thumbnail_url ? (
                    <Image
                      src={video.thumbnail_url}
                      alt={video.title}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-300"
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                      <ExternalLink className="w-8 h-8" />
                    </div>
                  )}
                  {video.duration != null && video.duration > 0 && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[11px] font-medium bg-black/80 text-white rounded">
                      {formatDuration(video.duration)}
                    </span>
                  )}
                </a>

                {/* Info */}
                <div className="p-3 space-y-2">
                  <h3 className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                    {video.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{video.channel_name}</span>
                    {video.views != null && <><span>·</span><span>{formatViews(video.views)} views</span></>}
                  </div>
                  {video.upload_date && (
                    <p className="text-[11px] text-muted-foreground">{getRelativeTime(video.upload_date)}</p>
                  )}

                  {/* Add button */}
                  <button
                    onClick={() => !isAdded && handleAddToLibrary(video)}
                    disabled={isAdded || isAdding}
                    className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      isAdded
                        ? 'bg-primary/10 text-primary border border-primary/20'
                        : 'border border-border text-muted-foreground hover:text-foreground hover:bg-accent'
                    }`}
                  >
                    {isAdding ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : isAdded ? (
                      <><Check className="w-3 h-3" /> In library</>
                    ) : (
                      <><Plus className="w-3 h-3" /> Add</>
                    )}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
