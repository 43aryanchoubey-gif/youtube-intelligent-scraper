'use client'

import { useState, useCallback, useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Plus, Tv2, RefreshCw, Trash2, Users, Video, Clock, Loader2, X, ChevronRight, Search, Check, Tag, Sparkles, Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { ProgressStream, type StreamEvent } from '@/components/analysis/ProgressStream'
import { formatSubscribers } from '@/lib/utils'
import type { Channel } from '@/lib/db'
import { useRouter } from 'next/navigation'

interface DiscoveredChannel {
  id: string
  name: string
  description: string
  thumbnail: string
  url: string
  alreadyTracked: boolean
}

interface TagSuggestion {
  tag: string
  count: number
}

interface ChannelsClientProps {
  initialChannels: Channel[]
  currentInterests?: string[]
}

export function ChannelsClient({ initialChannels, currentInterests = [] }: ChannelsClientProps) {
  const router = useRouter()
  const [channels, setChannels] = useState(initialChannels)
  const [showAdd, setShowAdd] = useState(false)
  const [channelUrl, setChannelUrl] = useState('')
  const [maxVideos, setMaxVideos] = useState('50')
  const [includeTranscripts, setIncludeTranscripts] = useState(true)
  const [scraping, setScraping] = useState(false)
  const [events, setEvents] = useState<StreamEvent[]>([])
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'channels' | 'discover'>('channels')

  // Discover state
  const [discoverQuery, setDiscoverQuery] = useState('')
  const [discoveredChannels, setDiscoveredChannels] = useState<DiscoveredChannel[]>([])
  const [discoverSearching, setDiscoverSearching] = useState(false)
  const [discoverError, setDiscoverError] = useState('')
  const [addingDiscoverChannel, setAddingDiscoverChannel] = useState<string | null>(null)
  const [addedDiscoverChannels, setAddedDiscoverChannels] = useState<Set<string>>(new Set())
  const [discoverScrapeEvents, setDiscoverScrapeEvents] = useState<StreamEvent[]>([])
  const [tagSuggestions, setTagSuggestions] = useState<TagSuggestion[]>([])
  const [addingTag, setAddingTag] = useState<string | null>(null)
  const [addedTags, setAddedTags] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (activeTab === 'discover') {
      fetch('/api/channels/discover/tags').then(r => r.json()).then(d => setTagSuggestions(d.suggestions ?? [])).catch(() => {})
    }
  }, [activeTab])

  const handleScrape = useCallback(async () => {
    if (!channelUrl.trim() || scraping) return
    setScraping(true)
    setEvents([])

    try {
      const res = await fetch('/api/scrape/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: channelUrl.trim(),
          maxVideos: parseInt(maxVideos),
          includeTranscripts,
        }),
      })

      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let buf = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const parts = buf.split('\n\n')
        buf = parts.pop() || ''
        for (const part of parts) {
          const line = part.replace(/^data: /, '')
          if (!line.trim()) continue
          try {
            const event = JSON.parse(line) as StreamEvent
            setEvents(prev => [...prev, event])
            if (event.type === 'done' && event.success) {
              // Refresh channels list
              const updated = await fetch('/api/channels').then(r => r.json())
              if (Array.isArray(updated)) setChannels(updated)
              router.refresh()
            }
          } catch {}
        }
      }
    } catch (e) {
      setEvents(prev => [...prev, { type: 'error', message: String(e) }])
    } finally {
      setScraping(false)
    }
  }, [channelUrl, maxVideos, includeTranscripts, scraping, router])

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      await fetch(`/api/channels/${id}`, { method: 'DELETE' })
      setChannels(prev => prev.filter(c => c.id !== id))
    } finally {
      setDeletingId(null)
    }
  }

  async function discoverSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!discoverQuery.trim()) return
    setDiscoverSearching(true)
    setDiscoverError('')
    setDiscoveredChannels([])
    const res = await fetch(`/api/channels/discover?q=${encodeURIComponent(discoverQuery.trim())}`)
    const data = await res.json()
    setDiscoverSearching(false)
    if (!res.ok) { setDiscoverError(data.error ?? 'Search failed'); return }
    setDiscoveredChannels(data.channels ?? [])
  }

  async function addDiscoverChannel(channel: DiscoveredChannel) {
    setAddingDiscoverChannel(channel.id)
    setDiscoverScrapeEvents([])
    const res = await fetch('/api/scrape/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: channel.url, maxVideos: 50, includeTranscripts: false }),
    })
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const parts = buf.split('\n\n')
      buf = parts.pop() || ''
      for (const part of parts) {
        const line = part.replace(/^data: /, '')
        if (!line.trim()) continue
        try {
          const event = JSON.parse(line) as StreamEvent
          setDiscoverScrapeEvents(prev => [...prev, event])
          if (event.type === 'done' && event.success) {
            setAddedDiscoverChannels(prev => new Set([...prev, channel.id]))
            setDiscoveredChannels(prev => prev.map(c => c.id === channel.id ? { ...c, alreadyTracked: true } : c))
            const updated = await fetch('/api/channels').then(r => r.json())
            if (Array.isArray(updated)) setChannels(updated)
          }
        } catch {}
      }
    }
    setAddingDiscoverChannel(null)
  }

  async function addTag(tag: string) {
    setAddingTag(tag)
    const interests = currentInterests.concat(tag)
    await fetch('/api/analyze/interests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interests }),
    })
    setAddedTags(prev => new Set([...prev, tag]))
    setAddingTag(null)
  }

  return (
    <div className="p-4 lg:p-6 space-y-6 w-full max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Channels</h1>
          <p className="text-sm text-muted-foreground mt-1">{channels.length} channel{channels.length !== 1 ? 's' : ''} tracked</p>
        </div>
        <Button onClick={() => setShowAdd(true)} className="gap-2">
          <Plus className="w-4 h-4" />
          Add Channel
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-border">
        <button
          onClick={() => setActiveTab('channels')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'channels'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Tv2 className="w-4 h-4" />
          My Channels
        </button>
        <button
          onClick={() => setActiveTab('discover')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
            activeTab === 'discover'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Compass className="w-4 h-4" />
          Discover
        </button>
      </div>

      {/* Discover tab */}
      {activeTab === 'discover' && (
        <div className="space-y-8">
          <div>
            <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
              <Search className="w-4 h-4" />
              Discover Channels
            </h2>
            <form onSubmit={discoverSearch} className="flex gap-2 mb-4">
              <input
                value={discoverQuery}
                onChange={e => setDiscoverQuery(e.target.value)}
                placeholder='Search for channels e.g. "WordPress tutorials" or "React development"'
                className="flex-1 px-3 py-2 rounded-md border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
              />
              <button
                type="submit"
                disabled={discoverSearching || !discoverQuery.trim()}
                className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors flex items-center gap-2"
              >
                {discoverSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Search
              </button>
            </form>

            {discoverError && <p className="text-sm text-red-500 mb-4">{discoverError}</p>}

            {discoveredChannels.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {discoveredChannels.map(channel => (
                  <div key={channel.id} className="bg-card border border-border rounded-lg p-4 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      {channel.thumbnail ? (
                        <Image src={channel.thumbnail} alt={channel.name} width={40} height={40} className="rounded-full flex-none" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center flex-none">
                          <Tv2 className="w-4 h-4 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{channel.name}</p>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{channel.description}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => addDiscoverChannel(channel)}
                      disabled={channel.alreadyTracked || addedDiscoverChannels.has(channel.id) || addingDiscoverChannel === channel.id}
                      className={`flex items-center justify-center gap-1.5 w-full py-1.5 rounded-md text-xs font-medium transition-colors ${
                        channel.alreadyTracked || addedDiscoverChannels.has(channel.id)
                          ? 'bg-green-100 text-green-700 cursor-default'
                          : 'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50'
                      }`}
                    >
                      {addingDiscoverChannel === channel.id ? (
                        <><Loader2 className="w-3 h-3 animate-spin" /> Adding...</>
                      ) : channel.alreadyTracked || addedDiscoverChannels.has(channel.id) ? (
                        <><Check className="w-3 h-3" /> Tracked</>
                      ) : (
                        <><Plus className="w-3 h-3" /> Add Channel</>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {discoverScrapeEvents.length > 0 && (
              <div className="mt-4">
                <ProgressStream events={discoverScrapeEvents} running={!!addingDiscoverChannel} />
              </div>
            )}
          </div>

          <div>
            <h2 className="text-base font-semibold text-foreground mb-1 flex items-center gap-2">
              <Sparkles className="w-4 h-4" />
              Suggested Interest Tags
            </h2>
            <p className="text-sm text-muted-foreground mb-3">
              Topics found in your analysed videos that aren&apos;t in your current interests yet
            </p>
            {tagSuggestions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No suggestions yet — analyse some videos first to discover new topics</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {tagSuggestions.map(({ tag, count }) => {
                  const added = addedTags.has(tag) || currentInterests.includes(tag)
                  return (
                    <button
                      key={tag}
                      onClick={() => !added && addTag(tag)}
                      disabled={added || addingTag === tag}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        added
                          ? 'bg-green-100 text-green-700 cursor-default'
                          : 'bg-accent text-foreground hover:bg-primary/10 hover:text-primary'
                      }`}
                    >
                      {added ? <Check className="w-3 h-3" /> : addingTag === tag ? <Loader2 className="w-3 h-3 animate-spin" /> : <Tag className="w-3 h-3" />}
                      {tag}
                      <span className="opacity-60">x{count}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Channel Grid */}
      {activeTab === 'channels' && channels.length === 0 && (
        <div className="text-center py-20">
          <Tv2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-lg font-semibold mb-2">No channels yet</h2>
          <p className="text-sm text-muted-foreground mb-4">Add a YouTube channel to start scraping videos</p>
          <Button onClick={() => setShowAdd(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            Add your first channel
          </Button>
        </div>
      )}
      {activeTab === 'channels' && channels.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {channels.map((channel) => (
            <Card key={channel.id} className="group hover:border-primary/40 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  {channel.thumbnail_url ? (
                    <Image
                      src={channel.thumbnail_url}
                      alt={channel.name}
                      width={48}
                      height={48}
                      className="rounded-full flex-none"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center flex-none">
                      <Tv2 className="w-5 h-5 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-sm text-foreground truncate">{channel.name}</h3>
                    {channel.subscriber_count && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Users className="w-3 h-3" />
                        {formatSubscribers(channel.subscriber_count)} subscribers
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => setPendingDeleteId(channel.id)}
                    disabled={deletingId === channel.id}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded text-muted-foreground hover:text-red-600 hover:bg-red-50 transition-all"
                  >
                    {deletingId === channel.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground">
                  {channel.video_count && (
                    <span suppressHydrationWarning className="flex items-center gap-1">
                      <Video className="w-3 h-3" />
                      {channel.video_count.toLocaleString()} videos
                    </span>
                  )}
                  {channel.last_scraped && (
                    <span suppressHydrationWarning className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(channel.last_scraped).toLocaleDateString('en-GB')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 mt-3">
                  <Link
                    href={`/channels/${channel.id}`}
                    className="flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    View videos
                    <ChevronRight className="w-3 h-3" />
                  </Link>
                  <button
                    onClick={() => {
                      setChannelUrl(channel.url)
                      setShowAdd(true)
                    }}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground ml-auto"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Re-scrape
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!pendingDeleteId} onOpenChange={open => { if (!open) setPendingDeleteId(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete channel?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This will permanently delete the channel and all its scraped videos, transcripts, and analysis scores. This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDeleteId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (pendingDeleteId) {
                  handleDelete(pendingDeleteId)
                  setPendingDeleteId(null)
                }
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Channel Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add YouTube Channel</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                Channel URL, handle, or ID
              </label>
              <Input
                value={channelUrl}
                onChange={e => setChannelUrl(e.target.value)}
                placeholder="@Fireship or https://youtube.com/@Fireship or UCVTlvUkGslCV..."
                disabled={scraping}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                  Max videos
                </label>
                <Input
                  type="number"
                  value={maxVideos}
                  onChange={e => setMaxVideos(e.target.value)}
                  min="1"
                  max="500"
                  disabled={scraping}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                  Include transcripts
                </label>
                <button
                  onClick={() => setIncludeTranscripts(v => !v)}
                  disabled={scraping}
                  className={`h-9 w-full rounded-md border text-sm transition-colors ${
                    includeTranscripts
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-transparent text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {includeTranscripts ? 'Yes' : 'No'}
                </button>
              </div>
            </div>

            {/* Progress output */}
            <ProgressStream events={events} running={scraping} />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)} disabled={scraping}>
              {scraping ? 'Scraping...' : 'Close'}
            </Button>
            <Button onClick={handleScrape} disabled={!channelUrl.trim() || scraping} className="gap-2">
              {scraping ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Scraping...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  Scrape Channel
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
