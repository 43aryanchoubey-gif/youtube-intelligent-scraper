'use client'

import { useState, useEffect } from 'react'
import {
  Clock, RefreshCw, Play, CheckCircle2, XCircle, AlertTriangle,
  Github, Rss, MessageCircle, Database, Youtube, Loader2,
  ChevronDown, ChevronUp, Gauge, Timer, ToggleLeft, ToggleRight,
  Activity, Circle,
} from 'lucide-react'

interface Job {
  id: string
  name: string
  description: string
  schedule: string
  scheduleCron: string
  lastRun: string | null
  isRunning: boolean
  lastSummary: string | null
  lastError: string | null
}

interface Source {
  id: string
  tool_name: string
  source_type: string
  source_url: string
  enabled: boolean
  last_fetched_at: string | null
}

interface Channel {
  id: string
  name: string
  last_scraped: string | null
}

interface RunEntry {
  id: string
  job_id: string
  started_at: string
  finished_at: string | null
  duration_ms: number | null
  status: 'running' | 'success' | 'error'
  items_processed: number
  error_message: string | null
  metadata: Record<string, unknown> | null
}

interface Quota {
  used: number
  limit: number
  resetsAt: string
}

interface TrendDay {
  date: string
  github: number
  rss: number
  reddit: number
}

interface GitHubQuota {
  used: number
  limit: number
  period: string
}

interface SuccessRate {
  total: number
  success: number
  rate: number
  lastSuccess: string | null
}

interface SchedulingData {
  jobs: Job[]
  stats: {
    totalUpdates: number
    totalMatches: number
    typeCounts: Record<string, number>
  }
  sources: Source[]
  channels: Channel[]
  runHistory: RunEntry[]
  quota: Quota
  githubQuota?: GitHubQuota
  successRates?: Record<string, SuccessRate>
  trend: TrendDay[]
}

function timeAgo(dateStr: string | null): string {
  if (!dateStr) return 'Never'
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  return `${days}d ago`
}

function timeUntil(dateStr: string): string {
  const diff = new Date(dateStr).getTime() - Date.now()
  if (diff <= 0) return 'Now'
  const hours = Math.floor(diff / 3_600_000)
  const mins = Math.floor((diff % 3_600_000) / 60_000)
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

function formatDuration(ms: number | null): string {
  if (ms === null) return '—'
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.floor((ms % 60_000) / 1000)}s`
}

function StatusBadge({ status, lastRun, schedule }: { status: 'running' | 'healthy' | 'stale' | 'error' | 'not-run'; lastRun: string | null; schedule: string }) {
  const configs = {
    running: { bg: 'bg-blue-500/10 text-blue-400 border-blue-500/20', icon: Loader2, label: 'Running', spin: true },
    healthy: { bg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20', icon: CheckCircle2, label: 'Healthy', spin: false },
    stale: { bg: 'bg-amber-500/10 text-amber-400 border-amber-500/20', icon: AlertTriangle, label: 'Stale', spin: false },
    error: { bg: 'bg-red-500/10 text-red-400 border-red-500/20', icon: XCircle, label: 'Error', spin: false },
    'not-run': { bg: 'bg-neutral-500/10 text-neutral-400 border-neutral-500/20', icon: AlertTriangle, label: 'Not run', spin: false },
  }
  const c = configs[status]
  const Icon = c.icon
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${c.bg}`}>
      <Icon className={`w-3 h-3 ${c.spin ? 'animate-spin' : ''}`} /> {c.label}
    </span>
  )
}

function getJobStatus(job: Job): 'running' | 'healthy' | 'stale' | 'error' | 'not-run' {
  if (job.isRunning) return 'running'
  if (job.lastError) return 'error'
  if (!job.lastRun) return 'not-run'
  const diff = Date.now() - new Date(job.lastRun).getTime()
  const staleThreshold = job.schedule.includes('6 hours') ? 8 * 3_600_000 : 30 * 60_000
  return diff > staleThreshold ? 'stale' : 'healthy'
}

function QuotaBar({ quota }: { quota: Quota }) {
  const pct = Math.min(100, (quota.used / quota.limit) * 100)
  const barColour = pct > 80 ? 'bg-red-500' : pct > 50 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Gauge className="w-4 h-4" />
          YouTube API Quota
        </div>
        <span suppressHydrationWarning className="text-xs text-muted-foreground">
          Resets in {timeUntil(quota.resetsAt)}
        </span>
      </div>
      <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColour}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="flex justify-between mt-1.5 text-xs text-muted-foreground">
        <span>{quota.used.toLocaleString()} units used</span>
        <span>{quota.limit.toLocaleString()} limit</span>
      </div>
    </div>
  )
}

function GitHubQuotaBar({ githubQuota }: { githubQuota: GitHubQuota }) {
  const pct = Math.min(100, (githubQuota.used / githubQuota.limit) * 100)
  const barColour = pct > 80 ? 'bg-red-500' : pct > 50 ? 'bg-amber-500' : 'bg-emerald-500'
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Github className="w-4 h-4" />
          GitHub API Quota (Personal PAT)
        </div>
        <span className="text-xs text-muted-foreground">{githubQuota.period}</span>
      </div>
      <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColour}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="flex justify-between mt-1.5 text-xs text-muted-foreground">
        <span>{githubQuota.used.toLocaleString()} requests today</span>
        <span>{githubQuota.limit.toLocaleString()} / hr limit</span>
      </div>
    </div>
  )
}

const SOURCE_ICONS: Record<string, typeof Github> = { github: Github, rss: Rss, reddit: MessageCircle }
const JOB_LABELS: Record<string, string> = { 'pulse-fetch': 'Pulse Fetch', 'pulse-match': 'YouTube Match', pipeline: 'Pipeline' }

export function SchedulingClient() {
  const [data, setData] = useState<SchedulingData | null>(null)
  const [loading, setLoading] = useState(true)
  const [triggering, setTriggering] = useState<string | null>(null)
  const [sourcesExpanded, setSourcesExpanded] = useState(false)
  const [channelsExpanded, setChannelsExpanded] = useState(false)
  const [historyExpanded, setHistoryExpanded] = useState(true)
  const [togglingSource, setTogglingSource] = useState<string | null>(null)

  async function fetchData() {
    try {
      const res = await fetch('/api/scheduling')
      if (res.ok) setData(await res.json())
    } catch { /* silent */ }
    setLoading(false)
  }

  useEffect(() => {
    fetchData()
    const interval = setInterval(fetchData, 30_000)
    return () => clearInterval(interval)
  }, [])

  async function triggerJob(jobId: string) {
    setTriggering(jobId)
    try {
      if (jobId === 'pulse-fetch') await fetch('/api/pulse/fetch', { method: 'POST' })
      else if (jobId === 'pulse-match') await fetch('/api/pulse/match', { method: 'POST' })
      await new Promise(r => setTimeout(r, 2000))
      await fetchData()
    } catch { /* silent */ }
    setTriggering(null)
  }

  async function toggleSource(id: string, enabled: boolean) {
    setTogglingSource(id)
    try {
      await fetch('/api/scheduling/sources', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, enabled }),
      })
      await fetchData()
    } catch { /* silent */ }
    setTogglingSource(null)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        <XCircle className="w-8 h-8 mx-auto mb-3 opacity-30" />
        <p>Failed to load scheduling data.</p>
      </div>
    )
  }

  const { jobs, stats, sources, channels, runHistory, quota, githubQuota, successRates, trend } = data

  // Count healthy/stale/error sources
  const now = Date.now()
  const sourceHealth = { healthy: 0, stale: 0, disabled: 0 }
  for (const s of sources) {
    if (!s.enabled) { sourceHealth.disabled++; continue }
    if (!s.last_fetched_at || now - new Date(s.last_fetched_at).getTime() > 3_600_000) sourceHealth.stale++
    else sourceHealth.healthy++
  }

  return (
    <div className="space-y-6">
      {/* Stats overview */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatCard label="Total Updates" value={stats.totalUpdates} icon={Database} />
        <StatCard label="YouTube Matches" value={stats.totalMatches} icon={Youtube} />
        <StatCard label="GitHub" value={stats.typeCounts.github || 0} icon={Github} />
        <StatCard label="RSS" value={stats.typeCounts.rss || 0} icon={Rss} />
        <StatCard label="Sources Active" value={sourceHealth.healthy} icon={Activity} subtitle={sourceHealth.stale > 0 ? `${sourceHealth.stale} stale` : undefined} />
      </div>

      {/* API Quotas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <QuotaBar quota={quota} />
        {githubQuota && <GitHubQuotaBar githubQuota={githubQuota} />}
      </div>

      {/* Trend chart */}
      {trend.length > 0 && <TrendChart data={trend} />}

      {/* Job cards */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-foreground">Scheduled Jobs</h2>
        <div className="grid gap-4">
          {jobs.map(job => {
            const status = getJobStatus(job)
            return (
              <div key={job.id} className="rounded-lg border border-border bg-card p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="font-semibold text-foreground">{job.name}</h3>
                      <StatusBadge status={status} lastRun={job.lastRun} schedule={job.schedule} />
                    </div>
                    <p className="text-sm text-muted-foreground">{job.description}</p>
                    <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground flex-wrap">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {job.schedule}
                      </span>
                      <span suppressHydrationWarning className="flex items-center gap-1">
                        <RefreshCw className="w-3 h-3" /> Last: {timeAgo(job.lastRun)}
                      </span>
                      {successRates?.[job.id] && (() => {
                        const sr = successRates[job.id]
                        const colour = sr.rate >= 90 ? 'text-emerald-600' : sr.rate >= 70 ? 'text-amber-600' : 'text-red-600'
                        return (
                          <span className={`flex items-center gap-1 ${colour}`}>
                            <Activity className="w-3 h-3" /> 7d: {sr.rate}% ({sr.success}/{sr.total})
                          </span>
                        )
                      })()}
                      {job.lastRun && (() => {
                        const lastRuns = runHistory.filter(r => r.job_id === job.id)
                        const avgDuration = lastRuns.length ? Math.round(lastRuns.reduce((sum, r) => sum + (r.duration_ms || 0), 0) / lastRuns.length) : null
                        return avgDuration ? (
                          <span className="flex items-center gap-1">
                            <Timer className="w-3 h-3" /> Avg: {formatDuration(avgDuration)}
                          </span>
                        ) : null
                      })()}
                    </div>
                    {job.lastSummary && (() => {
                      try {
                        const s = JSON.parse(job.lastSummary)
                        return (
                          <div className="flex gap-4 mt-2 text-xs">
                            {s.scraped != null && <span className="text-muted-foreground">Scraped: <span className="text-foreground font-medium">{s.scraped}</span></span>}
                            {s.transcripts != null && <span className="text-muted-foreground">Transcripts: <span className="text-foreground font-medium">{s.transcripts}</span></span>}
                            {s.analysed != null && <span className="text-muted-foreground">Analysed: <span className="text-foreground font-medium">{s.analysed}</span></span>}
                          </div>
                        )
                      } catch { return null }
                    })()}
                    {job.lastError && (
                      <p className="mt-2 text-xs text-red-400 bg-red-500/5 rounded px-2 py-1 border border-red-500/10">
                        {job.lastError}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => triggerJob(job.id)}
                    disabled={triggering === job.id || job.isRunning || job.id === 'pipeline'}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-border hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    {triggering === job.id
                      ? <><Loader2 className="w-3 h-3 animate-spin" /> Running...</>
                      : <><Play className="w-3 h-3" /> Trigger</>}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Run history */}
      <div>
        <button
          onClick={() => setHistoryExpanded(!historyExpanded)}
          className="flex items-center gap-2 text-lg font-semibold text-foreground hover:text-primary transition-colors"
        >
          Activity Log ({runHistory.length})
          {historyExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {historyExpanded && runHistory.length > 0 && (
          <div className="mt-3 space-y-2">
            {runHistory.slice(0, 20).map(run => (
              <div key={run.id} className="flex items-center gap-3 px-4 py-2.5 rounded-lg border border-border/50 bg-card/50 text-sm">
                <Circle className={`w-2 h-2 shrink-0 fill-current ${
                  run.status === 'success' ? 'text-emerald-400' : run.status === 'error' ? 'text-red-400' : 'text-blue-400'
                }`} />
                <span className="font-medium text-foreground min-w-[100px]">
                  {JOB_LABELS[run.job_id] || run.job_id}
                </span>
                <span suppressHydrationWarning className="text-muted-foreground text-xs">{timeAgo(run.started_at)}</span>
                {run.duration_ms != null && (
                  <span className="text-muted-foreground text-xs flex items-center gap-1">
                    <Timer className="w-3 h-3" /> {formatDuration(run.duration_ms)}
                  </span>
                )}
                {run.items_processed > 0 && (
                  <span className="text-xs text-foreground">{run.items_processed} items</span>
                )}
                {run.error_message && (
                  <span className="text-xs text-red-400 truncate max-w-[300px]" title={run.error_message}>
                    {run.error_message.slice(0, 80)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {historyExpanded && runHistory.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No runs recorded yet. Jobs will start logging after the next execution.</p>
        )}
      </div>

      {/* Pulse sources with toggles */}
      <div>
        <button
          onClick={() => setSourcesExpanded(!sourcesExpanded)}
          className="flex items-center gap-2 text-lg font-semibold text-foreground hover:text-primary transition-colors"
        >
          Pulse Sources ({sources.length})
          <span className="text-xs font-normal text-muted-foreground ml-1">
            {sourceHealth.healthy} active, {sourceHealth.stale} stale, {sourceHealth.disabled} disabled
          </span>
          {sourcesExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {sourcesExpanded && (
          <div className="mt-3 rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Source</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Type</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground hidden lg:table-cell">URL</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Last Fetched</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Health</th>
                  <th className="text-center px-4 py-2 font-medium text-muted-foreground">Enabled</th>
                </tr>
              </thead>
              <tbody>
                {sources.map(source => {
                  const Icon = SOURCE_ICONS[source.source_type] || Rss
                  const isStale = source.enabled && (!source.last_fetched_at || now - new Date(source.last_fetched_at).getTime() > 3_600_000)
                  return (
                    <tr key={source.id} className="border-b border-border/50 last:border-0">
                      <td className="px-4 py-2 font-medium text-foreground">{source.tool_name}</td>
                      <td className="px-4 py-2">
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Icon className="w-3 h-3" /> {source.source_type}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground truncate max-w-[300px] hidden lg:table-cell">
                        {source.source_url.replace(/^https?:\/\//, '').slice(0, 55)}
                      </td>
                      <td suppressHydrationWarning className="px-4 py-2 text-muted-foreground">{timeAgo(source.last_fetched_at)}</td>
                      <td className="px-4 py-2">
                        {!source.enabled
                          ? <span className="text-neutral-500 text-xs">Disabled</span>
                          : isStale
                            ? <span className="text-amber-400 text-xs flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Stale</span>
                            : <span className="text-emerald-400 text-xs flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> OK</span>}
                      </td>
                      <td className="px-4 py-2 text-center">
                        <button
                          onClick={() => toggleSource(source.id, !source.enabled)}
                          disabled={togglingSource === source.id}
                          className="inline-flex items-center transition-colors disabled:opacity-40"
                          title={source.enabled ? 'Disable source' : 'Enable source'}
                        >
                          {togglingSource === source.id
                            ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            : source.enabled
                              ? <ToggleRight className="w-5 h-5 text-emerald-400" />
                              : <ToggleLeft className="w-5 h-5 text-neutral-500" />}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Channel scraping status */}
      <div>
        <button
          onClick={() => setChannelsExpanded(!channelsExpanded)}
          className="flex items-center gap-2 text-lg font-semibold text-foreground hover:text-primary transition-colors"
        >
          Channel Scraping ({channels.length})
          {channelsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {channelsExpanded && channels.length > 0 && (
          <div className="mt-3 rounded-lg border border-border overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Channel</th>
                  <th className="text-left px-4 py-2 font-medium text-muted-foreground">Last Scraped</th>
                </tr>
              </thead>
              <tbody>
                {channels.map(ch => (
                  <tr key={ch.id} className="border-b border-border/50 last:border-0">
                    <td className="px-4 py-2 font-medium text-foreground">{ch.name}</td>
                    <td suppressHydrationWarning className="px-4 py-2 text-muted-foreground">{timeAgo(ch.last_scraped)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {channelsExpanded && channels.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No channels added yet.</p>
        )}
      </div>
    </div>
  )
}

function TrendChart({ data }: { data: TrendDay[] }) {
  const maxTotal = Math.max(1, ...data.map(d => d.github + d.rss + d.reddit))

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
          <Activity className="w-4 h-4" />
          Updates per day — last 14 days
        </h3>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-emerald-500 inline-block" /> GitHub</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-500 inline-block" /> RSS</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-red-400 inline-block" /> Reddit</span>
        </div>
      </div>
      <div className="flex items-end gap-1 h-28">
        {data.map(day => {
          const total = day.github + day.rss + day.reddit
          const pct = (total / maxTotal) * 100
          const ghPct = total ? (day.github / total) * 100 : 0
          const rssPct = total ? (day.rss / total) * 100 : 0
          const rdPct = total ? (day.reddit / total) * 100 : 0
          const label = new Date(day.date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

          return (
            <div key={day.date} className="flex-1 flex flex-col items-center gap-1 group" title={`${label}: ${total} updates (${day.github} GH, ${day.rss} RSS, ${day.reddit} Reddit)`}>
              <span className="text-[9px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">{total}</span>
              <div className="w-full rounded-sm overflow-hidden flex flex-col-reverse" style={{ height: `${Math.max(2, pct)}%` }}>
                {day.github > 0 && <div className="bg-emerald-500" style={{ height: `${ghPct}%` }} />}
                {day.rss > 0 && <div className="bg-blue-500" style={{ height: `${rssPct}%` }} />}
                {day.reddit > 0 && <div className="bg-red-400" style={{ height: `${rdPct}%` }} />}
              </div>
              <span className="text-[8px] text-muted-foreground leading-none">{label.split(' ')[0]}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function StatCard({ label, value, icon: Icon, subtitle }: { label: string; value: number; icon: typeof Database; subtitle?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-muted-foreground mb-1">
        <Icon className="w-4 h-4" />
        <span className="text-xs">{label}</span>
      </div>
      <p className="text-2xl font-semibold text-foreground">{value.toLocaleString()}</p>
      {subtitle && <p className="text-xs text-amber-400 mt-0.5">{subtitle}</p>}
    </div>
  )
}
