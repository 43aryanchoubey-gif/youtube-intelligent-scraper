'use client'

import { useState, useCallback } from 'react'
import { Play, Loader2, CheckCircle, Zap, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ProgressStream, type StreamEvent } from '@/components/analysis/ProgressStream'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'

interface PipelineWidgetProps {
  lastRun: string | null
  summary: { scraped: number; transcripts: number; analysed: number } | null
}

const PHASES = ['context', 'scrape', 'transcripts', 'analyze'] as const
type Phase = typeof PHASES[number] | 'idle' | 'starting' | 'done'

const PHASE_LABELS: Record<string, string> = {
  context: 'Context',
  scrape: 'Scraping',
  transcripts: 'Transcripts',
  analyze: 'Analysing',
}

export function PipelineWidget({ lastRun, summary }: PipelineWidgetProps) {
  const router = useRouter()
  const [running, setRunning] = useState(false)
  const [mode, setMode] = useState<'full' | 'check'>('full')
  const [events, setEvents] = useState<StreamEvent[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [completed, setCompleted] = useState(false)

  const startPipeline = useCallback(async (newOnly: boolean) => {
    if (running) return
    setRunning(true)
    setMode(newOnly ? 'check' : 'full')
    setEvents([])
    setPhase('starting')
    setCompleted(false)

    try {
      const res = await fetch('/api/pipeline/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxVideos: newOnly ? 10 : 50, batchSize: 10, newOnly }),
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
            const event = JSON.parse(line) as StreamEvent & { stage?: string }
            setEvents(prev => [...prev, event])
            if (event.type === 'pipeline:context') setPhase('context')
            if (event.type === 'pipeline:stage') setPhase((event.stage as Phase) || 'starting')
            if (event.type === 'done') {
              setPhase('done')
              setCompleted(true)
              router.refresh()
            }
          } catch {}
        }
      }
    } catch (e) {
      setEvents(prev => [...prev, { type: 'error', message: String(e) }])
    } finally {
      setRunning(false)
    }
  }, [running, router])

  const phaseIndex = PHASES.indexOf(phase as typeof PHASES[number])

  const formatLastRun = (iso: string) => {
    const date = new Date(iso)
    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <Zap className="w-4 h-4 text-primary" />
          Automated Pipeline
          {running && phase !== 'idle' && phase !== 'starting' && (
            <span className="text-xs text-primary font-normal ml-auto animate-pulse">
              {mode === 'check' ? 'Checking new...' : (PHASE_LABELS[phase] ?? 'Running...')}
            </span>
          )}
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Status row */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            {lastRun && !completed ? (
              <>
                <p suppressHydrationWarning className="text-xs text-muted-foreground">
                  Last run: <span suppressHydrationWarning className="text-foreground">{formatLastRun(lastRun)}</span>
                </p>
                {summary && (
                  <p className="text-xs text-muted-foreground">
                    {summary.scraped} scraped · {summary.transcripts} transcripts · {summary.analysed} analysed
                  </p>
                )}
              </>
            ) : !completed ? (
              <p className="text-xs text-muted-foreground">
                Scrapes all channels, fetches transcripts, and scores every video — automatically.
              </p>
            ) : (
              <p className="text-xs text-green-600 font-medium">
                {mode === 'check' ? 'New video check complete — recommendations updated.' : 'Pipeline complete — recommendations updated.'}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5 flex-none">
            <Button
              onClick={() => startPipeline(false)}
              disabled={running}
              size="sm"
              className="gap-1.5"
            >
              {running && mode === 'full' ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" />Running...</>
              ) : completed && mode === 'full' ? (
                <><CheckCircle className="w-3.5 h-3.5" />Run Again</>
              ) : (
                <><Play className="w-3.5 h-3.5" />Run Pipeline</>
              )}
            </Button>
            <Button
              onClick={() => startPipeline(true)}
              disabled={running}
              size="sm"
              variant="outline"
              className="gap-1.5"
            >
              {running && mode === 'check' ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" />Checking...</>
              ) : (
                <><RefreshCw className="w-3.5 h-3.5" />Check New</>
              )}
            </Button>
          </div>
        </div>

        {/* Phase progress bar — only visible while running or done */}
        {(running || completed) && (
          <div className="flex gap-1.5">
            {PHASES.map((p, idx) => (
              <div
                key={p}
                className={cn(
                  'flex-1 rounded-full h-1.5 transition-all duration-500',
                  phase === 'done' || completed
                    ? 'bg-green-500'
                    : idx < phaseIndex
                    ? 'bg-primary'
                    : idx === phaseIndex
                    ? 'bg-primary animate-pulse'
                    : 'bg-muted'
                )}
              />
            ))}
          </div>
        )}

        {/* Phase labels row */}
        {(running || completed) && (
          <div className="flex gap-1.5 text-[10px] text-muted-foreground">
            {PHASES.map((p, idx) => (
              <div
                key={p}
                className={cn(
                  'flex-1 text-center',
                  phase === 'done' || completed
                    ? 'text-green-600'
                    : idx === phaseIndex
                    ? 'text-primary font-medium'
                    : ''
                )}
              >
                {PHASE_LABELS[p]}
              </div>
            ))}
          </div>
        )}

        {/* Live output stream */}
        <ProgressStream events={events} running={running} />
      </CardContent>
    </Card>
  )
}
