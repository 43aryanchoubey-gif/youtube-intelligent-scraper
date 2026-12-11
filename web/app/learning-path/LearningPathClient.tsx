'use client'

import { useState } from 'react'
import { BookOpen, Clock, ChevronRight, ExternalLink, Loader2, Play, ArrowRight, ListOrdered } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { LearningPlan, LearningPathVideo } from '@/lib/learning-path'

interface Props {
  initialPlan: LearningPlan | null
}

export function LearningPathClient({ initialPlan }: Props) {
  const [plan, setPlan] = useState<LearningPlan | null>(initialPlan)
  const [generating, setGenerating] = useState(false)

  const regenerate = async () => {
    setGenerating(true)
    try {
      const res = await fetch('/api/pipeline/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skipScrape: true, skipTranscripts: true, skipAnalyze: true }),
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
            const event = JSON.parse(line)
            if (event.type === 'done') {
              const r = await fetch('/api/learning-path')
              const { plan: newPlan } = await r.json()
              if (newPlan) setPlan(newPlan)
            }
          } catch {}
        }
      }
    } finally {
      setGenerating(false)
    }
  }

  const formatMins = (mins: number) => {
    if (mins < 60) return `${mins}m`
    return `${Math.floor(mins / 60)}h ${mins % 60}m`
  }

  const weekColours = [
    'border-blue-500/30 bg-blue-500/5',
    'border-purple-500/30 bg-purple-500/5',
    'border-green-500/30 bg-green-500/5',
    'border-orange-500/30 bg-orange-500/5',
  ]

  const weekBadgeColours = [
    'bg-blue-500/20 text-blue-400',
    'bg-purple-500/20 text-purple-400',
    'bg-green-500/20 text-green-400',
    'bg-orange-500/20 text-orange-400',
  ]

  if (!plan) {
    return (
      <div className="container max-w-4xl mx-auto py-8 px-4">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <ListOrdered className="w-6 h-6 text-primary" />
              Weekly Learning Path
            </h1>
            <p className="text-muted-foreground text-sm mt-1">Dependency-ordered watch queue built for your current projects</p>
          </div>
          <Button onClick={regenerate} disabled={generating} className="gap-2">
            {generating ? <><Loader2 className="w-4 h-4 animate-spin" />Generating...</> : <><Play className="w-4 h-4" />Generate Plan</>}
          </Button>
        </div>
        <div className="text-center py-16 text-muted-foreground">
          <ListOrdered className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium mb-2">No learning path yet</p>
          <p className="text-sm">Run the pipeline first to score videos, then generate your plan.</p>
        </div>
      </div>
    )
  }

  const storedDate = plan.storedAt ? new Date(plan.storedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null

  return (
    <div className="container max-w-4xl mx-auto py-8 px-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ListOrdered className="w-6 h-6 text-primary" />
            Weekly Learning Path
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {plan.weeks?.length || 0} weeks · {plan.totalVideos} videos · {formatMins(plan.totalMinutes)} total
            {storedDate && <span className="ml-2 opacity-60">· Updated {storedDate}</span>}
          </p>
        </div>
        <Button onClick={regenerate} disabled={generating} variant="outline" size="sm" className="gap-2">
          {generating ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Regenerating...</> : 'Regenerate'}
        </Button>
      </div>

      {/* Weekly plan */}
      <div className="space-y-6">
        {plan.weeks?.map((week, wi) => (
          <Card key={week.week} className={`border ${weekColours[wi % 4]}`}>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold">{week.theme}</CardTitle>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${weekBadgeColours[wi % 4]}`}>
                    Week {week.week}
                  </span>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" />{formatMins(week.total_minutes)}
                  </span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {week.videos.map((video: LearningPathVideo, vi: number) => (
                <div key={video.id} className="flex gap-3 p-3 rounded-lg bg-background/60 border border-border/40">
                  <div className="flex-none w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">
                    {vi + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <a
                        href={`https://youtube.com/watch?v=${video.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium hover:text-primary transition-colors line-clamp-2 flex items-start gap-1"
                      >
                        {video.title}
                        <ExternalLink className="w-3 h-3 flex-none mt-0.5 opacity-50" />
                      </a>
                      <Badge variant="outline" className="flex-none text-xs">
                        {video.score}/100
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {video.channel} · {formatMins(video.duration_mins)}
                    </p>
                    <p className="text-xs text-primary/80 mt-1.5 flex items-start gap-1">
                      <ArrowRight className="w-3 h-3 flex-none mt-0.5" />
                      {video.why_now}
                    </p>
                    {video.order_reason && (
                      <p className="text-xs text-muted-foreground/70 mt-0.5 italic">{video.order_reason}</p>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Backlog */}
      {plan.backlog && plan.backlog.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
            <BookOpen className="w-4 h-4" /> Backlog ({plan.backlog.length} videos)
          </h2>
          <div className="space-y-2">
            {plan.backlog.map(v => (
              <div key={v.id} className="flex items-center gap-3 p-2.5 rounded-md bg-muted/30 border border-border/30">
                <a
                  href={`https://youtube.com/watch?v=${v.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm hover:text-primary transition-colors flex-1 line-clamp-1"
                >
                  {v.title}
                </a>
                <Badge variant="outline" className="text-xs flex-none opacity-60">{v.score}/100</Badge>
                <span className="text-xs text-muted-foreground flex-none hidden md:block max-w-[200px] truncate">{v.defer_reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
