'use client'

import { useState, useEffect } from 'react'
import Image from 'next/image'
import { Search, Plus, Check, Loader2, Tv2, Tag, Sparkles } from 'lucide-react'
import { ProgressStream, type StreamEvent } from '@/components/analysis/ProgressStream'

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

interface Props {
  currentInterests: string[]
}

export function DiscoverClient({ currentInterests }: Props) {
  const [query, setQuery] = useState('')
  const [channels, setChannels] = useState<DiscoveredChannel[]>([])
  const [searching, setSearching] = useState(false)
  const [tagSuggestions, setTagSuggestions] = useState<TagSuggestion[]>([])
  const [addingChannel, setAddingChannel] = useState<string | null>(null)
  const [addedChannels, setAddedChannels] = useState<Set<string>>(new Set())
  const [scrapeEvents, setScrapeEvents] = useState<StreamEvent[]>([])
  const [addingTag, setAddingTag] = useState<string | null>(null)
  const [addedTags, setAddedTags] = useState<Set<string>>(new Set())
  const [searchError, setSearchError] = useState('')

  useEffect(() => {
    fetch('/api/channels/discover/tags')
      .then(r => r.json())
      .then(d => setTagSuggestions(d.suggestions ?? []))
  }, [])

  async function search(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return
    setSearching(true)
    setSearchError('')
    setChannels([])

    const res = await fetch(`/api/channels/discover?q=${encodeURIComponent(query.trim())}`)
    const data = await res.json()
    setSearching(false)

    if (!res.ok) {
      setSearchError(data.error ?? 'Search failed')
      return
    }
    setChannels(data.channels ?? [])
  }

  async function addChannel(channel: DiscoveredChannel) {
    setAddingChannel(channel.id)
    setScrapeEvents([])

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
          setScrapeEvents(prev => [...prev, event])
          if (event.type === 'done' && event.success) {
            setAddedChannels(prev => new Set([...prev, channel.id]))
            setChannels(prev => prev.map(c => c.id === channel.id ? { ...c, alreadyTracked: true } : c))
          }
        } catch {}
      }
    }

    setAddingChannel(null)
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
    <div className="p-4 lg:p-6 space-y-8 w-full max-w-5xl">
      {/* Channel search */}
      <div>
        <h2 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <Search className="w-4 h-4" />
          Discover Channels
        </h2>
        <form onSubmit={search} className="flex gap-2 mb-4">
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search for channels e.g. &quot;WordPress tutorials&quot; or &quot;React development&quot;"
            className="flex-1 px-3 py-2 rounded-md border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors flex items-center gap-2"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </button>
        </form>

        {searchError && <p className="text-sm text-red-500 mb-4">{searchError}</p>}

        {channels.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {channels.map(channel => (
              <div
                key={channel.id}
                className="bg-card border border-border rounded-lg p-4 flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  {channel.thumbnail ? (
                    <Image
                      src={channel.thumbnail}
                      alt={channel.name}
                      width={40}
                      height={40}
                      className="rounded-full flex-none"
                    />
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
                  onClick={() => addChannel(channel)}
                  disabled={channel.alreadyTracked || addedChannels.has(channel.id) || addingChannel === channel.id}
                  className={`flex items-center justify-center gap-1.5 w-full py-1.5 rounded-md text-xs font-medium transition-colors ${
                    channel.alreadyTracked || addedChannels.has(channel.id)
                      ? 'bg-green-100 text-green-700 cursor-default'
                      : 'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50'
                  }`}
                >
                  {addingChannel === channel.id ? (
                    <><Loader2 className="w-3 h-3 animate-spin" /> Adding…</>
                  ) : channel.alreadyTracked || addedChannels.has(channel.id) ? (
                    <><Check className="w-3 h-3" /> Tracked</>
                  ) : (
                    <><Plus className="w-3 h-3" /> Add Channel</>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}

        {scrapeEvents.length > 0 && (
          <div className="mt-4">
            <ProgressStream events={scrapeEvents} running={!!addingChannel} />
          </div>
        )}
      </div>

      {/* Tag suggestions */}
      <div>
        <h2 className="text-base font-semibold text-foreground mb-1 flex items-center gap-2">
          <Sparkles className="w-4 h-4" />
          Suggested Interest Tags
        </h2>
        <p className="text-sm text-muted-foreground mb-3">
          Topics found in your analysed videos that aren&apos;t in your current interests yet
        </p>

        {tagSuggestions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No suggestions yet — analyse some videos first to discover new topics
          </p>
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
                  {added ? (
                    <Check className="w-3 h-3" />
                  ) : addingTag === tag ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Tag className="w-3 h-3" />
                  )}
                  {tag}
                  <span className="opacity-60">×{count}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
