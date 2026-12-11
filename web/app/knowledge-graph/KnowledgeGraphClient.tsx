'use client'

import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import Image from 'next/image'
import { Search, Sparkles, GitBranch, ExternalLink, Plus, Loader2, Brain, Network } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { KnowledgeGraphData, TopicNode } from '../api/knowledge-graph/route'
import type { SemanticResult } from '../api/vectors/search/route'

interface Props {
  data: KnowledgeGraphData
  embeddingEnabled: boolean
  embeddingStats: { total: number; embedded: number; pending: number }
}

function topicColour(avgScore: number) {
  if (avgScore >= 75) return 'bg-green-500/15 text-green-400 border-green-500/30 hover:bg-green-500/25'
  if (avgScore >= 50) return 'bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25'
  return 'bg-blue-500/15 text-blue-400 border-blue-500/30 hover:bg-blue-500/25'
}

function topicSize(videoCount: number, max: number): string {
  const ratio = videoCount / Math.max(max, 1)
  if (ratio > 0.6) return 'text-base px-3.5 py-1.5 font-semibold'
  if (ratio > 0.3) return 'text-sm px-3 py-1.5 font-medium'
  return 'text-xs px-2.5 py-1'
}

// ── Force-directed graph ──────────────────────────────────────────────────────

function nodeRadius(videoCount: number, maxCount: number): number {
  const ratio = videoCount / Math.max(maxCount, 1)
  return Math.round(5 + ratio * 24)
}

// Purple → Blue → Green → Grey tiers matching reference
function nodeColor(avgScore: number): { fill: string; stroke: string; text: string } {
  if (avgScore >= 75) return { fill: '#7c3aed', stroke: '#a78bfa', text: '#c4b5fd' }
  if (avgScore >= 55) return { fill: '#1d4ed8', stroke: '#60a5fa', text: '#93c5fd' }
  if (avgScore >= 35) return { fill: '#15803d', stroke: '#4ade80', text: '#86efac' }
  return { fill: '#4b5563', stroke: '#9ca3af', text: '#d1d5db' }
}

function computeLayout(topics: TopicNode[], W: number, H: number) {
  const n = topics.length
  const cx = W / 2
  const cy = H / 2
  const maxCount = topics[0]?.videoCount ?? 1

  // Build bidirectional edge list
  const edgeMap = new Map<string, [number, number]>()
  for (let i = 0; i < n; i++) {
    for (const rel of topics[i].related) {
      const j = topics.findIndex(t => t.name === rel)
      if (j < 0 || j === i) continue
      const k = i < j ? `${i}-${j}` : `${j}-${i}`
      if (!edgeMap.has(k)) edgeMap.set(k, [i, j])
    }
  }
  const edges = Array.from(edgeMap.values())

  // Initial positions: evenly spaced on a circle close to centre
  const pos = topics.map((t, i) => {
    const angle = (i / n) * Math.PI * 2
    const r = nodeRadius(t.videoCount, maxCount)
    const ring = 80 + (i % 5) * 30
    return {
      x: cx + ring * Math.cos(angle),
      y: cy + ring * Math.sin(angle),
      r,
      vx: 0,
      vy: 0,
    }
  })

  // Simulation — 600 iterations with cooling
  for (let iter = 0; iter < 600; iter++) {
    const cool = Math.max(0.008, 1 - iter / 520)

    // Node–node repulsion — prevents overlap
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[j].x - pos[i].x
        const dy = pos[j].y - pos[i].y
        const d2 = Math.max(dx * dx + dy * dy, 1)
        const d = Math.sqrt(d2)
        const minD = pos[i].r + pos[j].r + 14
        const fRepel = 14000 / d2
        const fOverlap = d < minD ? (minD - d) * 2.2 : 0
        const f = fRepel + fOverlap
        const nx = dx / d
        const ny = dy / d
        pos[i].vx -= nx * f
        pos[i].vy -= ny * f
        pos[j].vx += nx * f
        pos[j].vy += ny * f
      }
    }

    // Spring attraction along edges — THIS creates clustering
    for (const [si, ti] of edges) {
      const dx = pos[ti].x - pos[si].x
      const dy = pos[ti].y - pos[si].y
      const d = Math.sqrt(dx * dx + dy * dy) || 1
      const rest = pos[si].r + pos[ti].r + 55
      const f = (d - rest) * 0.04
      const nx = dx / d
      const ny = dy / d
      pos[si].vx += nx * f
      pos[si].vy += ny * f
      pos[ti].vx -= nx * f
      pos[ti].vy -= ny * f
    }

    // Gentle gravity toward centre — keeps graph from drifting off-canvas
    for (const p of pos) {
      p.vx += (cx - p.x) * 0.004
      p.vy += (cy - p.y) * 0.004
    }

    // Apply velocity + damping + canvas clamp
    for (const p of pos) {
      p.x = Math.max(p.r + 8, Math.min(W - p.r - 8, p.x + p.vx * cool))
      p.y = Math.max(p.r + 8, Math.min(H - p.r - 8, p.y + p.vy * cool))
      p.vx *= 0.62
      p.vy *= 0.62
    }
  }

  return { pos, edges }
}

function TopicGraph({ topics, selectedTopic, onSelectTopic }: {
  topics: TopicNode[]
  selectedTopic: TopicNode | null
  onSelectTopic: (t: TopicNode | null) => void
}) {
  const W = 1100, H = 680
  const layout = useMemo(() => computeLayout(topics, W, H), [topics])

  const [positions, setPositions] = useState<{ x: number; y: number }[]>([])
  useEffect(() => {
    setPositions(layout.pos.map(p => ({ x: p.x, y: p.y })))
  }, [layout])

  const [transform, setTransform] = useState({ x: 0, y: 0, k: 1 })

  const drag = useRef<{
    type: 'pan' | 'node'
    nodeIdx?: number
    startClientX: number
    startClientY: number
    origX: number
    origY: number
  } | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault()
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14
    setTransform(t => {
      const k2 = Math.max(0.25, Math.min(6, t.k * factor))
      const ratio = k2 / t.k
      return { x: px - (px - t.x) * ratio, y: py - (py - t.y) * ratio, k: k2 }
    })
  }, [])

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    svg.addEventListener('wheel', handleWheel, { passive: false })
    return () => svg.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  const toWorld = useCallback((cx: number, cy: number) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return { wx: 0, wy: 0 }
    return {
      wx: (cx - rect.left - transform.x) / transform.k,
      wy: (cy - rect.top - transform.y) / transform.k,
    }
  }, [transform])

  const onMouseDownBackground = useCallback((e: React.MouseEvent) => {
    try { if ((e.target as SVGElement).closest?.('.node-group')) return } catch { /* SVG element */ }
    drag.current = {
      type: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: transform.x,
      origY: transform.y,
    }
    e.preventDefault()
  }, [transform])

  const onNodeMouseDown = useCallback((e: React.MouseEvent, idx: number) => {
    e.stopPropagation()
    const { wx, wy } = toWorld(e.clientX, e.clientY)
    drag.current = {
      type: 'node',
      nodeIdx: idx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: wx,
      origY: wy,
    }
    e.preventDefault()
  }, [toWorld])

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!drag.current) return
    if (drag.current.type === 'pan') {
      const dx = e.clientX - drag.current.startClientX
      const dy = e.clientY - drag.current.startClientY
      const { origX, origY } = drag.current
      setTransform(t => ({ ...t, x: origX + dx, y: origY + dy }))
    } else if (drag.current.type === 'node' && drag.current.nodeIdx !== undefined) {
      const { wx, wy } = toWorld(e.clientX, e.clientY)
      const idx = drag.current.nodeIdx
      setPositions(prev => prev.map((p, i) => i === idx ? { x: wx, y: wy } : p))
    }
  }, [toWorld])

  const onMouseUp = useCallback(() => { drag.current = null }, [])

  const selectedIdx = selectedTopic ? topics.findIndex(t => t.name === selectedTopic.name) : -1
  const pos = positions.length === topics.length ? positions : layout.pos

  return (
    <div className="relative rounded-xl overflow-hidden border border-gray-200 bg-white" style={{ height: 520 }}>
      {/* Colour legend */}
      <div className="absolute top-3 left-3 z-10 bg-white/90 rounded-lg border border-gray-100 px-2.5 py-2 space-y-1 shadow-sm">
        {[
          { col: '#7c3aed', label: 'Top tier (75+)' },
          { col: '#1d4ed8', label: 'High (55–74)' },
          { col: '#15803d', label: 'Medium (35–54)' },
          { col: '#4b5563', label: 'Low (<35)' },
        ].map(({ col, label }) => (
          <div key={label} className="flex items-center gap-1.5">
            <div className="w-2.5 h-2.5 rounded-full flex-none" style={{ backgroundColor: col }} />
            <span className="text-[10px] text-gray-500 leading-none">{label}</span>
          </div>
        ))}
      </div>

      {/* Zoom controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1">
        {[
          { label: '+', action: () => setTransform(t => ({ ...t, k: Math.min(6, t.k * 1.3) })) },
          { label: '−', action: () => setTransform(t => ({ ...t, k: Math.max(0.25, t.k / 1.3) })) },
          { label: '⌖', action: () => setTransform({ x: 0, y: 0, k: 1 }) },
        ].map(({ label, action }) => (
          <button key={label} onClick={action}
            className="w-7 h-7 rounded bg-white border border-gray-200 text-gray-500 hover:text-gray-800 text-sm flex items-center justify-center shadow-sm">
            {label}
          </button>
        ))}
      </div>

      <div className="absolute bottom-2 left-3 z-10 text-[10px] text-gray-400 pointer-events-none">
        Scroll to zoom · drag to pan · click a node to inspect
      </div>

      <svg
        ref={svgRef}
        className="w-full h-full"
        style={{ cursor: 'grab' }}
        onMouseDown={onMouseDownBackground}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
      >
        <defs>
          <filter id="node-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="1" stdDeviation="2" floodOpacity="0.15" />
          </filter>
        </defs>

        <g transform={`translate(${transform.x},${transform.y}) scale(${transform.k})`}>

          {/* ── Connection lines — drawn BEFORE nodes so nodes sit on top ── */}
          {layout.edges.map(([i, j], idx) => {
            if (!pos[i] || !pos[j]) return null
            const isHighlighted = selectedIdx >= 0 && (i === selectedIdx || j === selectedIdx)
            const colI = nodeColor(topics[i].avgScore)
            const colJ = nodeColor(topics[j].avgScore)
            // Highlighted: use the selected node's colour; default: soft grey
            const stroke = isHighlighted
              ? (i === selectedIdx ? colI.stroke : colJ.stroke)
              : 'rgba(156,163,175,0.35)'
            return (
              <line key={`e-${idx}`}
                x1={pos[i].x} y1={pos[i].y}
                x2={pos[j].x} y2={pos[j].y}
                stroke={stroke}
                strokeWidth={isHighlighted ? 1.6 : 0.9}
                strokeOpacity={isHighlighted ? 0.8 : 1}
              />
            )
          })}

          {/* ── Nodes — rendered large-last so big nodes sit on top ── */}
          {[...topics.map((t, i) => ({ t, i }))]
            .sort((a, b) => (layout.pos[a.i]?.r ?? 0) - (layout.pos[b.i]?.r ?? 0))
            .map(({ t: topic, i }) => {
              if (!pos[i]) return null
              const r = layout.pos[i]?.r ?? 6
              const isSelected = selectedTopic?.name === topic.name
              const isRelated = !isSelected && (selectedTopic?.related.includes(topic.name) ?? false)
              const isDimmed = selectedIdx >= 0 && !isSelected && !isRelated
              const col = nodeColor(topic.avgScore)
              // Show label for nodes large enough to be meaningful
              const showLabel = r >= 9

              return (
                <g
                  key={topic.name}
                  className="node-group"
                  transform={`translate(${pos[i].x},${pos[i].y})`}
                  style={{ cursor: 'pointer' }}
                  onMouseDown={e => onNodeMouseDown(e, i)}
                  onClick={e => {
                    if (Math.abs(e.clientX - (drag.current?.startClientX ?? e.clientX)) < 4)
                      onSelectTopic(isSelected ? null : topic)
                  }}
                >
                  {/* Selection glow ring */}
                  {isSelected && (
                    <circle r={r + 6} fill="none" stroke={col.stroke} strokeWidth={2.5} strokeOpacity={0.55} />
                  )}
                  {/* Related dashed ring */}
                  {isRelated && (
                    <circle r={r + 4} fill="none" stroke={col.stroke} strokeWidth={1.5} strokeOpacity={0.45} strokeDasharray="3 2" />
                  )}

                  {/* Node circle */}
                  <circle
                    r={r}
                    fill={col.fill}
                    fillOpacity={isDimmed ? 0.25 : isSelected ? 1 : 0.85}
                    stroke={isSelected ? col.stroke : 'rgba(255,255,255,0.5)'}
                    strokeWidth={isSelected ? 2 : 1}
                    filter={r >= 12 ? 'url(#node-shadow)' : undefined}
                  />

                  {/* Video count inside larger nodes */}
                  {r >= 14 && (
                    <text textAnchor="middle" dominantBaseline="middle"
                      fontSize={Math.max(7, Math.min(11, r * 0.5))}
                      fill="rgba(255,255,255,0.9)" fontWeight={600}
                      style={{ userSelect: 'none', pointerEvents: 'none' }}>
                      {topic.videoCount}
                    </text>
                  )}

                  {/* Label below node — only for nodes large enough to matter */}
                  {showLabel && (
                    <>
                      <rect
                        x={-(topic.name.length * 3.3 + 6) / 2}
                        y={r + 3}
                        width={topic.name.length * 3.3 + 6}
                        height={13}
                        rx={2}
                        fill="rgba(255,255,255,0.88)"
                      />
                      <text
                        textAnchor="middle"
                        y={r + 12.5}
                        fontSize={isSelected ? 11 : 9.5}
                        fontWeight={isSelected ? 700 : 500}
                        fill={isDimmed ? '#9ca3af' : '#1f2937'}
                        style={{ userSelect: 'none', pointerEvents: 'none', fontFamily: 'system-ui,sans-serif' }}
                      >
                        {topic.name}
                      </text>
                    </>
                  )}

                  <title>{topic.name} · {topic.videoCount} videos · avg score {topic.avgScore}</title>
                </g>
              )
            })}
        </g>
      </svg>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function KnowledgeGraphClient({ data, embeddingEnabled, embeddingStats }: Props) {
  const [selectedTopic, setSelectedTopic] = useState<TopicNode | null>(null)
  const [viewMode, setViewMode] = useState<'graph' | 'cloud'>('graph')
  const [semanticQuery, setSemanticQuery] = useState('')
  const [semanticResults, setSemanticResults] = useState<SemanticResult[]>([])
  const [semanticLoading, setSemanticLoading] = useState(false)
  const [embedding, setEmbedding] = useState(false)
  const [embedStats, setEmbedStats] = useState(embeddingStats)

  const maxCount = data.topics[0]?.videoCount ?? 1

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!semanticQuery.trim()) return
    setSemanticLoading(true)
    setSemanticResults([])
    try {
      const res = await fetch(`/api/vectors/search?q=${encodeURIComponent(semanticQuery)}`)
      const d = await res.json() as { results?: SemanticResult[] }
      setSemanticResults(d.results || [])
    } finally {
      setSemanticLoading(false)
    }
  }

  const handleEmbed = async () => {
    setEmbedding(true)
    try {
      await fetch('/api/vectors/embed', { method: 'POST' })
      const res = await fetch('/api/vectors/embed')
      const d = await res.json() as typeof embeddingStats
      setEmbedStats(d)
    } finally {
      setEmbedding(false)
    }
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <GitBranch className="w-6 h-6 text-primary" />
            Knowledge Graph
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Topic clusters from {data.totalAnalysed} analysed videos · node size = topic volume · colour = relevance score
          </p>
        </div>

        {embeddingEnabled ? (
          <div className="text-right">
            <p className="text-xs text-muted-foreground">{embedStats.embedded}/{embedStats.total} videos embedded</p>
            {embedStats.pending > 0 && (
              <button onClick={handleEmbed} disabled={embedding}
                className="mt-1 flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 transition-colors disabled:opacity-50">
                {embedding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />}
                Embed {embedStats.pending} videos
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs text-muted-foreground border border-border rounded-md px-3 py-1.5">
            Add <code className="text-primary">OPENAI_API_KEY</code> to enable semantic search
          </div>
        )}
      </div>

      {/* Semantic Search */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
          <Brain className="w-3.5 h-3.5" /> Semantic Search
          {!embeddingEnabled && <span className="text-amber-500">(requires OpenAI API key)</span>}
        </p>
        <form onSubmit={handleSemanticSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <input type="text" value={semanticQuery} onChange={e => setSemanticQuery(e.target.value)}
              placeholder={embeddingEnabled ? 'Search by meaning, not just keywords…' : 'Configure OPENAI_API_KEY to enable'}
              disabled={!embeddingEnabled}
              className="w-full pl-9 pr-4 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {semanticLoading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground animate-spin" />}
          </div>
          <button type="submit" disabled={!embeddingEnabled || semanticLoading}
            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50">
            Search
          </button>
        </form>
        {semanticResults.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {semanticResults.map(r => <SemanticCard key={r.video_id} result={r} />)}
          </div>
        )}
      </div>

      {/* Graph + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-border bg-card p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              {viewMode === 'graph'
                ? <><Network className="w-4 h-4 text-primary" /> Topic Network</>
                : <><Sparkles className="w-4 h-4 text-amber-500" /> Topic Cloud</>}
              <span className="text-muted-foreground font-normal">({data.topics.length} topics)</span>
            </h2>
            <div className="flex items-center border border-border rounded-md overflow-hidden text-xs">
              {(['graph', 'cloud'] as const).map(m => (
                <button key={m} onClick={() => setViewMode(m)}
                  className={cn('px-3 py-1.5 capitalize transition-colors',
                    viewMode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                  {m === 'graph' ? 'Network' : 'Cloud'}
                </button>
              ))}
            </div>
          </div>

          {data.topics.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <GitBranch className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No topics yet — run AI analysis first</p>
            </div>
          ) : viewMode === 'graph' ? (
            <TopicGraph topics={data.topics} selectedTopic={selectedTopic} onSelectTopic={setSelectedTopic} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.topics.map(topic => (
                <button key={topic.name}
                  onClick={() => setSelectedTopic(selectedTopic?.name === topic.name ? null : topic)}
                  className={cn('rounded-full border transition-colors',
                    topicSize(topic.videoCount, maxCount),
                    topicColour(topic.avgScore),
                    selectedTopic?.name === topic.name && 'ring-2 ring-primary ring-offset-1 ring-offset-card')}>
                  {topic.name}
                  <span className="ml-1.5 opacity-60 text-[10px]">{topic.videoCount}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Detail panel */}
        <div className="rounded-lg border border-border bg-card p-5 space-y-4">
          {selectedTopic ? (
            <>
              <div>
                <h3 className="font-semibold text-foreground">{selectedTopic.name}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {selectedTopic.videoCount} videos · avg score {selectedTopic.avgScore}
                </p>
              </div>
              {selectedTopic.related.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Related topics</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTopic.related.map(r => (
                      <button key={r}
                        onClick={() => { const f = data.topics.find(t => t.name === r); if (f) setSelectedTopic(f) }}
                        className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-transparent hover:border-border hover:text-foreground transition-colors">
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Top videos</p>
                <div className="space-y-2">
                  {selectedTopic.videos.map(v => (
                    <a key={v.id} href={v.url} target="_blank" rel="noopener noreferrer"
                      className="flex gap-2 group hover:bg-accent rounded-md p-1.5 -mx-1.5 transition-colors">
                      {v.thumbnail_url && (
                        <div className="relative w-16 h-10 flex-none rounded overflow-hidden bg-muted">
                          <Image src={v.thumbnail_url} alt={v.title} fill className="object-cover" sizes="64px" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground line-clamp-2 leading-tight">{v.title}</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">Score: {v.score}</p>
                      </div>
                      <ExternalLink className="w-3 h-3 text-muted-foreground flex-none mt-0.5 opacity-0 group-hover:opacity-100" />
                    </a>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full min-h-[200px] text-muted-foreground">
              <Network className="w-8 h-8 mb-2 opacity-30" />
              <p className="text-sm text-center">Click a node to see related videos and connections</p>
            </div>
          )}
        </div>
      </div>

      {data.suggestedTags.length > 0 && (
        <div className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground mb-1 flex items-center gap-2">
            <Plus className="w-4 h-4 text-green-500" />
            Suggested Interest Tags
          </h2>
          <p className="text-xs text-muted-foreground mb-3">
            High-scoring topics from your library not in your current interests
          </p>
          <div className="flex flex-wrap gap-2">
            {data.suggestedTags.map(tag => (
              <div key={tag} className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-green-500/30 bg-green-500/10 text-green-400 text-xs">
                <Plus className="w-3 h-3" />{tag}
              </div>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground mt-3">
            Add these in <a href="/analysis" className="text-primary hover:underline">AI Analysis → Interests</a> to improve recommendations
          </p>
        </div>
      )}
    </div>
  )
}

function SemanticCard({ result }: { result: SemanticResult }) {
  return (
    <a href={result.url} target="_blank" rel="noopener noreferrer"
      className="flex gap-2.5 rounded-lg border border-border bg-background hover:border-primary/40 transition-colors p-2.5 group">
      {result.thumbnail_url && (
        <div className="relative w-14 h-9 flex-none rounded overflow-hidden bg-muted">
          <Image src={result.thumbnail_url} alt={result.title} fill className="object-cover" sizes="56px" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground line-clamp-2 leading-snug">{result.title}</p>
        <div className="flex items-center gap-2 mt-1">
          <span className="text-[10px] text-muted-foreground truncate">{result.channel_name}</span>
          <span className="text-[10px] text-blue-400 ml-auto flex-none">{Math.round(result.similarity * 100)}% match</span>
        </div>
      </div>
    </a>
  )
}
