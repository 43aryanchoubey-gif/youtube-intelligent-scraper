'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { Grid2X2, List, Video as VideoIcon, Loader2, Search } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { VideoCard, type Collection } from '@/components/videos/VideoCard'
import { ScoreBadge } from '@/components/videos/ScoreBadge'
import { LevelBadge } from '@/components/videos/LevelBadge'
import { TranscriptViewer } from '@/components/transcripts/TranscriptViewer'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { formatDuration, formatViews, parseJsonSafe } from '@/lib/utils'
import type { Video, Channel } from '@/lib/db'

interface VideoLibraryClientProps {
  initialVideos: Video[]
  initialTotal: number
  channels?: Channel[]
  hideFilters?: boolean
  initialChannelId?: string
  initialHasTranscript?: boolean
}

export function VideoLibraryClient({ initialVideos, initialTotal, channels = [], hideFilters = false, initialChannelId, initialHasTranscript }: VideoLibraryClientProps) {
  const [videos, setVideos] = useState(initialVideos)
  const [total, setTotal] = useState(initialTotal)
  const [loading, setLoading] = useState(false)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [transcriptVideo, setTranscriptVideo] = useState<Video | null>(null)
  const [notesVideo, setNotesVideo] = useState<Video | null>(null)
  const [collections, setCollections] = useState<Collection[]>([])
  const [watchLaterIds, setWatchLaterIds] = useState<Set<string>>(new Set())
  const [favouritesIds, setFavouritesIds] = useState<Set<string>>(new Set())
  const [teamWatchLaterIds, setTeamWatchLaterIds] = useState<Set<string>>(new Set())
  const [teamImportantIds, setTeamImportantIds] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)

  useEffect(() => {
    fetch('/api/collections')
      .then(r => r.json())
      .then(async (d: { collections: Collection[] }) => {
        const cols = d.collections || []
        setCollections(cols)
        const wl = cols.find(c => c.type === 'watch_later')
        const fav = cols.find(c => c.type === 'favourites')
        const twl = cols.find(c => c.type === 'team_watch_later')
        const ti = cols.find(c => c.type === 'team_important')
        const fetchIds = (col: Collection | undefined) =>
          col
            ? fetch(`/api/collections/${col.id}/videos`).then(r => r.json()).catch(() => ({ video_ids: [] }))
            : Promise.resolve({ video_ids: [] })
        const [wlRes, favRes, twlRes, tiRes] = await Promise.all([
          fetchIds(wl), fetchIds(fav), fetchIds(twl), fetchIds(ti),
        ])
        setWatchLaterIds(new Set(wlRes.video_ids || []))
        setFavouritesIds(new Set(favRes.video_ids || []))
        setTeamWatchLaterIds(new Set(twlRes.video_ids || []))
        setTeamImportantIds(new Set(tiRes.video_ids || []))
      })
      .catch(() => {})
  }, [])

  const [filters, setFilters] = useState({
    channel_id: initialChannelId || '',
    sort: 'date',
    min_score: '',
    level: '',
    has_transcript: initialHasTranscript || false,
    search: '',
  })

  const applyFilters = useCallback(async (newFilters: typeof filters, newPage = 1) => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (newFilters.channel_id) params.set('channel_id', newFilters.channel_id)
      if (newFilters.sort) params.set('sort', newFilters.sort)
      if (newFilters.min_score) params.set('min_score', newFilters.min_score)
      if (newFilters.level) params.set('level', newFilters.level)
      if (newFilters.has_transcript) params.set('has_transcript', 'true')
      if (newFilters.search) params.set('search', newFilters.search)
      params.set('page', String(newPage))
      params.set('limit', '50')

      const res = await fetch(`/api/videos?${params}`)
      const data = await res.json() as { videos: Video[]; total: number }
      setVideos(data.videos)
      setTotal(data.total)
      setPage(newPage)
    } finally {
      setLoading(false)
    }
  }, [])

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleFilterChange = (key: keyof typeof filters, value: string | boolean) => {
    const newFilters = { ...filters, [key]: value }
    setFilters(newFilters)
    if (key === 'search') {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
      searchDebounceRef.current = setTimeout(() => applyFilters(newFilters, 1), 300)
    } else {
      applyFilters(newFilters, 1)
    }
  }

  useEffect(() => () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
  }, [])

  const handleWatchLaterChange = (videoId: string, isNowIn: boolean) => {
    setWatchLaterIds(prev => {
      const next = new Set(prev)
      isNowIn ? next.add(videoId) : next.delete(videoId)
      return next
    })
  }

  const handleFavouritesChange = (videoId: string, isNowIn: boolean) => {
    setFavouritesIds(prev => {
      const next = new Set(prev)
      isNowIn ? next.add(videoId) : next.delete(videoId)
      return next
    })
  }

  const handleTeamWatchLaterChange = (videoId: string, isNowIn: boolean) => {
    setTeamWatchLaterIds(prev => {
      const next = new Set(prev)
      isNowIn ? next.add(videoId) : next.delete(videoId)
      return next
    })
  }

  const handleTeamImportantChange = (videoId: string, isNowIn: boolean) => {
    setTeamImportantIds(prev => {
      const next = new Set(prev)
      isNowIn ? next.add(videoId) : next.delete(videoId)
      return next
    })
  }

  const handleToggleWatched = async (videoId: string, currentlyWatched: boolean) => {
    try {
      const res = await fetch(`/api/watch-history/${videoId}`, {
        method: currentlyWatched ? 'DELETE' : 'POST',
      })
      if (!res.ok) return
      setVideos(prev => prev.map(v =>
        v.id === videoId ? { ...v, watched: currentlyWatched ? 0 : 1 } : v
      ))
    } catch {
      // Network error — don't update UI state
    }
  }

  const totalPages = Math.ceil(total / 50)

  return (
    <div className="p-4 lg:p-6 space-y-5 w-full max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Video Library</h1>
          <p suppressHydrationWarning className="text-sm text-muted-foreground mt-1">
            {loading ? 'Loading...' : `${total.toLocaleString()} video${total !== 1 ? 's' : ''}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode('grid')}
            className={`p-2 rounded ${viewMode === 'grid' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}
          >
            <Grid2X2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewMode('list')}
            className={`p-2 rounded ${viewMode === 'list' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent'}`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filters */}
      {!hideFilters && (
        <div className="flex flex-wrap gap-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={e => handleFilterChange('search', e.target.value)}
              placeholder="Search titles..."
              className="h-8 pl-8 pr-3 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring w-48"
            />
          </div>
          {channels.length > 0 && (
            <Select value={filters.channel_id || 'all'} onValueChange={v => handleFilterChange('channel_id', v === 'all' ? '' : v)}>
              <SelectTrigger className="w-44 h-8 text-xs">
                <SelectValue placeholder="All channels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All channels</SelectItem>
                {channels.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Select value={filters.sort} onValueChange={v => handleFilterChange('sort', v)}>
            <SelectTrigger className="w-36 h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date">Latest first</SelectItem>
              <SelectItem value="score">Highest score</SelectItem>
              <SelectItem value="views">Most viewed</SelectItem>
              <SelectItem value="duration">Longest first</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filters.min_score || 'any'} onValueChange={v => handleFilterChange('min_score', v === 'any' ? '' : v)}>
            <SelectTrigger className="w-32 h-8 text-xs">
              <SelectValue placeholder="Any score" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any score</SelectItem>
              <SelectItem value="70">Score 70+</SelectItem>
              <SelectItem value="50">Score 50+</SelectItem>
              <SelectItem value="30">Score 30+</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filters.level || 'all'} onValueChange={v => handleFilterChange('level', v === 'all' ? '' : v)}>
            <SelectTrigger className="w-36 h-8 text-xs">
              <SelectValue placeholder="All levels" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              <SelectItem value="beginner">Beginner</SelectItem>
              <SelectItem value="intermediate">Intermediate</SelectItem>
              <SelectItem value="advanced">Advanced</SelectItem>
            </SelectContent>
          </Select>

          <button
            onClick={() => handleFilterChange('has_transcript', !filters.has_transcript)}
            className={`h-8 px-3 rounded-md border text-xs transition-colors ${
              filters.has_transcript
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-accent'
            }`}
          >
            Has transcript
          </button>
        </div>
      )}

      {/* Grid / List */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : videos.length === 0 ? (
        <div className="text-center py-20">
          <VideoIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">No videos found</h2>
          <p className="text-sm text-muted-foreground">Try adjusting your filters or scrape a channel first</p>
        </div>
      ) : (
        <>
          <div className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4'
              : 'space-y-3'
          }>
            {viewMode === 'grid' ? (
              videos.map(video => (
                <VideoCard
                  key={video.id}
                  video={video}
                  collections={collections}
                  initialInWatchLater={watchLaterIds.has(video.id)}
                  initialInFavourites={favouritesIds.has(video.id)}
                  initialInTeamWatchLater={teamWatchLaterIds.has(video.id)}
                  initialInTeamImportant={teamImportantIds.has(video.id)}
                  onOpenTranscript={setTranscriptVideo}
                  onToggleWatched={handleToggleWatched}
                  onOpenNotes={setNotesVideo}
                  onTranscriptFetched={() => {}}
                  onWatchLaterChange={handleWatchLaterChange}
                  onFavouritesChange={handleFavouritesChange}
                  onTeamWatchLaterChange={handleTeamWatchLaterChange}
                  onTeamImportantChange={handleTeamImportantChange}
                />
              ))
            ) : (
              videos.map(video => (
                <VideoListRow
                  key={video.id}
                  video={video}
                  onOpenTranscript={() => setTranscriptVideo(video)}
                  onToggleWatched={handleToggleWatched}
                />
              ))
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                onClick={() => applyFilters(filters, page - 1)}
                disabled={page === 1}
                className="px-3 py-1.5 rounded border border-border text-sm disabled:opacity-40 hover:bg-accent transition-colors"
              >
                Previous
              </button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => applyFilters(filters, page + 1)}
                disabled={page === totalPages}
                className="px-3 py-1.5 rounded border border-border text-sm disabled:opacity-40 hover:bg-accent transition-colors"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {/* Transcript Viewer */}
      {transcriptVideo && (
        <TranscriptViewer
          video={transcriptVideo}
          onClose={() => setTranscriptVideo(null)}
        />
      )}

      {/* Notes Panel */}
      {notesVideo && (
        <NotesPanel
          videoId={notesVideo.id}
          videoTitle={notesVideo.title}
          onClose={() => setNotesVideo(null)}
        />
      )}
    </div>
  )
}

function VideoListRow({
  video,
  onOpenTranscript,
  onToggleWatched,
}: {
  video: Video
  onOpenTranscript: () => void
  onToggleWatched: (id: string, watched: boolean) => void
}) {
  const topics = parseJsonSafe<string[]>(video.key_topics, [])
  const isWatched = Boolean(video.watched)

  return (
    <div className="flex gap-3 p-3 rounded-lg border border-border bg-card hover:border-primary/40 transition-colors">
      {video.thumbnail_url && (
        <div className="relative w-32 h-20 flex-none rounded overflow-hidden bg-muted">
          <img
            src={video.thumbnail_url}
            alt={video.title}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium text-foreground line-clamp-2">{video.title}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">{video.channel_name}</p>
          </div>
          <ScoreBadge score={video.score} className="flex-none" />
        </div>
        <div className="flex items-center gap-3 mt-2">
          <LevelBadge level={video.estimated_learning_value} />
          {topics.slice(0, 2).map((t: string) => (
            <span key={t} className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{t}</span>
          ))}
        </div>
        <div className="flex items-center gap-3 mt-2">
          <span className="text-xs text-muted-foreground">{formatDuration(video.duration)}</span>
          <span className="text-xs text-muted-foreground">{formatViews(video.views)} views</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={onOpenTranscript}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent text-xs"
            >
              Transcript
            </button>
            <button
              onClick={() => onToggleWatched(video.id, isWatched)}
              className={`p-1 rounded text-xs ${isWatched ? 'text-green-600' : 'text-muted-foreground hover:text-green-600'} hover:bg-accent`}
            >
              {isWatched ? 'Watched' : 'Mark watched'}
            </button>
            <a
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent text-xs"
            >
              Open
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
