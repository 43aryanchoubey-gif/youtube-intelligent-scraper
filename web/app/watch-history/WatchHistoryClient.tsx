'use client'

import { useState, useCallback } from 'react'
import Image from 'next/image'
import { Clock, ExternalLink, Trash2, Star, StickyNote } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { ScoreBadge } from '@/components/videos/ScoreBadge'
import type { WatchHistoryEntry } from '@/lib/db'

interface WatchHistoryClientProps {
  initialHistory: WatchHistoryEntry[]
}

export function WatchHistoryClient({ initialHistory }: WatchHistoryClientProps) {
  const [history, setHistory] = useState(initialHistory)
  const [editingNotes, setEditingNotes] = useState<string | null>(null)
  const [notesText, setNotesText] = useState('')
  const [mutationError, setMutationError] = useState<string | null>(null)

  const handleUnwatch = useCallback(async (videoId: string) => {
    setMutationError(null)
    const prev = history
    setHistory(h => h.filter(e => e.video_id !== videoId))
    try {
      const res = await fetch(`/api/watch-history/${videoId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`Failed (${res.status})`)
    } catch (e) {
      setHistory(prev)
      setMutationError(e instanceof Error ? e.message : 'Failed to remove')
    }
  }, [history])

  const handleRating = useCallback(async (videoId: string, rating: number) => {
    setMutationError(null)
    const entry = history.find(h => h.video_id === videoId)
    const newRating = entry?.rating === rating ? null : rating
    setHistory(h => h.map(e => e.video_id === videoId ? { ...e, rating: newRating } : e))
    try {
      const res = await fetch(`/api/watch-history/${videoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: newRating, notes: entry?.notes ?? null }),
      })
      if (!res.ok) throw new Error(`Failed (${res.status})`)
    } catch (e) {
      setHistory(h => h.map(en => en.video_id === videoId ? { ...en, rating: entry?.rating ?? null } : en))
      setMutationError(e instanceof Error ? e.message : 'Failed to save rating')
    }
  }, [history])

  const handleSaveNotes = useCallback(async (videoId: string) => {
    setMutationError(null)
    const entry = history.find(h => h.video_id === videoId)
    const savedText = notesText
    setHistory(h => h.map(e => e.video_id === videoId ? { ...e, notes: savedText } : e))
    setEditingNotes(null)
    try {
      const res = await fetch(`/api/watch-history/${videoId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: entry?.rating ?? null, notes: savedText }),
      })
      if (!res.ok) throw new Error(`Failed (${res.status})`)
    } catch (e) {
      setHistory(h => h.map(en => en.video_id === videoId ? { ...en, notes: entry?.notes ?? null } : en))
      setMutationError(e instanceof Error ? e.message : 'Failed to save notes')
    }
  }, [history, notesText])

  if (history.length === 0) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-2">Watch History</h1>
        <div className="text-center py-20">
          <Clock className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">No videos watched yet</h2>
          <p className="text-sm text-muted-foreground">Mark videos as watched from the library or recommendations page</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">Watch History</h1>
        <p className="text-sm text-muted-foreground mt-1">{history.length} video{history.length !== 1 ? 's' : ''} watched</p>
      </div>

      {mutationError && (
        <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded px-3 py-2">{mutationError}</p>
      )}

      <div className="space-y-3">
        {history.map(entry => (
          <Card key={entry.id} className="overflow-hidden">
            <CardContent className="p-4">
              <div className="flex gap-3">
                {entry.thumbnail_url && (
                  <div className="relative w-24 h-16 flex-none rounded overflow-hidden bg-muted">
                    <Image
                      src={entry.thumbnail_url}
                      alt={entry.title || ''}
                      fill
                      className="object-cover"
                      sizes="96px"
                    />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-foreground line-clamp-2">{entry.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{entry.channel_name}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-none">
                      {entry.score !== null && entry.score !== undefined && (
                        <ScoreBadge score={entry.score} />
                      )}
                      <button
                        onClick={() => handleUnwatch(entry.video_id)}
                        className="p-1 rounded text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Rating */}
                  <div className="flex items-center gap-1 mt-2">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button
                        key={star}
                        onClick={() => handleRating(entry.video_id, star)}
                        className={`transition-colors ${(entry.rating || 0) >= star ? 'text-amber-500' : 'text-muted hover:text-amber-500'}`}
                      >
                        <Star className="w-4 h-4 fill-current" />
                      </button>
                    ))}
                    <span suppressHydrationWarning className="text-xs text-muted-foreground ml-2">
                      {new Date(entry.watched_at).toLocaleDateString('en-GB')}
                    </span>
                    <a
                      href={entry.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-auto p-1 text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {/* Notes */}
                  {editingNotes === entry.video_id ? (
                    <div className="mt-2 space-y-1.5">
                      <textarea
                        value={notesText}
                        onChange={e => setNotesText(e.target.value)}
                        className="w-full h-20 text-xs bg-muted border border-border rounded px-2 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring text-foreground"
                        placeholder="Add notes..."
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleSaveNotes(entry.video_id)}
                          className="text-xs text-primary hover:underline"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingNotes(null)}
                          className="text-xs text-muted-foreground hover:text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5">
                      {entry.notes ? (
                        <p
                          className="text-xs text-muted-foreground cursor-pointer hover:text-foreground"
                          onClick={() => { setEditingNotes(entry.video_id); setNotesText(entry.notes || '') }}
                        >
                          {entry.notes}
                        </p>
                      ) : (
                        <button
                          onClick={() => { setEditingNotes(entry.video_id); setNotesText('') }}
                          className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                        >
                          <StickyNote className="w-3 h-3" />
                          Add notes
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
