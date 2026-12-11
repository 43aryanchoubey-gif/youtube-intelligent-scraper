'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ExternalLink, Clock, Eye, FileText, CheckCircle, StickyNote, Bookmark, Download, Loader2, Star, Clock3, Users, Flag, MoreHorizontal } from 'lucide-react'
import { formatDuration, formatViews, parseJsonSafe } from '@/lib/utils'
import { ScoreBadge } from './ScoreBadge'
import { LevelBadge } from './LevelBadge'
import type { Video } from '@/lib/db'

export interface Collection {
  id: string
  name: string
  type: string
  team_id?: string | null
}

interface VideoCardProps {
  video: Video
  collections?: Collection[]
  initialInWatchLater?: boolean
  initialInFavourites?: boolean
  initialInTeamWatchLater?: boolean
  initialInTeamImportant?: boolean
  onOpenTranscript?: (video: Video) => void
  onToggleWatched?: (videoId: string, watched: boolean) => void
  onOpenNotes?: (video: Video) => void
  onTranscriptFetched?: (videoId: string) => void
  onWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onFavouritesChange?: (videoId: string, isNowIn: boolean) => void
  onTeamWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onTeamImportantChange?: (videoId: string, isNowIn: boolean) => void
}

export function VideoCard({
  video,
  collections = [],
  initialInWatchLater = false,
  initialInFavourites = false,
  initialInTeamWatchLater = false,
  initialInTeamImportant = false,
  onOpenTranscript,
  onToggleWatched,
  onOpenNotes,
  onTranscriptFetched,
  onWatchLaterChange,
  onFavouritesChange,
  onTeamWatchLaterChange,
  onTeamImportantChange,
}: VideoCardProps) {
  const isWatched = Boolean(video.watched)
  const topics = parseJsonSafe<string[]>(video.key_topics, [])
  const [actionsOpen, setActionsOpen] = useState(false)
  const [fetchingTranscript, setFetchingTranscript] = useState(false)
  const [hasTranscript, setHasTranscript] = useState(false)
  const [transcriptError, setTranscriptError] = useState<string | null>(null)
  const [inWatchLater, setInWatchLater] = useState(initialInWatchLater)
  const [inFavourites, setInFavourites] = useState(initialInFavourites)
  const [inTeamWatchLater, setInTeamWatchLater] = useState(initialInTeamWatchLater)
  const [inTeamImportant, setInTeamImportant] = useState(initialInTeamImportant)
  const [watchLaterLoading, setWatchLaterLoading] = useState(false)
  const [favouritesLoading, setFavouritesLoading] = useState(false)
  const [teamWatchLaterLoading, setTeamWatchLaterLoading] = useState(false)
  const [teamImportantLoading, setTeamImportantLoading] = useState(false)

  const watchLaterCollection = collections.find(c => c.type === 'watch_later')
  const favouritesCollection = collections.find(c => c.type === 'favourites')
  const teamWatchLaterCollection = collections.find(c => c.type === 'team_watch_later')
  const teamImportantCollection = collections.find(c => c.type === 'team_important')
  const customCollections = collections.filter(c => c.type === 'custom')

  const handleToggleWatchLater = async () => {
    if (!watchLaterCollection) return
    setWatchLaterLoading(true)
    try {
      const res = await fetch(`/api/collections/${watchLaterCollection.id}/videos`, {
        method: inWatchLater ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: video.id }),
      })
      if (res.ok) {
        const next = !inWatchLater
        setInWatchLater(next)
        onWatchLaterChange?.(video.id, next)
      }
    } catch {
      // Network error — state unchanged
    } finally {
      setWatchLaterLoading(false)
    }
  }

  const handleToggleFavourites = async () => {
    if (!favouritesCollection) return
    setFavouritesLoading(true)
    try {
      const res = await fetch(`/api/collections/${favouritesCollection.id}/videos`, {
        method: inFavourites ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: video.id }),
      })
      if (res.ok) {
        const next = !inFavourites
        setInFavourites(next)
        onFavouritesChange?.(video.id, next)
      }
    } catch {
      // Network error — state unchanged
    } finally {
      setFavouritesLoading(false)
    }
  }

  const handleToggleTeamWatchLater = async () => {
    if (!teamWatchLaterCollection) return
    setTeamWatchLaterLoading(true)
    try {
      const res = await fetch(`/api/collections/${teamWatchLaterCollection.id}/videos`, {
        method: inTeamWatchLater ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: video.id }),
      })
      if (res.ok) {
        const next = !inTeamWatchLater
        setInTeamWatchLater(next)
        onTeamWatchLaterChange?.(video.id, next)
      }
    } catch {
      // Network error — state unchanged
    } finally {
      setTeamWatchLaterLoading(false)
    }
  }

  const handleToggleTeamImportant = async () => {
    if (!teamImportantCollection) return
    setTeamImportantLoading(true)
    try {
      const res = await fetch(`/api/collections/${teamImportantCollection.id}/videos`, {
        method: inTeamImportant ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: video.id }),
      })
      if (res.ok) {
        const next = !inTeamImportant
        setInTeamImportant(next)
        onTeamImportantChange?.(video.id, next)
      }
    } catch {
      // Network error — state unchanged
    } finally {
      setTeamImportantLoading(false)
    }
  }

  const handleSaveToCollection = async (collectionId: string) => {
    await fetch(`/api/collections/${collectionId}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_id: video.id }),
    })
  }

  const handleFetchTranscript = async () => {
    setFetchingTranscript(true)
    setTranscriptError(null)
    try {
      const res = await fetch(`/api/transcripts/fetch/${video.id}`, { method: 'POST' })
      if (res.ok) {
        setHasTranscript(true)
        onTranscriptFetched?.(video.id)
      } else {
        const data = await res.json()
        setTranscriptError(data.error ?? 'Failed to fetch transcript')
      }
    } catch {
      setTranscriptError('Network error')
    } finally {
      setFetchingTranscript(false)
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden hover:border-primary/40 transition-colors group">
      {/* Thumbnail */}
      <div className="relative aspect-video bg-muted overflow-hidden">
        {video.thumbnail_url ? (
          <Image
            src={video.thumbnail_url}
            alt={video.title}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-12 h-12 bg-border rounded-full flex items-center justify-center">
              <div className="w-0 h-0 border-t-8 border-t-transparent border-b-8 border-b-transparent border-l-14 border-l-muted-foreground ml-1" />
            </div>
          </div>
        )}

        {/* Duration overlay */}
        {video.duration && (
          <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-[10px] px-1.5 py-0.5 rounded font-mono">
            {formatDuration(video.duration)}
          </div>
        )}

        {/* Watched + team badges */}
        <div className="absolute top-1.5 left-1.5 flex gap-1">
          {isWatched && <CheckCircle className="w-5 h-5 text-green-400 drop-shadow" />}
          {inTeamWatchLater && <Users className="w-4 h-4 text-sky-400 drop-shadow" />}
          {inTeamImportant && <Flag className="w-4 h-4 text-orange-400 drop-shadow" />}
        </div>

        {/* Score overlay */}
        <div className="absolute top-1.5 right-1.5">
          <ScoreBadge score={video.score} />
        </div>
      </div>

      {/* Content */}
      <div className="p-3 space-y-2">
        <div>
          <h3 className="text-sm font-medium text-foreground line-clamp-2 leading-snug">{video.title}</h3>
          <p className="text-xs text-muted-foreground mt-1">{video.channel_name}</p>
          {video.description && (
            <p className="text-[11px] text-muted-foreground/70 mt-1 line-clamp-2 leading-snug">{video.description}</p>
          )}
        </div>

        {/* Meta */}
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          {video.views !== null && video.views !== undefined && (
            <span className="flex items-center gap-1">
              <Eye className="w-3 h-3" />
              {formatViews(video.views)}
            </span>
          )}
          {video.duration && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formatDuration(video.duration)}
            </span>
          )}
          {video.upload_date && (
            <span suppressHydrationWarning className="ml-auto">
              {new Date(video.upload_date).toLocaleDateString('en-GB', { year: 'numeric', month: 'short' })}
            </span>
          )}
        </div>

        {/* Topics */}
        {topics.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {topics.slice(0, 3).map((topic) => (
              <span key={topic} className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">
                {topic}
              </span>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-1">
          <LevelBadge level={video.estimated_learning_value} />

          <div className="flex items-center gap-1">
            {/* Watched toggle */}
            {onToggleWatched && (
              <button
                onClick={() => onToggleWatched(video.id, isWatched)}
                className={`p-1.5 rounded transition-colors ${
                  isWatched
                    ? 'text-green-600 hover:text-muted-foreground hover:bg-accent'
                    : 'text-muted-foreground hover:text-green-600 hover:bg-accent'
                }`}
                title={isWatched ? 'Mark as unwatched' : 'Mark as watched'}
              >
                <CheckCircle className="w-3.5 h-3.5" />
              </button>
            )}

            {/* View transcript */}
            {onOpenTranscript && (
              <button
                onClick={() => onOpenTranscript(video)}
                className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                title="View transcript"
              >
                <FileText className="w-3.5 h-3.5" />
              </button>
            )}

            {/* External link */}
            <a
              href={video.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              title="Open on YouTube"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            {/* More actions dropdown */}
            {((!hasTranscript && onTranscriptFetched) || onOpenNotes || watchLaterCollection || favouritesCollection || teamWatchLaterCollection || teamImportantCollection || customCollections.length > 0) && (
              <div className="relative">
                <button
                  onClick={() => setActionsOpen(o => !o)}
                  className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  title="More actions"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
                {actionsOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setActionsOpen(false)} />
                    <div className="absolute bottom-full right-0 mb-1 z-20 bg-card border border-border rounded-lg shadow-lg py-1 min-w-44">
                      {!hasTranscript && onTranscriptFetched && (
                        <button
                          onClick={() => { handleFetchTranscript(); setActionsOpen(false) }}
                          disabled={fetchingTranscript}
                          className={`w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 disabled:opacity-50 hover:bg-accent transition-colors ${transcriptError ? 'text-red-500' : 'text-foreground'}`}
                        >
                          {fetchingTranscript ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                          {transcriptError ? 'Retry transcript' : 'Fetch transcript'}
                        </button>
                      )}
                      {onOpenNotes && (
                        <button
                          onClick={() => { onOpenNotes(video); setActionsOpen(false) }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground flex items-center gap-2 hover:bg-accent transition-colors"
                        >
                          <StickyNote className="w-3 h-3 text-amber-500" />
                          Notes
                        </button>
                      )}
                      {(watchLaterCollection || favouritesCollection || teamWatchLaterCollection || teamImportantCollection || customCollections.length > 0) && (
                        <div className="my-1 border-t border-border" />
                      )}
                      {watchLaterCollection && (
                        <button
                          onClick={() => { handleToggleWatchLater(); setActionsOpen(false) }}
                          disabled={watchLaterLoading}
                          className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 disabled:opacity-50 hover:bg-accent transition-colors text-foreground"
                        >
                          {watchLaterLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Clock3 className={`w-3 h-3 ${inWatchLater ? 'text-blue-500' : ''}`} />}
                          {inWatchLater ? 'Remove from Watch Later' : 'Watch Later'}
                        </button>
                      )}
                      {favouritesCollection && (
                        <button
                          onClick={() => { handleToggleFavourites(); setActionsOpen(false) }}
                          disabled={favouritesLoading}
                          className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 disabled:opacity-50 hover:bg-accent transition-colors text-foreground"
                        >
                          {favouritesLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Star className={`w-3 h-3 ${inFavourites ? 'text-amber-500' : ''}`} />}
                          {inFavourites ? 'Remove from Favourites' : 'Add to Favourites'}
                        </button>
                      )}
                      {teamWatchLaterCollection && (
                        <button
                          onClick={() => { handleToggleTeamWatchLater(); setActionsOpen(false) }}
                          disabled={teamWatchLaterLoading}
                          className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 disabled:opacity-50 hover:bg-accent transition-colors text-foreground"
                        >
                          {teamWatchLaterLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Users className={`w-3 h-3 ${inTeamWatchLater ? 'text-sky-500' : ''}`} />}
                          {inTeamWatchLater ? 'Remove Team Watch Later' : 'Team Watch Later'}
                        </button>
                      )}
                      {teamImportantCollection && (
                        <button
                          onClick={() => { handleToggleTeamImportant(); setActionsOpen(false) }}
                          disabled={teamImportantLoading}
                          className="w-full text-left px-3 py-1.5 text-xs flex items-center gap-2 disabled:opacity-50 hover:bg-accent transition-colors text-foreground"
                        >
                          {teamImportantLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Flag className={`w-3 h-3 ${inTeamImportant ? 'text-orange-500' : ''}`} />}
                          {inTeamImportant ? 'Remove Team Important' : 'Team Important'}
                        </button>
                      )}
                      {customCollections.map(c => (
                        <button
                          key={c.id}
                          onClick={() => { handleSaveToCollection(c.id); setActionsOpen(false) }}
                          className="w-full text-left px-3 py-1.5 text-xs text-foreground flex items-center gap-2 hover:bg-accent transition-colors"
                        >
                          <Bookmark className="w-3 h-3" />
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
