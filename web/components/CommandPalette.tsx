'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search, Tv2, Video, Sparkles, Star, Clock, Download, GitBranch,
  Bookmark, Users, Settings, Zap, CalendarClock, Command,
} from 'lucide-react'

const COMMANDS = [
  { href: '/', label: 'Search', icon: Search, keywords: 'home search find' },
  { href: '/channels', label: 'Channels', icon: Tv2, keywords: 'channels youtube discover' },
  { href: '/videos', label: 'Video Library', icon: Video, keywords: 'videos library list' },
  { href: '/collections', label: 'Collections', icon: Bookmark, keywords: 'collections saved bookmarks' },
  { href: '/analysis', label: 'AI Analysis', icon: Sparkles, keywords: 'analysis ai score relevance' },
  { href: '/recommendations', label: 'Recommendations', icon: Star, keywords: 'recommendations suggest' },
  { href: '/ai-pulse', label: 'AI Pulse', icon: Zap, keywords: 'pulse news updates github rss' },
  { href: '/knowledge-graph', label: 'Knowledge Graph', icon: GitBranch, keywords: 'knowledge graph topics' },
  { href: '/watch-history', label: 'Watch History', icon: Clock, keywords: 'history watched' },
  { href: '/export', label: 'Export', icon: Download, keywords: 'export download csv json' },
  { href: '/scheduling', label: 'Scheduling', icon: CalendarClock, keywords: 'scheduling jobs cron monitor' },
  { href: '/teams', label: 'Teams', icon: Users, keywords: 'teams members' },
  { href: '/settings', label: 'Settings', icon: Settings, keywords: 'settings config preferences' },
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const filtered = query
    ? COMMANDS.filter(c =>
        c.label.toLowerCase().includes(query.toLowerCase()) ||
        c.keywords.includes(query.toLowerCase())
      )
    : COMMANDS

  const toggle = useCallback(() => {
    setOpen(prev => {
      if (!prev) {
        setQuery('')
        setSelectedIndex(0)
      }
      return !prev
    })
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'Escape' && open) {
        e.preventDefault()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, toggle])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  function navigate(href: string) {
    setOpen(false)
    router.push(href)
  }

  function onInputKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(i => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(i => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault()
      navigate(filtered[selectedIndex].href)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh]">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setOpen(false)} />

      {/* Palette */}
      <div className="relative w-full max-w-lg mx-4 rounded-xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search className="w-4 h-4 text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search pages..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-border bg-muted text-[10px] text-muted-foreground font-mono">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[300px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No results found.</p>
          ) : (
            filtered.map((cmd, i) => {
              const Icon = cmd.icon
              return (
                <button
                  key={cmd.href}
                  onClick={() => navigate(cmd.href)}
                  onMouseEnter={() => setSelectedIndex(i)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                    i === selectedIndex
                      ? 'bg-primary/10 text-primary'
                      : 'text-foreground hover:bg-muted'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="flex-1 text-left">{cmd.label}</span>
                  {i === selectedIndex && (
                    <span className="text-xs text-muted-foreground">Enter to open</span>
                  )}
                </button>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-border text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Command className="w-3 h-3" />K to toggle
          </span>
          <span>Arrow keys to navigate</span>
        </div>
      </div>
    </div>
  )
}
