'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import Image from 'next/image'
import { Search, ExternalLink, RefreshCw, Clock, Loader2, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SearchResult } from './api/search/youtube/route'

interface Props {
  interests: string[]
  initialResults: SearchResult[]
}

type OrderType = 'relevance' | 'date' | 'viewCount'
type PeriodType = 'any' | 'today' | 'week' | 'month'

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function publishedAfter(period: PeriodType): string {
  if (period === 'any') return ''
  const d = new Date()
  if (period === 'today') d.setDate(d.getDate() - 1)
  else if (period === 'week') d.setDate(d.getDate() - 7)
  else if (period === 'month') d.setMonth(d.getMonth() - 1)
  return d.toISOString()
}

function scoreColour(score: number) {
  if (score >= 70) return 'bg-green-500/15 text-green-400 border-green-500/30'
  if (score >= 40) return 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  return 'bg-muted text-muted-foreground border-border'
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const days = Math.floor(diff / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  if (days < 365) return `${Math.floor(days / 30)}mo ago`
  return `${Math.floor(days / 365)}y ago`
}

export function SearchClient({ interests, initialResults }: Props) {
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<OrderType>('relevance')
  const [period, setPeriod] = useState<PeriodType>('any')
  const [results, setResults] = useState<SearchResult[]>(initialResults)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const doSearch = useCallback(async (q: string, ord: OrderType, per: PeriodType) => {
    if (!q.trim()) { setResults(initialResults); return }
    setLoading(true)
    try {
      const params = new URLSearchParams({
        q: q.trim(),
        order: ord,
        interests: interests.join('|'),
        ...(per !== 'any' ? { publishedAfter: publishedAfter(per) } : {}),
      })
      const res = await fetch(`/api/search/youtube?${params}`)
      const data = await res.json() as { results: SearchResult[] }
      setResults(data.results || [])
    } catch {
      // keep previous results
    } finally {
      setLoading(false)
    }
  }, [interests, initialResults])

  // Debounced search on query/filter change
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (query.trim()) doSearch(query, order, period)
    }, 500)
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current) }
  }, [query, order, period, doSearch])

  const handleTagClick = (tag: string) => {
    const q = tag.split(' ').slice(0, 4).join(' ')
    setActiveTag(tag)
    setQuery(q)
    doSearch(q, order, period)
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await fetch('/api/search/refresh', { method: 'POST' })
      const res = await fetch('/api/search/refresh')
      const data = await res.json() as { results: SearchResult[] }
      if (!query.trim()) setResults(data.results || [])
    } finally {
      setRefreshing(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setActiveTag(null)
    doSearch(query, order, period)
  }

  return (
    <div className="p-4 lg:p-6 space-y-5 w-full max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Search</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Search YouTube live or browse your interest feed</p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={refreshing}
          className="flex items-center gap-2 px-3 py-1.5 text-xs rounded-md border border-border hover:bg-accent transition-colors text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', refreshing && 'animate-spin')} />
          Refresh feed
        </button>
      </div>

      {/* Search bar */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setActiveTag(null) }}
            placeholder="Search YouTube…"
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/40"
          />
          {loading && (
            <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground animate-spin" />
          )}
        </div>

        {/* Filters */}
        <select
          value={order}
          onChange={e => setOrder(e.target.value as OrderType)}
          className="px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          <option value="relevance">Relevance</option>
          <option value="date">Newest</option>
          <option value="viewCount">Most views</option>
        </select>

        <select
          value={period}
          onChange={e => setPeriod(e.target.value as PeriodType)}
          className="px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          <option value="any">Any time</option>
          <option value="today">Today</option>
          <option value="week">This week</option>
          <option value="month">This month</option>
        </select>
      </form>

      {/* Interest tag chips */}
      <div className="flex flex-wrap gap-1.5">
        <span className="text-xs text-muted-foreground self-center mr-1 flex items-center gap-1">
          <Sparkles className="w-3 h-3" /> Interests:
        </span>
        {interests.map(tag => (
          <button
            key={tag}
            onClick={() => handleTagClick(tag)}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs border transition-colors',
              activeTag === tag
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-muted text-muted-foreground border-transparent hover:border-border hover:text-foreground'
            )}
          >
            {tag.split(' ').slice(0, 3).join(' ')}
          </button>
        ))}
      </div>

      {/* Results */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs text-muted-foreground">
            {results.length > 0 ? `${results.length} results` : 'No results'}
            {query && <span className="ml-1">for <span className="text-foreground">"{query}"</span></span>}
          </p>
        </div>

        {results.length === 0 && !loading ? (
          <div className="text-center py-16 text-muted-foreground">
            <Search className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Search YouTube or click an interest tag above</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
            {results.map(result => (
              <SearchResultCard key={result.id} result={result} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function SearchResultCard({ result }: { result: SearchResult }) {
  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden hover:border-primary/40 transition-colors group">
      {/* Thumbnail */}
      <div className="relative aspect-video bg-muted overflow-hidden">
        {result.thumbnail ? (
          <Image
            src={result.thumbnail}
            alt={result.title}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-10 h-10 rounded-full bg-border flex items-center justify-center">
              <div className="w-0 h-0 border-t-6 border-t-transparent border-b-6 border-b-transparent border-l-10 border-l-muted-foreground ml-0.5" />
            </div>
          </div>
        )}

        {/* Score badge */}
        {result.score >= 0 && (
          <div className={cn(
            'absolute top-1.5 right-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded border',
            scoreColour(result.score)
          )}>
            {result.score}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-3 space-y-2">
        <div>
          <h3 className="text-sm font-medium text-foreground line-clamp-2 leading-snug">{decodeEntities(result.title)}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{result.channelName}</p>
        </div>

        <div className="flex items-center justify-between pt-0.5">
          <span suppressHydrationWarning className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Clock className="w-3 h-3" />
            {timeAgo(result.publishedAt)}
          </span>
          <a
            href={result.url}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Open on YouTube"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  )
}
