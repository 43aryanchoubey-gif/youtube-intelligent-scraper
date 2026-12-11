'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import Image from 'next/image'
import { Star, ExternalLink, FileText, CheckCircle, AlertTriangle, EyeOff, Eye, Target, Lightbulb, Clock3, Users, Flag, Loader2, Download, Search, LayoutGrid, List, RefreshCw, Plus } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ScoreBadge } from '@/components/videos/ScoreBadge'
import { LevelBadge } from '@/components/videos/LevelBadge'
import { TranscriptViewer } from '@/components/transcripts/TranscriptViewer'
import { PulseUpdatesBanner } from '@/components/recommendations/PulseUpdatesBanner'
import { RefineModal, EMPTY_SETTINGS } from '@/components/recommendations/RefineModal'
import type { RefinementSettings } from '@/components/recommendations/RefineModal'
import { formatDuration, formatViews, parseJsonSafe } from '@/lib/utils'
import type { Video } from '@/lib/db'
import Link from 'next/link'

interface Collection {
  id: string
  name: string
  type: string
  team_id?: string | null
}

interface RecommendationsClientProps {
  initialVideos: Video[]
  topics: Array<{ topic: string; count: number }>
  analysisStale: boolean
  workContext: string
  initialRefinement?: RefinementSettings
}

const WORKFLOW_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'claude-code', label: 'Claude Code' },
  { key: 'agents', label: 'Agents' },
  { key: 'mcp', label: 'MCP' },
  { key: 'automation', label: 'Automation' },
  { key: 'prompting', label: 'Prompting' },
  { key: 'ai-dev', label: 'AI Dev' },
  { key: 'testing', label: 'Testing' },
  { key: 'general', label: 'General' },
] as const

type WorkflowCategory = (typeof WORKFLOW_CATEGORIES)[number]['key']

const STOP_WORDS = new Set(['with', 'that', 'this', 'from', 'have', 'will', 'your', 'been', 'they', 'what', 'when', 'into', 'just', 'more', 'also', 'some', 'than', 'then', 'them', 'their', 'there', 'about', 'which', 'would', 'could', 'should'])

function extractKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s,./\\()\[\]{};:'"!?@#$%^&*+=<>|~-]+/)
    .filter(w => w.length >= 4 && !STOP_WORDS.has(w))
}

function projectMatchScore(video: Video, keywords: string[]): number {
  if (!keywords.length) return 0
  const haystack = [
    video.title,
    video.reasoning,
    video.key_topics,
    video.key_takeaways,
  ].filter(Boolean).join(' ').toLowerCase()
  return keywords.filter(kw => haystack.includes(kw)).length
}

function applyChannelDiversity(videos: Video[], maxPerChannel: number): Video[] {
  const counts = new Map<string, number>()
  return videos.filter(v => {
    const n = counts.get(v.channel_id) || 0
    if (n >= maxPerChannel) return false
    counts.set(v.channel_id, n + 1)
    return true
  })
}

/** Compute a refinement boost/penalty for a video based on goals, roadblocks, and prior knowledge. */
function computeRefinementScore(video: Video, settings: RefinementSettings): number {
  const haystack = [
    video.title,
    video.reasoning,
    video.key_topics,
    video.key_takeaways,
    video.description,
  ].filter(Boolean).join(' ').toLowerCase()

  let boost = 0

  // Goals: each matching goal keyword boosts the score
  for (const goal of settings.goals) {
    const words = goal.toLowerCase().split(/\s+/).filter(w => w.length >= 3)
    const matches = words.filter(w => haystack.includes(w)).length
    if (matches > 0) boost += Math.min(matches * 5, 15)
  }

  // Roadblocks: videos addressing roadblocks get a strong boost
  for (const block of settings.roadblocks) {
    const words = block.toLowerCase().split(/\s+/).filter(w => w.length >= 3)
    const matches = words.filter(w => haystack.includes(w)).length
    if (matches > 0) boost += Math.min(matches * 7, 20)
  }

  // Prior Knowledge: videos covering known topics get demoted
  for (const known of settings.priorKnowledge) {
    const words = known.toLowerCase().split(/\s+/).filter(w => w.length >= 3)
    const matches = words.filter(w => haystack.includes(w)).length
    if (matches >= 2) boost -= Math.min(matches * 4, 15)
  }

  return boost
}

function getWorkflowCategory(video: Video): string {
  const topics = parseJsonSafe<string[]>(video.key_topics, [])
  return topics[0]?.toLowerCase() || 'general'
}

export function RecommendationsClient({ initialVideos, topics, analysisStale, workContext, initialRefinement }: RecommendationsClientProps) {
  // Live video list — auto-refreshes every 5 minutes to show new scraped content
  const [videos, setVideos] = useState<Video[]>(initialVideos)
  const [newVideoCount, setNewVideoCount] = useState(0)

  const [minScore, setMinScore] = useState('0')
  const [level, setLevel] = useState('all')
  const [selectedTopic, setSelectedTopic] = useState('')
  const [workflowCategory, setWorkflowCategory] = useState<WorkflowCategory>('all')
  const [viewMode, setViewMode] = useState<'ranked' | 'learning-path'>('ranked')
  const [transcriptVideo, setTranscriptVideo] = useState<Video | null>(null)
  const [watchedIds, setWatchedIds] = useState<Set<string>>(
    new Set(initialVideos.filter(v => v.watched).map(v => v.id))
  )
  const [hideWatched, setHideWatched] = useState(true)
  const [diversityMode, setDiversityMode] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState<'default' | 'newest' | 'views' | 'duration'>('default')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')

  // Refinement state (goals, roadblocks, prior knowledge, filters)
  const [refinement, setRefinement] = useState<RefinementSettings>(initialRefinement ?? EMPTY_SETTINGS)
  const [refreshKey, setRefreshKey] = useState(0)

  const persistRefinement = useCallback(async (settings: RefinementSettings) => {
    setRefinement(settings)
    try {
      await fetch('/api/settings/refinement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
    } catch { /* silent */ }
  }, [])

  const handleRefineApply = useCallback((settings: RefinementSettings) => {
    persistRefinement(settings)
  }, [persistRefinement])

  const handleRefineApplyAndRefresh = useCallback((settings: RefinementSettings) => {
    persistRefinement(settings)
    setRefreshKey(k => k + 1)
  }, [persistRefinement])

  const [collections, setCollections] = useState<Collection[]>([])
  const [watchLaterIds, setWatchLaterIds] = useState<Set<string>>(new Set())
  const [favIds, setFavIds] = useState<Set<string>>(new Set())
  const [teamWLIds, setTeamWLIds] = useState<Set<string>>(new Set())
  const [teamImpIds, setTeamImpIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    fetch('/api/collections')
      .then(r => r.json())
      .then(async (d: { collections: Collection[] }) => {
        const cols = d.collections || []
        setCollections(cols)
        const fetchIds = (col: Collection | undefined) =>
          col
            ? fetch(`/api/collections/${col.id}/videos`).then(r => r.json()).catch(() => ({ video_ids: [] }))
            : Promise.resolve({ video_ids: [] })
        const wl = cols.find(c => c.type === 'watch_later')
        const fav = cols.find(c => c.type === 'favourites')
        const twl = cols.find(c => c.type === 'team_watch_later')
        const ti = cols.find(c => c.type === 'team_important')
        const [wlRes, favRes, twlRes, tiRes] = await Promise.all([
          fetchIds(wl), fetchIds(fav), fetchIds(twl), fetchIds(ti),
        ])
        setWatchLaterIds(new Set(wlRes.video_ids || []))
        setFavIds(new Set(favRes.video_ids || []))
        setTeamWLIds(new Set(twlRes.video_ids || []))
        setTeamImpIds(new Set(tiRes.video_ids || []))
      })
      .catch(() => {})
  }, [])

  // Auto-refresh video list every 5 minutes to pick up newly scraped and analysed videos
  useEffect(() => {
    const refresh = async () => {
      try {
        const res = await fetch('/api/recommendations?limit=500')
        if (!res.ok) return
        const fresh = await res.json() as Video[]
        if (!Array.isArray(fresh)) return
        setVideos(prev => {
          const prevIds = new Set(prev.map(v => v.id))
          const added = fresh.filter(v => !prevIds.has(v.id)).length
          if (added > 0) setNewVideoCount(n => n + added)
          return fresh
        })
      } catch { /* silent — don't interrupt the user */ }
    }
    const id = setInterval(refresh, 5 * 60 * 1000) // every 5 minutes
    return () => clearInterval(id)
  }, [])

  // Compute topic counts from the actual loaded videos (respecting hideWatched)
  // This replaces the stale DB counts which count all-time rows, not the current video list
  const topicCounts = useMemo(() => {
    const base = hideWatched ? videos.filter(v => !watchedIds.has(v.id)) : videos
    const counts = new Map<string, number>()
    for (const v of base) {
      const topicsArr = parseJsonSafe<string[]>(v.key_topics, [])
      for (const t of topicsArr) {
        if (t) counts.set(t, (counts.get(t) || 0) + 1)
      }
    }
    return counts
  }, [videos, hideWatched, watchedIds])

  const projectKeywords = useMemo(() => extractKeywords(workContext), [workContext])

  const projectMatches = useMemo(() => {
    if (!projectKeywords.length) return new Set<string>()
    return new Set(
      videos
        .filter(v => !watchedIds.has(v.id) && projectMatchScore(v, projectKeywords) >= 2)
        .sort((a, b) => projectMatchScore(b, projectKeywords) - projectMatchScore(a, projectKeywords))
        .slice(0, 10)
        .map(v => v.id)
    )
  }, [videos, projectKeywords, watchedIds])

  const hasRefinement = refinement.goals.length > 0 || refinement.roadblocks.length > 0 || refinement.priorKnowledge.length > 0

  const filtered = useMemo(() => {
    let vids = videos
    if (hideWatched) vids = vids.filter(v => !watchedIds.has(v.id))
    if (parseInt(minScore) > 0) vids = vids.filter(v => (v.score ?? 0) >= parseInt(minScore))
    if (level !== 'all') vids = vids.filter(v => v.estimated_learning_value === level)
    if (selectedTopic) {
      vids = vids.filter(v => {
        const topicsArr = parseJsonSafe<string[]>(v.key_topics, [])
        return topicsArr.some(t => t.toLowerCase().includes(selectedTopic.toLowerCase()))
      })
    }
    if (workflowCategory !== 'all') {
      vids = vids.filter(v => {
        const topicsArr = parseJsonSafe<string[]>(v.key_topics, [])
        return topicsArr.some(t => t.toLowerCase().replace(/\s+/g, '-') === workflowCategory)
      })
    }

    // Refinement filters
    if (refinement.skillLevel) {
      vids = vids.filter(v => v.estimated_learning_value === refinement.skillLevel)
    }
    if (refinement.minDuration > 0) {
      vids = vids.filter(v => (v.duration ?? 0) >= refinement.minDuration)
    }
    if (refinement.maxDuration > 0) {
      vids = vids.filter(v => (v.duration ?? 0) <= refinement.maxDuration)
    }
    if (refinement.minViews > 0) {
      vids = vids.filter(v => (v.views ?? 0) >= refinement.minViews)
    }
    if (refinement.recencyDays > 0) {
      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - refinement.recencyDays)
      const cutoffStr = cutoff.toISOString()
      vids = vids.filter(v => (v.upload_date ?? '') >= cutoffStr)
    }

    // Re-rank by refinement boost if goals/roadblocks/priorKnowledge are set
    if (hasRefinement) {
      vids = vids
        .map(v => ({
          video: v,
          adjustedScore: (v.score ?? 0) + computeRefinementScore(v, refinement),
        }))
        .sort((a, b) => b.adjustedScore - a.adjustedScore)
        .map(item => item.video)
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      vids = vids.filter(v =>
        v.title.toLowerCase().includes(q) ||
        (v.channel_name ?? '').toLowerCase().includes(q) ||
        (v.description ?? '').toLowerCase().includes(q)
      )
    }

    // Sort (only when not already re-ranked by refinement)
    if (sortBy !== 'default' || !hasRefinement) {
      switch (sortBy) {
        case 'newest':
          vids = [...vids].sort((a, b) => (b.upload_date ?? '').localeCompare(a.upload_date ?? ''))
          break
        case 'views':
          vids = [...vids].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
          break
        case 'duration':
          vids = [...vids].sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0))
          break
      }
    }

    if (diversityMode && viewMode === 'ranked') {
      vids = applyChannelDiversity(vids, 5)
    }
    return vids
  }, [videos, hideWatched, watchedIds, minScore, level, selectedTopic, workflowCategory, diversityMode, viewMode, refinement, hasRefinement, refreshKey, searchQuery, sortBy])

  const grouped = useMemo(() => {
    if (viewMode !== 'learning-path') return null
    const g: Record<string, Video[]> = { beginner: [], intermediate: [], advanced: [], other: [] }
    for (const v of filtered) {
      const key = v.estimated_learning_value || 'other'
      if (!g[key]) g[key] = []
      g[key].push(v)
    }
    return g
  }, [filtered, viewMode])

  const handleToggleWatched = async (videoId: string) => {
    const isWatched = watchedIds.has(videoId)
    try {
      const res = await fetch(`/api/watch-history/${videoId}`, {
        method: isWatched ? 'DELETE' : 'POST',
      })
      if (!res.ok) return
      if (isWatched) {
        setWatchedIds(prev => { const s = new Set(prev); s.delete(videoId); return s })
      } else {
        setWatchedIds(prev => new Set([...prev, videoId]))
      }
    } catch {
      // Network error — don't update UI state
    }
  }

  const handleWatchLaterChange = (videoId: string, isNowIn: boolean) => {
    setWatchLaterIds(prev => { const s = new Set(prev); isNowIn ? s.add(videoId) : s.delete(videoId); return s })
  }
  const handleFavouritesChange = (videoId: string, isNowIn: boolean) => {
    setFavIds(prev => { const s = new Set(prev); isNowIn ? s.add(videoId) : s.delete(videoId); return s })
  }
  const handleTeamWatchLaterChange = (videoId: string, isNowIn: boolean) => {
    setTeamWLIds(prev => { const s = new Set(prev); isNowIn ? s.add(videoId) : s.delete(videoId); return s })
  }
  const handleTeamImportantChange = (videoId: string, isNowIn: boolean) => {
    setTeamImpIds(prev => { const s = new Set(prev); isNowIn ? s.add(videoId) : s.delete(videoId); return s })
  }

  const hasActiveFilters = selectedTopic || level !== 'all' || parseInt(minScore) > 0 || workflowCategory !== 'all'

  return (
    <div className="p-6 space-y-5 max-w-7xl">
      {/* AI tool updates & issues (last 7 days) */}
      <PulseUpdatesBanner />

      {/* New videos banner */}
      {newVideoCount > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-800">
          <span className="text-sm font-medium">{newVideoCount} new video{newVideoCount !== 1 ? 's' : ''} added since you loaded this page.</span>
          <button
            onClick={() => setNewVideoCount(0)}
            className="ml-auto text-xs font-medium underline whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Stale analysis banner */}
      {analysisStale && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
          <AlertTriangle className="w-4 h-4 flex-none" />
          <p className="text-sm">Your interests have changed since the last analysis. Scores may not reflect your current workflow focus.</p>
          <Link href="/analysis" className="ml-auto text-xs font-medium underline whitespace-nowrap">
            Re-analyse →
          </Link>
        </div>
      )}

      {/* Header — SGNL-style with topic label + search */}
      <div className="space-y-4">
        <div className="flex items-start justify-between">
          <div>
            {workflowCategory !== 'all' && (
              <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-1">
                {WORKFLOW_CATEGORIES.find(c => c.key === workflowCategory)?.label ?? 'All'}
              </p>
            )}
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">Find Videos</h1>
              <Lightbulb className="w-4 h-4 text-primary" />
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Click any video to add it to your project.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <RefineModal
              settings={refinement}
              onApply={handleRefineApply}
              onApplyAndRefresh={handleRefineApplyAndRefresh}
            />
          </div>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search for a specific topic..."
            className="w-full pl-9 pr-4 py-2.5 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
          />
        </div>

        {/* Controls bar: sort, refresh, layout toggle */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Workflow category chips */}
          <div className="flex flex-wrap gap-1.5">
            {WORKFLOW_CATEGORIES.map(cat => (
              <button
                key={cat.key}
                onClick={() => setWorkflowCategory(cat.key)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  workflowCategory === cat.key
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {/* Sort */}
            <Select value={sortBy} onValueChange={v => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="w-28 h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">Default</SelectItem>
                <SelectItem value="newest">Newest</SelectItem>
                <SelectItem value="views">Most viewed</SelectItem>
                <SelectItem value="duration">Shortest</SelectItem>
              </SelectContent>
            </Select>

            {/* Refresh */}
            <button
              onClick={() => setRefreshKey(k => k + 1)}
              className="h-8 w-8 rounded-md border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              title="Refresh results"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            {/* Layout toggle */}
            <div className="flex items-center gap-0 border border-border rounded-md overflow-hidden">
              <button
                onClick={() => setLayout('grid')}
                className={`h-8 w-8 flex items-center justify-center transition-colors ${layout === 'grid' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                title="Grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setLayout('list')}
                className={`h-8 w-8 flex items-center justify-center transition-colors ${layout === 'list' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                title="List view"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Secondary filters row */}
        <div className="flex flex-wrap items-center gap-2">
          <Select value={minScore} onValueChange={setMinScore}>
            <SelectTrigger className="w-28 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">All scores</SelectItem>
              <SelectItem value="80">Score 80+</SelectItem>
              <SelectItem value="60">Score 60+</SelectItem>
              <SelectItem value="40">Score 40+</SelectItem>
            </SelectContent>
          </Select>

          <Select value={level} onValueChange={setLevel}>
            <SelectTrigger className="w-32 h-7 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All levels</SelectItem>
              <SelectItem value="beginner">Beginner</SelectItem>
              <SelectItem value="intermediate">Intermediate</SelectItem>
              <SelectItem value="advanced">Advanced</SelectItem>
            </SelectContent>
          </Select>

          {topics.some(t => (topicCounts.get(t.topic) ?? 0) > 0) && (
            <Select value={selectedTopic || 'all'} onValueChange={v => setSelectedTopic(v === 'all' ? '' : v)}>
              <SelectTrigger className="w-40 h-7 text-xs">
                <SelectValue placeholder="All topics" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All topics</SelectItem>
                {topics.filter(t => (topicCounts.get(t.topic) ?? 0) > 0).map(t => (
                  <SelectItem key={t.topic} value={t.topic}>
                    {t.topic} ({topicCounts.get(t.topic)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <button
            onClick={() => setHideWatched(v => !v)}
            className={`h-7 px-2.5 rounded-md border text-xs flex items-center gap-1 transition-colors ${
              hideWatched
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-accent'
            }`}
          >
            {hideWatched ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {hideWatched ? 'Hiding watched' : 'Showing watched'}
          </button>

          <button
            onClick={() => setDiversityMode(v => !v)}
            className={`h-7 px-2.5 rounded-md border text-xs transition-colors ${
              diversityMode
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-accent'
            }`}
          >
            {diversityMode ? 'Diverse channels' : 'All channels'}
          </button>

          <div className="ml-auto flex items-center gap-1 border border-border rounded-md overflow-hidden">
            <button
              onClick={() => setViewMode('ranked')}
              className={`px-2.5 py-1 text-xs transition-colors ${viewMode === 'ranked' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Ranked
            </button>
            <button
              onClick={() => setViewMode('learning-path')}
              className={`px-2.5 py-1 text-xs transition-colors ${viewMode === 'learning-path' ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Learning Path
            </button>
          </div>

          {hasActiveFilters && (
            <button
              onClick={() => { setSelectedTopic(''); setLevel('all'); setMinScore('0'); setWorkflowCategory('all'); setSearchQuery('') }}
              className="text-xs px-2.5 py-1 rounded-md border border-border text-muted-foreground hover:bg-accent transition-colors"
            >
              Clear all
            </button>
          )}
        </div>

        {/* Result count */}
        <p className="text-xs text-muted-foreground">
          {hasActiveFilters || searchQuery
            ? <><span className="text-foreground font-medium">{filtered.length}</span> of {videos.filter(v => hideWatched ? !watchedIds.has(v.id) : true).length} videos</>
            : <>{filtered.length} video{filtered.length !== 1 ? 's' : ''} ranked for your workflow</>
          }
        </p>
      </div>

      {/* Project Match section */}
      {viewMode === 'ranked' && layout === 'list' && projectMatches.size > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 pb-1 border-b border-amber-200">
            <Target className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-amber-700">Best for your project</h2>
            <span className="text-xs text-amber-600 opacity-70">{projectMatches.size} matched</span>
            <Link href="/analysis" className="ml-auto text-[10px] text-amber-600 hover:underline">
              Edit context →
            </Link>
          </div>
          <div className="space-y-3">
            {initialVideos
              .filter(v => projectMatches.has(v.id))
              .sort((a, b) => projectMatchScore(b, projectKeywords) - projectMatchScore(a, projectKeywords))
              .map(v => (
                <VideoRow
                  key={v.id}
                  video={v}
                  isWatched={watchedIds.has(v.id)}
                  onOpenTranscript={setTranscriptVideo}
                  onToggleWatched={handleToggleWatched}
                  projectMatch
                  collections={collections}
                  initialInWatchLater={watchLaterIds.has(v.id)}
                  initialInFavourites={favIds.has(v.id)}
                  initialInTeamWatchLater={teamWLIds.has(v.id)}
                  initialInTeamImportant={teamImpIds.has(v.id)}
                  onWatchLaterChange={handleWatchLaterChange}
                  onFavouritesChange={handleFavouritesChange}
                  onTeamWatchLaterChange={handleTeamWatchLaterChange}
                  onTeamImportantChange={handleTeamImportantChange}
                />
              ))}
          </div>
        </div>
      )}

      {/* Video display — grid or list */}
      {viewMode === 'ranked' ? (
        layout === 'grid' ? (
          <VideoGrid
            videos={filtered}
            watchedIds={watchedIds}
            onOpenTranscript={setTranscriptVideo}
            onToggleWatched={handleToggleWatched}
            totalBeforeFilter={initialVideos.length}
            projectMatches={projectMatches}
          />
        ) : (
          <RankedList
            videos={filtered}
            watchedIds={watchedIds}
            onOpenTranscript={setTranscriptVideo}
            onToggleWatched={handleToggleWatched}
            totalBeforeFilter={initialVideos.length}
            collections={collections}
            watchLaterIds={watchLaterIds}
            favIds={favIds}
            teamWLIds={teamWLIds}
            teamImpIds={teamImpIds}
            onWatchLaterChange={handleWatchLaterChange}
            onFavouritesChange={handleFavouritesChange}
            onTeamWatchLaterChange={handleTeamWatchLaterChange}
            onTeamImportantChange={handleTeamImportantChange}
          />
        )
      ) : (
        <LearningPathView
          grouped={grouped!}
          watchedIds={watchedIds}
          onOpenTranscript={setTranscriptVideo}
          onToggleWatched={handleToggleWatched}
          collections={collections}
          watchLaterIds={watchLaterIds}
          favIds={favIds}
          teamWLIds={teamWLIds}
          teamImpIds={teamImpIds}
          onWatchLaterChange={handleWatchLaterChange}
          onFavouritesChange={handleFavouritesChange}
          onTeamWatchLaterChange={handleTeamWatchLaterChange}
          onTeamImportantChange={handleTeamImportantChange}
        />
      )}

      {transcriptVideo && (
        <TranscriptViewer
          video={transcriptVideo}
          onClose={() => setTranscriptVideo(null)}
        />
      )}
    </div>
  )
}

function VideoRow({
  video,
  rank,
  isWatched,
  onOpenTranscript,
  onToggleWatched,
  projectMatch = false,
  collections = [],
  initialInWatchLater = false,
  initialInFavourites = false,
  initialInTeamWatchLater = false,
  initialInTeamImportant = false,
  onWatchLaterChange,
  onFavouritesChange,
  onTeamWatchLaterChange,
  onTeamImportantChange,
}: {
  video: Video
  rank?: number
  isWatched: boolean
  onOpenTranscript: (v: Video) => void
  onToggleWatched: (id: string) => void
  projectMatch?: boolean
  collections?: Collection[]
  initialInWatchLater?: boolean
  initialInFavourites?: boolean
  initialInTeamWatchLater?: boolean
  initialInTeamImportant?: boolean
  onWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onFavouritesChange?: (videoId: string, isNowIn: boolean) => void
  onTeamWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onTeamImportantChange?: (videoId: string, isNowIn: boolean) => void
}) {
  const [inWatchLater, setInWatchLater] = useState(initialInWatchLater)
  const [inFavourites, setInFavourites] = useState(initialInFavourites)
  const [inTeamWatchLater, setInTeamWatchLater] = useState(initialInTeamWatchLater)
  const [inTeamImportant, setInTeamImportant] = useState(initialInTeamImportant)
  const [watchLaterLoading, setWatchLaterLoading] = useState(false)
  const [favouritesLoading, setFavouritesLoading] = useState(false)
  const [teamWatchLaterLoading, setTeamWatchLaterLoading] = useState(false)
  const [teamImportantLoading, setTeamImportantLoading] = useState(false)
  const [fetchingTranscript, setFetchingTranscript] = useState(false)
  const [transcriptFetched, setTranscriptFetched] = useState(false)
  const [transcriptError, setTranscriptError] = useState<string | null>(null)

  const watchLaterCollection = collections.find(c => c.type === 'watch_later')
  const favouritesCollection = collections.find(c => c.type === 'favourites')
  const teamWatchLaterCollection = collections.find(c => c.type === 'team_watch_later')
  const teamImportantCollection = collections.find(c => c.type === 'team_important')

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

  const handleFetchTranscript = async () => {
    setFetchingTranscript(true)
    setTranscriptError(null)
    try {
      const res = await fetch(`/api/transcripts/fetch/${video.id}`, { method: 'POST' })
      if (res.ok) {
        setTranscriptFetched(true)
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

  const topics = parseJsonSafe<string[]>(video.key_topics, [])
  const prereqs = parseJsonSafe<string[]>(video.prerequisites, [])
  const takeaways = parseJsonSafe<string[]>(video.key_takeaways, [])

  const borderClass = isWatched
    ? 'border-green-200 bg-green-50/60'
    : projectMatch
    ? 'border-amber-200 bg-amber-50/40 hover:border-amber-300'
    : 'border-border bg-card hover:border-primary/30'

  // First topic is the workflow category — display the rest as tags
  const categoryTag = topics[0]
  const displayTopics = topics.slice(1, 4)

  return (
    <div className={`flex gap-4 p-4 rounded-lg border transition-colors ${borderClass}`}>
      {/* Rank */}
      {rank !== undefined && (
        <div className="w-8 text-center text-muted-foreground text-sm font-mono flex-none self-start mt-1">
          {rank}
        </div>
      )}

      {/* Thumbnail */}
      {video.thumbnail_url && (
        <div className="relative w-32 h-20 flex-none rounded overflow-hidden bg-muted">
          <Image
            src={video.thumbnail_url}
            alt={video.title}
            fill
            className="object-cover"
            sizes="128px"
          />
          {isWatched && (
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
              <CheckCircle className="w-6 h-6 text-green-400" />
            </div>
          )}
        </div>
      )}

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-foreground line-clamp-2">{video.title}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">{video.channel_name}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-none">
            {projectMatch && (
              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 font-medium">
                <Target className="w-2.5 h-2.5" />
                Project
              </span>
            )}
            <ScoreBadge score={video.score} className="text-sm" />
          </div>
        </div>

        {video.reasoning && (
          <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2">{video.reasoning}</p>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-2">
          <LevelBadge level={video.estimated_learning_value} />
          {categoryTag && (
            <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-medium">{categoryTag}</span>
          )}
          {displayTopics.map(t => (
            <span key={t} className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded">{t}</span>
          ))}
          <span className="text-[10px] text-muted-foreground ml-auto">{formatDuration(video.duration)}</span>
        </div>

        {prereqs.length > 0 && (
          <p className="text-[10px] text-muted-foreground mt-1">
            Prerequisites: {prereqs.slice(0, 2).join(', ')}
          </p>
        )}

        {/* Workflow improvement takeaways */}
        {takeaways.length > 0 && (
          <div className="mt-2 space-y-1">
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground font-medium">
              <Lightbulb className="w-3 h-3 text-amber-500" />
              Improve your workflow:
            </div>
            {takeaways.slice(0, 2).map((t, i) => (
              <p key={i} className="text-[10px] text-muted-foreground pl-4 line-clamp-1">· {t}</p>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 mt-2">
          <button
            onClick={() => onOpenTranscript(video)}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
          >
            <FileText className="w-3 h-3" />
            Transcript
          </button>
          {!transcriptFetched && (
            <button
              onClick={handleFetchTranscript}
              disabled={fetchingTranscript}
              className={`text-xs flex items-center gap-1 disabled:opacity-50 transition-colors ${transcriptError ? 'text-red-500 hover:text-red-600' : 'text-muted-foreground hover:text-blue-500'}`}
              title={transcriptError ?? 'Fetch transcript via GitHub Actions'}
            >
              {fetchingTranscript ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
              {transcriptError ? 'Retry' : 'Fetch'}
            </button>
          )}
          <button
            onClick={() => onToggleWatched(video.id)}
            className={`text-xs flex items-center gap-1 ${isWatched ? 'text-green-600 hover:text-muted-foreground' : 'text-muted-foreground hover:text-green-600'}`}
          >
            <CheckCircle className="w-3 h-3" />
            {isWatched ? 'Watched' : 'Mark watched'}
          </button>

          {/* Watch Later */}
          {watchLaterCollection && (
            <button
              onClick={handleToggleWatchLater}
              disabled={watchLaterLoading}
              className={`text-xs flex items-center gap-1 disabled:opacity-50 transition-colors ${
                inWatchLater ? 'text-blue-500 hover:text-muted-foreground' : 'text-muted-foreground hover:text-blue-500'
              }`}
              title={inWatchLater ? 'Remove from Watch Later' : 'Add to Watch Later'}
            >
              {watchLaterLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Clock3 className="w-3 h-3" />}
            </button>
          )}

          {/* Favourites */}
          {favouritesCollection && (
            <button
              onClick={handleToggleFavourites}
              disabled={favouritesLoading}
              className={`text-xs flex items-center gap-1 disabled:opacity-50 transition-colors ${
                inFavourites ? 'text-amber-500 hover:text-muted-foreground' : 'text-muted-foreground hover:text-amber-500'
              }`}
              title={inFavourites ? 'Remove from Favourites' : 'Add to Favourites'}
            >
              {favouritesLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Star className="w-3 h-3" />}
            </button>
          )}

          {/* Team Watch Later */}
          {teamWatchLaterCollection && (
            <button
              onClick={handleToggleTeamWatchLater}
              disabled={teamWatchLaterLoading}
              className={`text-xs flex items-center gap-1 disabled:opacity-50 transition-colors ${
                inTeamWatchLater ? 'text-sky-500 hover:text-muted-foreground' : 'text-muted-foreground hover:text-sky-500'
              }`}
              title={inTeamWatchLater ? 'Remove from Team Watch Later' : 'Share to Team Watch Later'}
            >
              {teamWatchLaterLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Users className="w-3 h-3" />}
            </button>
          )}

          {/* Team Important */}
          {teamImportantCollection && (
            <button
              onClick={handleToggleTeamImportant}
              disabled={teamImportantLoading}
              className={`text-xs flex items-center gap-1 disabled:opacity-50 transition-colors ${
                inTeamImportant ? 'text-orange-500 hover:text-muted-foreground' : 'text-muted-foreground hover:text-orange-500'
              }`}
              title={inTeamImportant ? 'Remove from Team Important' : 'Mark as Team Important'}
            >
              {teamImportantLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Flag className="w-3 h-3" />}
            </button>
          )}

          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 ml-auto"
          >
            <ExternalLink className="w-3 h-3" />
            Watch
          </a>
        </div>
      </div>
    </div>
  )
}

function RankedList({ videos, watchedIds, onOpenTranscript, onToggleWatched, totalBeforeFilter, collections, watchLaterIds, favIds, teamWLIds, teamImpIds, onWatchLaterChange, onFavouritesChange, onTeamWatchLaterChange, onTeamImportantChange }: {
  videos: Video[]
  watchedIds: Set<string>
  onOpenTranscript: (v: Video) => void
  onToggleWatched: (id: string) => void
  totalBeforeFilter: number
  collections?: Collection[]
  watchLaterIds?: Set<string>
  favIds?: Set<string>
  teamWLIds?: Set<string>
  teamImpIds?: Set<string>
  onWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onFavouritesChange?: (videoId: string, isNowIn: boolean) => void
  onTeamWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onTeamImportantChange?: (videoId: string, isNowIn: boolean) => void
}) {
  if (videos.length === 0) {
    const noData = totalBeforeFilter === 0
    return (
      <div className="text-center py-16">
        <Star className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        {noData ? (
          <>
            <p className="text-sm font-medium text-foreground mb-1">No analysis data yet</p>
            <p className="text-sm text-muted-foreground">Scrape some channels then run AI analysis to see workflow recommendations</p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-foreground mb-1">No videos match these filters</p>
            <p className="text-sm text-muted-foreground">Try relaxing the filters or selecting a different workflow category</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {videos.map((v, i) => (
        <VideoRow
          key={v.id}
          video={v}
          rank={i + 1}
          isWatched={watchedIds.has(v.id)}
          onOpenTranscript={onOpenTranscript}
          onToggleWatched={onToggleWatched}
          collections={collections}
          initialInWatchLater={watchLaterIds?.has(v.id)}
          initialInFavourites={favIds?.has(v.id)}
          initialInTeamWatchLater={teamWLIds?.has(v.id)}
          initialInTeamImportant={teamImpIds?.has(v.id)}
          onWatchLaterChange={onWatchLaterChange}
          onFavouritesChange={onFavouritesChange}
          onTeamWatchLaterChange={onTeamWatchLaterChange}
          onTeamImportantChange={onTeamImportantChange}
        />
      ))}
    </div>
  )
}

/* ─── GRID VIEW (SGNL-style YouTube card grid) ─────────────────────────── */

function VideoGrid({ videos, watchedIds, onOpenTranscript, onToggleWatched, totalBeforeFilter, projectMatches }: {
  videos: Video[]
  watchedIds: Set<string>
  onOpenTranscript: (v: Video) => void
  onToggleWatched: (id: string) => void
  totalBeforeFilter: number
  projectMatches: Set<string>
}) {
  if (videos.length === 0) {
    const noData = totalBeforeFilter === 0
    return (
      <div className="text-center py-16">
        <Star className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
        {noData ? (
          <>
            <p className="text-sm font-medium text-foreground mb-1">No analysis data yet</p>
            <p className="text-sm text-muted-foreground">Scrape some channels then run AI analysis to see workflow recommendations</p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-foreground mb-1">No videos match these filters</p>
            <p className="text-sm text-muted-foreground">Try relaxing the filters or selecting a different workflow category</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {videos.map(v => (
        <VideoGridCard
          key={v.id}
          video={v}
          isWatched={watchedIds.has(v.id)}
          isProjectMatch={projectMatches.has(v.id)}
          onOpenTranscript={onOpenTranscript}
          onToggleWatched={onToggleWatched}
        />
      ))}
    </div>
  )
}

function VideoGridCard({
  video,
  isWatched,
  isProjectMatch,
  onOpenTranscript,
  onToggleWatched,
}: {
  video: Video
  isWatched: boolean
  isProjectMatch: boolean
  onOpenTranscript: (v: Video) => void
  onToggleWatched: (id: string) => void
}) {
  const takeaways = parseJsonSafe<string[]>(video.key_takeaways, [])
  const uploadAge = video.upload_date ? getRelativeTime(video.upload_date) : ''
  const score = video.score ?? 0
  const scorePercent = Math.min(score, 100)

  // Score bar colour
  const barColour = score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-amber-500' : 'bg-red-500'

  return (
    <div className={`group rounded-lg overflow-hidden border transition-colors ${
      isWatched
        ? 'border-green-200/50 opacity-60'
        : isProjectMatch
        ? 'border-amber-300/50 hover:border-amber-400'
        : 'border-border hover:border-primary/40'
    }`}>
      {/* Thumbnail */}
      <a
        href={video.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block relative aspect-video bg-muted overflow-hidden"
      >
        {video.thumbnail_url ? (
          <Image
            src={video.thumbnail_url}
            alt={video.title}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-300"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <ExternalLink className="w-8 h-8" />
          </div>
        )}

        {/* Duration overlay */}
        {video.duration && (
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[11px] font-medium bg-black/80 text-white rounded">
            {formatDuration(video.duration)}
          </span>
        )}

        {/* Watched overlay */}
        {isWatched && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <CheckCircle className="w-8 h-8 text-green-400" />
          </div>
        )}

        {/* Project match badge */}
        {isProjectMatch && !isWatched && (
          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/90 text-white font-medium">
            <Target className="w-2.5 h-2.5" />
            Project
          </span>
        )}
      </a>

      {/* Info */}
      <div className="p-3 space-y-2">
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <h3 className="text-sm font-semibold text-foreground line-clamp-2 leading-snug group-hover:text-primary transition-colors">
            {video.title}
          </h3>
        </a>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>{video.channel_name}</span>
          <span>·</span>
          {video.views != null && <span>{formatViews(video.views)} views</span>}
          {uploadAge && <><span>·</span><span>{uploadAge}</span></>}
        </div>

        {/* Signal score bar — SGNL style */}
        {video.score != null && (
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1 rounded-full bg-muted overflow-hidden">
              <div className={`h-full rounded-full ${barColour} transition-all`} style={{ width: `${scorePercent}%` }} />
            </div>
            <span className={`text-xs font-semibold ${score >= 70 ? 'text-emerald-500' : score >= 40 ? 'text-amber-500' : 'text-red-500'}`}>
              {score}%
            </span>
          </div>
        )}

        {/* Learning outcomes — SGNL style "How to..." bullets */}
        {takeaways.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {takeaways.slice(0, 3).map((t, i) => (
              <p key={i} className="text-[11px] text-muted-foreground leading-tight flex gap-1.5">
                <span className="text-primary mt-0.5 flex-none">·</span>
                <span className="line-clamp-1">{t}</span>
              </p>
            ))}
            {takeaways.length > 3 && (
              <p className="text-[11px] text-muted-foreground/60">+{takeaways.length - 3} more</p>
            )}
          </div>
        )}

        {/* Action row */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            onClick={() => onToggleWatched(video.id)}
            className={`text-[11px] flex items-center gap-1 transition-colors ${isWatched ? 'text-green-600' : 'text-muted-foreground hover:text-green-600'}`}
            title={isWatched ? 'Watched' : 'Mark watched'}
          >
            <CheckCircle className="w-3 h-3" />
          </button>
          <button
            onClick={() => onOpenTranscript(video)}
            className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
            title="View transcript"
          >
            <FileText className="w-3 h-3" />
          </button>
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  )
}

function getRelativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
  if (days === 0) return 'Today'
  if (days === 1) return '1 day ago'
  if (days < 7) return `${days} days ago`
  if (days < 30) {
    const weeks = Math.floor(days / 7)
    return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`
  }
  if (days < 365) {
    const months = Math.floor(days / 30)
    return months === 1 ? '1 month ago' : `${months} months ago`
  }
  const years = Math.floor(days / 365)
  return years === 1 ? '1 year ago' : `${years} years ago`
}

function LearningPathView({ grouped, watchedIds, onOpenTranscript, onToggleWatched, collections, watchLaterIds, favIds, teamWLIds, teamImpIds, onWatchLaterChange, onFavouritesChange, onTeamWatchLaterChange, onTeamImportantChange }: {
  grouped: Record<string, Video[]>
  watchedIds: Set<string>
  onOpenTranscript: (v: Video) => void
  onToggleWatched: (id: string) => void
  collections?: Collection[]
  watchLaterIds?: Set<string>
  favIds?: Set<string>
  teamWLIds?: Set<string>
  teamImpIds?: Set<string>
  onWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onFavouritesChange?: (videoId: string, isNowIn: boolean) => void
  onTeamWatchLaterChange?: (videoId: string, isNowIn: boolean) => void
  onTeamImportantChange?: (videoId: string, isNowIn: boolean) => void
}) {
  const levels = ['beginner', 'intermediate', 'advanced', 'other']
  const levelLabels: Record<string, string> = {
    beginner: 'Beginner — Start Here',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
    other: 'General',
  }
  const levelColours: Record<string, string> = {
    beginner: 'text-blue-600 border-blue-200',
    intermediate: 'text-purple-600 border-purple-200',
    advanced: 'text-orange-600 border-orange-200',
    other: 'text-muted-foreground border-border',
  }

  return (
    <div className="space-y-8">
      {levels.map(level => {
        const vids = grouped[level] || []
        if (!vids.length) return null
        return (
          <div key={level}>
            <div className={`flex items-center gap-3 mb-3 pb-2 border-b ${levelColours[level]}`}>
              <h2 className="text-sm font-semibold">{levelLabels[level]}</h2>
              <span className="text-xs opacity-60">{vids.length} videos</span>
            </div>
            <div className="space-y-3">
              {vids.map(v => (
                <VideoRow
                  key={v.id}
                  video={v}
                  isWatched={watchedIds.has(v.id)}
                  onOpenTranscript={onOpenTranscript}
                  onToggleWatched={onToggleWatched}
                  collections={collections}
                  initialInWatchLater={watchLaterIds?.has(v.id)}
                  initialInFavourites={favIds?.has(v.id)}
                  initialInTeamWatchLater={teamWLIds?.has(v.id)}
                  initialInTeamImportant={teamImpIds?.has(v.id)}
                  onWatchLaterChange={onWatchLaterChange}
                  onFavouritesChange={onFavouritesChange}
                  onTeamWatchLaterChange={onTeamWatchLaterChange}
                  onTeamImportantChange={onTeamImportantChange}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
