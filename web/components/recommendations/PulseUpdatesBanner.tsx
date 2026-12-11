'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Zap, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react'

interface PulseUpdate {
  id: string
  tool_name: string
  title: string
  summary: string | null
  url: string
  published_at: string
  source_type: string
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  const h = Math.floor(ms / 3_600_000)
  if (h < 1) return 'just now'
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}

function isIssueLike(u: PulseUpdate): boolean {
  const t = `${u.title} ${u.summary ?? ''}`.toLowerCase()
  return /\b(bug|issue|broken|error|crash|regression|outage|incident|fail|degrad|vulnerab|cve|security)\b/.test(t)
}

export function PulseUpdatesBanner() {
  const [updates, setUpdates] = useState<PulseUpdate[]>([])
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/pulse?days=7')
      .then(r => r.ok ? r.json() : { updates: [] })
      .then((d: { updates: PulseUpdate[] }) => {
        if (cancelled) return
        setUpdates(d.updates || [])
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [])

  if (loading || updates.length === 0) return null

  const issues = updates.filter(isIssueLike)
  const latest = updates.slice(0, 5)
  const visible = expanded ? updates.slice(0, 15) : latest

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold">AI tool updates (last 7 days)</h2>
          {issues.length > 0 && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              {issues.length} issue{issues.length !== 1 ? 's' : ''}
            </span>
          )}
          <span className="text-xs text-muted-foreground">· {updates.length} total</span>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/ai-pulse" className="text-xs text-muted-foreground hover:text-foreground underline">
            View all
          </Link>
          {updates.length > latest.length && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            >
              {expanded ? <>Less <ChevronUp className="w-3 h-3" /></> : <>More <ChevronDown className="w-3 h-3" /></>}
            </button>
          )}
        </div>
      </div>
      <ul className="divide-y divide-border">
        {visible.map(u => {
          const issue = isIssueLike(u)
          return (
            <li key={u.id} className="px-4 py-2.5 hover:bg-accent/40 transition-colors">
              <a href={u.url} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3">
                <span className={`mt-1 w-1.5 h-1.5 rounded-full flex-none ${issue ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{u.tool_name}</span>
                    <span>·</span>
                    <span>{u.source_type}</span>
                    <span>·</span>
                    <span>{timeAgo(u.published_at)}</span>
                  </div>
                  <p className="text-sm mt-0.5 truncate">{u.title}</p>
                  {u.summary && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{u.summary}</p>
                  )}
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-muted-foreground flex-none mt-1" />
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
