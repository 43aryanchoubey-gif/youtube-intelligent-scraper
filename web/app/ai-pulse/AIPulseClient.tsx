'use client'

import { useState, useEffect } from 'react'
import { Github, Rss, Clock, ExternalLink, Play, RefreshCw, Zap, Youtube, MessageCircle, Bookmark, X, Save } from 'lucide-react'

/** Known overrides — any tool_name NOT listed here auto-generates a label and colour */
const TOOL_LABELS: Record<string, string> = {
  'claude-code': 'Claude Code',
  'claude-api': 'Claude API',
  'anthropic': 'Anthropic',
  'openai': 'OpenAI',
  'chatgpt': 'ChatGPT',
  'gemini': 'Gemini',
  'google-ai': 'Google AI',
  'langchain': 'LangChain',
  'continue': 'Continue',
  'cursor': 'Cursor',
  'wordpress': 'WordPress',
  'reddit-claudeai': 'r/ClaudeAI',
  'reddit-chatgpt': 'r/ChatGPT',
  'reddit-cursor': 'r/cursor',
  'vercel': 'Vercel / Next.js',
  'vercel-ai': 'Vercel AI SDK',
  'n8n': 'n8n',
  'huggingface': 'Hugging Face',
  'meta-ai': 'Meta AI / Llama',
  'mistral': 'Mistral AI',
  'autogen': 'AutoGen',
  'crewai': 'CrewAI',
  'cloudflare': 'Cloudflare Workers',
  'github-changelog': 'GitHub Changelog',
  'deepmind': 'DeepMind',
}

const TOOL_COLOURS: Record<string, string> = {
  'claude-code': 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  'claude-api': 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  'anthropic': 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  'openai': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  'chatgpt': 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  'gemini': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  'google-ai': 'bg-blue-500/10 text-blue-400 border-blue-500/20',
  'langchain': 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  'continue': 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  'cursor': 'bg-pink-500/10 text-pink-400 border-pink-500/20',
  'wordpress': 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  'reddit-claudeai': 'bg-red-500/10 text-red-400 border-red-500/20',
  'reddit-chatgpt': 'bg-red-500/10 text-red-400 border-red-500/20',
  'reddit-cursor': 'bg-red-500/10 text-red-400 border-red-500/20',
  'vercel': 'bg-neutral-500/10 text-neutral-300 border-neutral-500/20',
  'vercel-ai': 'bg-neutral-500/10 text-neutral-300 border-neutral-500/20',
  'n8n': 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  'huggingface': 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
  'meta-ai': 'bg-blue-600/10 text-blue-300 border-blue-600/20',
  'mistral': 'bg-orange-600/10 text-orange-300 border-orange-600/20',
  'autogen': 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  'crewai': 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  'cloudflare': 'bg-amber-600/10 text-amber-300 border-amber-600/20',
  'github-changelog': 'bg-gray-500/10 text-gray-300 border-gray-500/20',
  'deepmind': 'bg-teal-500/10 text-teal-400 border-teal-500/20',
}

/** Auto-generate a readable label from any tool_name slug */
function getToolLabel(name: string): string {
  if (TOOL_LABELS[name]) return TOOL_LABELS[name]
  if (name.startsWith('reddit-')) return `r/${name.slice(7)}`
  return name
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/** Deterministic colour from tool_name — consistent across renders */
const COLOUR_PALETTE = [
  'bg-rose-500/10 text-rose-400 border-rose-500/20',
  'bg-sky-500/10 text-sky-400 border-sky-500/20',
  'bg-lime-500/10 text-lime-400 border-lime-500/20',
  'bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/20',
  'bg-teal-500/10 text-teal-400 border-teal-500/20',
  'bg-amber-500/10 text-amber-400 border-amber-500/20',
  'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  'bg-violet-500/10 text-violet-400 border-violet-500/20',
  'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  'bg-orange-500/10 text-orange-400 border-orange-500/20',
  'bg-pink-500/10 text-pink-400 border-pink-500/20',
]

function getToolColour(name: string): string {
  if (TOOL_COLOURS[name]) return TOOL_COLOURS[name]
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0
  return COLOUR_PALETTE[Math.abs(hash) % COLOUR_PALETTE.length]
}

interface VideoMatch {
  hours_after_update: number | null
  match_score: number | null
  video_id: string | null
  title: string | null
  url: string | null
  channel_name: string | null
  in_library: boolean
}

interface PulseUpdate {
  id: string
  tool_name: string
  title: string
  summary: string | null
  url: string
  published_at: string
  source_type: string
  video_matches: VideoMatch[]
}

function decodeHtml(str: string | null): string | null {
  if (!str) return str
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const h = Math.floor(diff / 3_600_000)
  const d = Math.floor(diff / 86_400_000)
  if (h < 1) return 'just now'
  if (h < 24) return `${h}h ago`
  return `${d}d ago`
}

function formatHours(h: number | null): string {
  if (h === null) return '?'
  if (h < 1) return '<1h'
  if (h < 24) return `${Math.round(h)}h`
  return `${Math.round(h / 24)}d`
}

const SOURCE_TYPES = ['rss', 'github', 'reddit'] as const
const SOURCE_LABELS: Record<string, string> = { rss: 'RSS', github: 'GitHub', reddit: 'Reddit' }

export function AIPulseClient({ initialUpdates }: { initialUpdates: PulseUpdate[] }) {
  const [updates, setUpdates] = useState(initialUpdates)
  const [activeTool, setActiveTool] = useState<string | null>(null)
  const [activeSourceType, setActiveSourceType] = useState<string | null>(null)
  const [activeUpdate, setActiveUpdate] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [newItemCount, setNewItemCount] = useState(0)
  const [focusedIndex, setFocusedIndex] = useState(-1)
  const [savedViews, setSavedViews] = useState<{ name: string; sourceType: string | null; tool: string | null }[]>([])
  const [savingView, setSavingView] = useState(false)

  // Load saved views on mount
  useEffect(() => {
    fetch('/api/pulse/saved-views').then(r => r.json()).then(d => setSavedViews(d.views || [])).catch(() => {})
  }, [])

  async function saveCurrentView() {
    if (!activeSourceType && !activeTool) return
    const name = prompt('Name this view:')
    if (!name?.trim()) return
    setSavingView(true)
    try {
      const res = await fetch('/api/pulse/saved-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, sourceType: activeSourceType, tool: activeTool }),
      })
      if (res.ok) {
        const data = await res.json()
        setSavedViews(data.views || [])
      }
    } catch {}
    setSavingView(false)
  }

  async function deleteView(index: number) {
    try {
      const res = await fetch(`/api/pulse/saved-views?index=${index}`, { method: 'DELETE' })
      if (res.ok) {
        const data = await res.json()
        setSavedViews(data.views || [])
      }
    } catch {}
  }

  function loadView(view: { sourceType: string | null; tool: string | null }) {
    setActiveSourceType(view.sourceType)
    setActiveTool(view.tool)
    setFocusedIndex(-1)
    setActiveUpdate(null)
  }

  // Auto-refresh every 5 minutes — show "N new items" toast instead of silent replace
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch('/api/pulse')
        if (res.ok) {
          const { updates: fresh } = await res.json()
          const freshArr = (fresh || []) as PulseUpdate[]
          const currentIds = new Set(updates.map(u => u.id))
          const newCount = freshArr.filter(u => !currentIds.has(u.id)).length
          if (newCount > 0) {
            setNewItemCount(newCount)
          }
          // Store fresh data but don't show until user clicks
          ;(window as any).__pendingPulseUpdates = freshArr
        }
      } catch { /* silent */ }
    }, 5 * 60 * 1000)
    return () => clearInterval(interval)
  }, [updates])

  function applyNewItems() {
    const pending = (window as any).__pendingPulseUpdates
    if (pending) {
      setUpdates(pending)
      delete (window as any).__pendingPulseUpdates
    }
    setNewItemCount(0)
  }

  const tools = Array.from(new Set(updates.map(u => u.tool_name)))
  const sourceTypeCounts = SOURCE_TYPES.reduce<Record<string, number>>((acc, st) => {
    acc[st] = updates.filter(u => u.source_type === st).length
    return acc
  }, {})
  const filtered = updates
    .filter(u => !activeSourceType || u.source_type === activeSourceType)
    .filter(u => !activeTool || u.tool_name === activeTool)

  // Videos panel: if an update is selected show its videos, else show all for current filter
  const videosToShow = activeUpdate
    ? (filtered.find(u => u.id === activeUpdate)?.video_matches ?? [])
    : filtered.flatMap(u => u.video_matches).filter(v => v.url)

  // Dedupe by URL when showing all
  const uniqueVideos = activeUpdate
    ? videosToShow
    : videosToShow.filter((v, i, arr) => arr.findIndex(x => x.url === v.url) === i)

  // Keyboard shortcuts: j/k to navigate, o to open link, Enter to select, Escape to deselect
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.metaKey || e.ctrlKey) return
      if (e.key === 'j') { e.preventDefault(); setFocusedIndex(i => Math.min(i + 1, filtered.length - 1)) }
      else if (e.key === 'k') { e.preventDefault(); setFocusedIndex(i => Math.max(i - 1, 0)) }
      else if (e.key === 'o' && focusedIndex >= 0 && filtered[focusedIndex]) { e.preventDefault(); window.open(filtered[focusedIndex].url, '_blank') }
      else if (e.key === 'Enter' && focusedIndex >= 0 && filtered[focusedIndex]) { e.preventDefault(); setActiveUpdate(activeUpdate === filtered[focusedIndex].id ? null : filtered[focusedIndex].id) }
      else if (e.key === 'Escape') { setFocusedIndex(-1); setActiveUpdate(null) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  // Scroll focused item into view
  useEffect(() => {
    if (focusedIndex >= 0) {
      document.getElementById(`pulse-item-${focusedIndex}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [focusedIndex])

  async function refresh() {
    setRefreshing(true)
    try {
      await fetch('/api/pulse/fetch', { method: 'POST' })
      await fetch('/api/pulse/match', { method: 'POST' })
      const res = await fetch('/api/pulse')
      if (res.ok) {
        const { updates: fresh } = await res.json()
        setUpdates(fresh || [])
        setActiveUpdate(null)
      }
    } finally {
      setRefreshing(false)
    }
  }

  function selectTool(tool: string | null) {
    setActiveTool(tool)
    setActiveSourceType(null)
    setActiveUpdate(null)
  }

  function selectSourceType(st: string | null) {
    setActiveSourceType(st)
    setActiveTool(null)
    setActiveUpdate(null)
  }

  return (
    <div className="flex flex-col relative">
      {/* New items toast */}
      {newItemCount > 0 && (
        <button
          onClick={applyNewItems}
          className="sticky top-0 z-20 mx-auto mt-2 px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm font-medium shadow-lg hover:opacity-90 transition-opacity flex items-center gap-2 animate-bounce"
        >
          <Zap className="w-3.5 h-3.5" />
          {newItemCount} new {newItemCount === 1 ? 'item' : 'items'} — click to load
        </button>
      )}
      {/* Header + filters */}
      <div className="px-4 lg:px-6 pt-4 lg:pt-6 pb-4 space-y-4 border-b border-border">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-yellow-400" />
              <h1 className="text-2xl font-bold">AI Pulse</h1>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Official AI updates + Reddit discussions — last 14 days
            </p>
          </div>
          <button
            onClick={refresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-md border border-border hover:bg-muted transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Source type filter */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => selectSourceType(null)}
            className={`px-3 py-1 rounded-full text-xs border transition-colors ${
              !activeSourceType ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'
            }`}
          >
            All sources
          </button>
          {SOURCE_TYPES.map(st => (
            <button
              key={st}
              onClick={() => selectSourceType(activeSourceType === st ? null : st)}
              className={`px-3 py-1 rounded-full text-xs border transition-colors flex items-center gap-1.5 ${
                activeSourceType === st
                  ? st === 'reddit'
                    ? 'bg-red-500/10 text-red-400 border-red-500/20'
                    : st === 'github'
                      ? 'bg-neutral-500/10 text-neutral-300 border-neutral-500/20'
                      : 'bg-orange-500/10 text-orange-400 border-orange-500/20'
                  : 'border-border hover:bg-muted'
              }`}
            >
              {st === 'github' && <Github className="w-3 h-3" />}
              {st === 'reddit' && <MessageCircle className="w-3 h-3" />}
              {st === 'rss' && <Rss className="w-3 h-3" />}
              {SOURCE_LABELS[st]}
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                sourceTypeCounts[st] === 0 ? 'bg-red-500/15 text-red-400' : 'bg-muted text-muted-foreground'
              }`}>
                {sourceTypeCounts[st]}
              </span>
            </button>
          ))}
        </div>

        {/* Tool filter chips */}
        {tools.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => selectTool(null)}
              className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                !activeTool ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'
              }`}
            >
              All tools
            </button>
            {tools.map(t => (
              <button
                key={t}
                onClick={() => selectTool(activeTool === t ? null : t)}
                className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                  activeTool === t
                    ? (getToolColour(t))
                    : 'border-border hover:bg-muted'
                }`}
              >
                {getToolLabel(t)}
              </button>
            ))}
          </div>
        )}

        {/* Saved views */}
        {(savedViews.length > 0 || (activeSourceType || activeTool)) && (
          <div className="flex items-center gap-2 flex-wrap">
            {savedViews.length > 0 && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Bookmark className="w-3 h-3" /> Saved:
              </span>
            )}
            {savedViews.map((view, i) => (
              <button
                key={i}
                onClick={() => loadView(view)}
                className="group inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-primary/20 bg-primary/5 text-primary hover:bg-primary/10 transition-colors"
              >
                {view.name}
                <span
                  onClick={(e) => { e.stopPropagation(); deleteView(i) }}
                  className="opacity-0 group-hover:opacity-100 transition-opacity hover:text-red-400"
                >
                  <X className="w-3 h-3" />
                </span>
              </button>
            ))}
            {(activeSourceType || activeTool) && (
              <button
                onClick={saveCurrentView}
                disabled={savingView}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-dashed border-border text-muted-foreground hover:text-foreground hover:border-primary/30 transition-colors"
              >
                <Save className="w-3 h-3" />
                Save current view
              </button>
            )}
          </div>
        )}
      </div>

      {/* Two-column body */}
      {filtered.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-muted-foreground p-12">
          <div className="text-center">
            {activeSourceType === 'reddit'
              ? <MessageCircle className="w-8 h-8 mx-auto mb-3 opacity-30" />
              : <Zap className="w-8 h-8 mx-auto mb-3 opacity-30" />}
            <p className="font-medium">
              {activeSourceType === 'reddit' ? 'No Reddit posts yet' : 'No updates yet'}
            </p>
            <p className="text-sm mt-1">
              {activeSourceType === 'reddit'
                ? 'Reddit posts will appear after the next fetch cycle. Click Refresh to check now.'
                : 'Click Refresh to pull the latest updates now.'}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col lg:flex-row gap-6 p-4 lg:p-6 items-start">
          {/* Left — updates */}
          <div className="flex-1 min-w-0 space-y-3">
            {filtered.map((update, idx) => (
              <button
                key={update.id}
                id={`pulse-item-${idx}`}
                onClick={() => { setActiveUpdate(activeUpdate === update.id ? null : update.id); setFocusedIndex(idx) }}
                className={`w-full text-left rounded-lg border p-4 transition-colors ${
                  activeUpdate === update.id
                    ? 'border-primary/50 bg-primary/5'
                    : focusedIndex === idx
                      ? 'border-primary/30 bg-primary/5 ring-1 ring-primary/20'
                      : 'border-border bg-card hover:border-border/80 hover:bg-muted/30'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5 shrink-0 text-muted-foreground">
                    {update.source_type === 'github'
                      ? <Github className="w-4 h-4" />
                      : update.source_type === 'reddit'
                        ? <MessageCircle className="w-4 h-4 text-red-400" />
                        : <Rss className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`px-2 py-0.5 rounded-full text-xs border ${getToolColour(update.tool_name)}`}>
                        {getToolLabel(update.tool_name)}
                      </span>
                      <span suppressHydrationWarning className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {timeAgo(update.published_at)}
                      </span>
                      {update.video_matches.length > 0 && (
                        <span className="text-xs text-red-400 flex items-center gap-1">
                          <Youtube className="w-3 h-3" />
                          {update.video_matches.length}
                        </span>
                      )}
                    </div>
                    <p className="font-medium text-sm line-clamp-1">
                      {update.title.replace(new RegExp(`^${update.tool_name}:\\s*`, 'i'), '')}
                    </p>
                    {update.summary && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                        {decodeHtml(update.summary.replace(/<[^>]+>/g, ' ').replace(/\[…\]/g, '').replace(/\s+/g, ' ').trim())}
                      </p>
                    )}
                    <a
                      href={update.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={e => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary mt-2 transition-colors"
                    >
                      View release <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Right — videos panel, sticky on desktop, inline on mobile */}
          <div className="w-full lg:w-80 lg:shrink-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-border">
              <Youtube className="w-4 h-4 text-red-400" />
              <p className="text-sm font-medium">
                {activeUpdate ? 'Videos for this update' : 'YouTube coverage'}
              </p>
              {uniqueVideos.length > 0 && (
                <span className="ml-auto text-xs text-muted-foreground">{uniqueVideos.length}</span>
              )}
            </div>

            {uniqueVideos.length === 0 ? (
              <div className="pt-8 text-center text-muted-foreground">
                <Play className="w-6 h-6 mx-auto mb-2 opacity-30" />
                <p className="text-xs">
                  {activeUpdate
                    ? 'No videos found for this update yet.'
                    : 'No YouTube coverage found yet.'}
                </p>
                <p className="text-xs mt-1 opacity-70">Matcher runs every 6 hours.</p>
              </div>
            ) : (
              uniqueVideos.map((v, i) => (
                <a
                  key={i}
                  href={v.url || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-md border border-border bg-card p-3 hover:border-red-400/30 hover:bg-red-500/5 transition-colors group"
                >
                  <p className="text-xs font-medium line-clamp-2 group-hover:text-red-400 transition-colors">
                    {decodeHtml(v.title) || 'View video'}
                  </p>
                  <div className="flex items-center justify-between mt-2">
                    {v.channel_name && (
                      <span className="text-xs text-muted-foreground truncate">{v.channel_name}</span>
                    )}
                    <span className="text-xs text-muted-foreground shrink-0 ml-auto">
                      {formatHours(v.hours_after_update)} after
                    </span>
                  </div>
                  {v.in_library && (
                    <span className="mt-1.5 inline-block text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-full">
                      In library
                    </span>
                  )}
                </a>
              ))
            )}
          </div>
        </div>
      )}

      {/* Keyboard shortcuts hint */}
      <div className="px-4 lg:px-6 py-3 border-t border-border flex items-center gap-4 text-[10px] text-muted-foreground">
        <span><kbd className="px-1 py-0.5 rounded border border-border bg-muted font-mono">j</kbd>/<kbd className="px-1 py-0.5 rounded border border-border bg-muted font-mono">k</kbd> navigate</span>
        <span><kbd className="px-1 py-0.5 rounded border border-border bg-muted font-mono">Enter</kbd> select</span>
        <span><kbd className="px-1 py-0.5 rounded border border-border bg-muted font-mono">o</kbd> open link</span>
        <span><kbd className="px-1 py-0.5 rounded border border-border bg-muted font-mono">Esc</kbd> deselect</span>
      </div>
    </div>
  )
}
