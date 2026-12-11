'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Bookmark, Star, Clock, Plus, Trash2, ExternalLink, ArrowLeft, Loader2, FolderOpen, Users, Flag } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Collection {
  id: string
  name: string
  type: string
  team_id?: string | null
  team_name?: string | null
  created_at: string
  video_count: number
}

interface CollectionVideo {
  id: string
  title: string
  url: string
  thumbnail_url: string | null
  channel_name: string
  added_at: string
}

interface Props {
  initialCollections: Collection[]
}

function collectionIcon(type: string) {
  if (type === 'favourites') return <Star className="w-4 h-4 text-amber-500" />
  if (type === 'watch_later') return <Clock className="w-4 h-4 text-blue-500" />
  if (type === 'team_watch_later') return <Users className="w-4 h-4 text-sky-500" />
  if (type === 'team_important') return <Flag className="w-4 h-4 text-orange-500" />
  return <FolderOpen className="w-4 h-4 text-muted-foreground" />
}

function isTeamCollection(type: string) {
  return type === 'team_watch_later' || type === 'team_important'
}

export function CollectionsClient({ initialCollections }: Props) {
  const [collections, setCollections] = useState(initialCollections)
  const [selected, setSelected] = useState<Collection | null>(null)
  const [selectedVideos, setSelectedVideos] = useState<CollectionVideo[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [showCreate, setShowCreate] = useState(false)

  const handleSelectCollection = async (c: Collection) => {
    setSelected(c)
    setLoadingVideos(true)
    try {
      const res = await fetch(`/api/collections/${c.id}`)
      const d = await res.json() as { videos: CollectionVideo[] }
      setSelectedVideos(d.videos || [])
    } finally {
      setLoadingVideos(false)
    }
  }

  const handleCreate = async () => {
    if (!newName.trim()) return
    setCreating(true)
    try {
      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      })
      const d = await res.json() as { collection: Collection & { video_count?: number } }
      setCollections(prev => [...prev, { ...d.collection, video_count: 0 }])
      setNewName('')
      setShowCreate(false)
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/collections/${id}`, { method: 'DELETE' })
    if (!res.ok) return
    setCollections(prev => prev.filter(c => c.id !== id))
    if (selected?.id === id) { setSelected(null); setSelectedVideos([]) }
  }

  const handleRemoveVideo = async (videoId: string) => {
    if (!selected) return
    setSelectedVideos(prev => prev.filter(v => v.id !== videoId))
    await fetch(`/api/collections/${selected.id}/videos`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_id: videoId }),
    })
    setCollections(prev => prev.map(c => c.id === selected.id ? { ...c, video_count: c.video_count - 1 } : c))
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bookmark className="w-6 h-6 text-primary" />
            Collections
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">Organise your videos into folders</p>
        </div>
        <button
          onClick={() => setShowCreate(o => !o)}
          className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-md border border-border hover:bg-accent transition-colors text-muted-foreground hover:text-foreground"
        >
          <Plus className="w-4 h-4" />
          New collection
        </button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="flex gap-2 items-center p-4 rounded-lg border border-border bg-card">
          <input
            type="text"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleCreate() }}
            placeholder="Collection name…"
            autoFocus
            className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <button
            onClick={handleCreate}
            disabled={creating || !newName.trim()}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Create'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Collections list */}
        <div className="space-y-2">
          {collections.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Bookmark className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No collections yet</p>
            </div>
          ) : (
            collections.map(c => (
              <button
                key={c.id}
                onClick={() => handleSelectCollection(c)}
                className={cn(
                  'w-full flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors text-left group',
                  selected?.id === c.id
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-border bg-card hover:border-primary/20 hover:bg-accent'
                )}
              >
                {collectionIcon(c.type)}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-medium text-foreground truncate">{c.name}</p>
                    {isTeamCollection(c.type) && (
                      <span className="text-[9px] font-medium px-1 py-0.5 rounded bg-sky-500/10 text-sky-600 uppercase tracking-wide">Team</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {c.video_count} videos
                    {c.team_name && <span className="ml-1 text-sky-600/70">· {c.team_name}</span>}
                  </p>
                </div>
                {!['favourites', 'watch_later'].includes(c.type) && (
                  <button
                    onClick={e => { e.stopPropagation(); handleDelete(c.id) }}
                    className="p-1 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-500/10 transition-all"
                    title="Delete collection"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </button>
            ))
          )}
        </div>

        {/* Collection detail */}
        <div className="lg:col-span-2 rounded-lg border border-border bg-card p-5 min-h-64">
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full min-h-48 text-muted-foreground">
              <FolderOpen className="w-10 h-10 mb-2 opacity-30" />
              <p className="text-sm">Select a collection to view its videos</p>
            </div>
          ) : loadingVideos ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-4">
                {collectionIcon(selected.type)}
                <h2 className="font-semibold text-foreground">{selected.name}</h2>
                <span className="text-xs text-muted-foreground ml-1">{selectedVideos.length} videos</span>
              </div>

              {selectedVideos.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p className="text-sm">No videos yet — save videos from the library</p>
                  <Link href="/videos" className="text-xs text-primary hover:underline mt-1 block">
                    Browse Video Library →
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedVideos.map(v => (
                    <div key={v.id} className="flex gap-3 items-center group rounded-lg p-2 hover:bg-accent transition-colors">
                      {v.thumbnail_url && (
                        <div className="relative w-16 h-10 flex-none rounded overflow-hidden bg-muted">
                          <Image src={v.thumbnail_url} alt={v.title} fill className="object-cover" sizes="64px" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground line-clamp-1">{v.title}</p>
                        <p className="text-xs text-muted-foreground">{v.channel_name}</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-none">
                        <a href={v.url} target="_blank" rel="noopener noreferrer"
                          className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-background transition-colors">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button onClick={() => handleRemoveVideo(v.id)}
                          className="p-1.5 rounded text-muted-foreground/40 hover:text-red-500 hover:bg-red-500/10 transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
