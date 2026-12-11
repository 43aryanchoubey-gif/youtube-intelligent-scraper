'use client'

import { useState, useCallback } from 'react'
import { Sparkles, Loader2, X, Plus, Save, BriefcaseBusiness, FileText, RefreshCw, FolderSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ProgressStream, type StreamEvent } from '@/components/analysis/ProgressStream'

interface Status {
  total: number
  analyzed: number
  unanalyzed: number
  transcripts: number
  missing_transcripts: number
}

interface AnalysisClientProps {
  initialStatus: Status
  initialInterests: string[]
  initialWorkContext: string
}

export function AnalysisClient({ initialStatus, initialInterests, initialWorkContext }: AnalysisClientProps) {
  const [status, setStatus] = useState(initialStatus)
  const [interests, setInterests] = useState(initialInterests)
  const [newInterest, setNewInterest] = useState('')
  const [interestsDirty, setInterestsDirty] = useState(false)
  const [savingInterests, setSavingInterests] = useState(false)
  const [workContext, setWorkContext] = useState(initialWorkContext)
  const [workContextDirty, setWorkContextDirty] = useState(false)
  const [savingWorkContext, setSavingWorkContext] = useState(false)
  const [workContextError, setWorkContextError] = useState<string | null>(null)
  const [detectingContext, setDetectingContext] = useState(false)
  const [detectedProjectCount, setDetectedProjectCount] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [events, setEvents] = useState<StreamEvent[]>([])
  const [batchSize, setBatchSize] = useState('10')
  const [scored, setScored] = useState(0)
  const [fetchingTranscripts, setFetchingTranscripts] = useState(false)
  const [transcriptEvents, setTranscriptEvents] = useState<StreamEvent[]>([])
  const [transcriptsSaved, setTranscriptsSaved] = useState(0)

  const addInterest = () => {
    const trimmed = newInterest.trim()
    if (!trimmed || interests.includes(trimmed)) return
    setInterests(prev => [...prev, trimmed])
    setNewInterest('')
    setInterestsDirty(true)
  }

  const removeInterest = (topic: string) => {
    setInterests(prev => prev.filter(i => i !== topic))
    setInterestsDirty(true)
  }

  const [saveError, setSaveError] = useState<string | null>(null)

  const detectContext = async () => {
    if (!('showDirectoryPicker' in window)) {
      alert('Folder picking requires Chrome or Edge.')
      return
    }
    setDetectingContext(true)
    try {
      const dirHandle = await (window as any).showDirectoryPicker({ mode: 'read' })
      const STACK_SIGNALS: Record<string, string> = {
        next: 'Next.js', react: 'React', vue: 'Vue', nuxt: 'Nuxt', svelte: 'Svelte',
        express: 'Express', fastify: 'Fastify', 'better-sqlite3': 'SQLite',
        prisma: 'Prisma', mongoose: 'MongoDB', tailwindcss: 'Tailwind',
        typescript: 'TypeScript', '@anthropic-ai/sdk': 'Claude AI',
        openai: 'OpenAI', '@supabase/supabase-js': 'Supabase', stripe: 'Stripe',
      }
      const projects: { name: string; description: string; stack: string[] }[] = []

      for await (const [name, handle] of (dirHandle as any).entries()) {
        if (handle.kind !== 'directory') continue
        let description = ''
        const stack: string[] = []

        try {
          const claudeHandle = await handle.getFileHandle('CLAUDE.md')
          const text: string = await (await claudeHandle.getFile()).text()
          const firstLine = text.split('\n').map((l: string) => l.trim()).filter(Boolean)
            .find((l: string) => !l.startsWith('#') && !l.startsWith('**') && l.length > 20)
          if (firstLine) description = firstLine.slice(0, 120)
        } catch {}

        try {
          const pkgHandle = await handle.getFileHandle('package.json')
          const pkg = JSON.parse(await (await pkgHandle.getFile()).text())
          const allDeps = { ...pkg.dependencies, ...pkg.devDependencies }
          for (const [dep, label] of Object.entries(STACK_SIGNALS)) {
            if (allDeps[dep]) stack.push(label as string)
          }
          if (!description && pkg.description) description = pkg.description.slice(0, 120)
        } catch {}

        try {
          if (!description) {
            const readmeHandle = await handle.getFileHandle('README.md')
            const text: string = await (await readmeHandle.getFile()).text()
            const firstLine = text.split('\n').map((l: string) => l.trim()).filter(Boolean)
              .find((l: string) => !l.startsWith('#') && l.length > 15)
            if (firstLine) description = firstLine.slice(0, 120)
          }
        } catch {}

        if (description || stack.length > 0) {
          projects.push({ name, description, stack: [...new Set(stack)] })
        }
      }

      if (projects.length > 0) {
        const lines = ['Active projects being built:\n']
        for (const p of projects) {
          lines.push(`[${p.name}]${p.description ? ` ${p.description}` : ''}`)
          if (p.stack.length > 0) lines.push(`  Stack: ${p.stack.join(', ')}`)
          lines.push('')
        }
        setWorkContext(lines.join('\n').trim().slice(0, 2000))
        setWorkContextDirty(true)
        setDetectedProjectCount(projects.length)
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') console.error('Folder detection error:', e)
    }
    setDetectingContext(false)
  }

  const saveWorkContextFn = async () => {
    setSavingWorkContext(true)
    setWorkContextError(null)
    try {
      const res = await fetch('/api/analyze/work-context', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ work_context: workContext }),
      })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      setWorkContextDirty(false)
    } catch (e) {
      setWorkContextError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSavingWorkContext(false)
    }
  }

  const saveInterests = async () => {
    setSavingInterests(true)
    setSaveError(null)
    try {
      const res = await fetch('/api/analyze/interests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interests }),
      })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      setInterestsDirty(false)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSavingInterests(false)
    }
  }

  const refreshStatus = async () => {
    const res = await fetch('/api/analyze/status')
    const data = await res.json() as Status
    setStatus(data)
  }

  const fetchTranscripts = async () => {
    if (fetchingTranscripts) return
    setFetchingTranscripts(true)
    setTranscriptEvents([])
    setTranscriptsSaved(0)
    try {
      const res = await fetch('/api/scrape/transcripts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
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
            setTranscriptEvents(prev => [...prev, event])
            if (event.type === 'saved') setTranscriptsSaved(prev => prev + 1)
            if (event.type === 'done') await refreshStatus()
          } catch {}
        }
      }
    } catch (e) {
      setTranscriptEvents(prev => [...prev, { type: 'error', message: String(e) }])
    } finally {
      setFetchingTranscripts(false)
    }
  }

  const runAnalysis = useCallback(async () => {
    if (running) return

    // Auto-persist interests before triggering
    if (interestsDirty) {
      try {
        const res = await fetch('/api/analyze/interests', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ interests }),
        })
        if (res.ok) setInterestsDirty(false)
      } catch {
        // continue
      }
    }

    // Auto-persist work context before triggering
    if (workContextDirty && workContext.trim()) {
      try {
        const res = await fetch('/api/analyze/work-context', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ work_context: workContext }),
        })
        if (res.ok) setWorkContextDirty(false)
      } catch {
        // continue
      }
    }

    setRunning(true)
    setEvents([{ type: 'start', message: 'Triggering analysis...' }])
    setScored(0)

    try {
      // Trigger via Supabase — local watcher picks it up and runs claude -p
      const res = await fetch('/api/analyze/trigger', { method: 'POST' })
      const data = await res.json() as { ok?: boolean; message?: string; error?: string }

      if (!res.ok) {
        setEvents(prev => [...prev, { type: 'error', message: data.error || 'Failed to trigger' }])
        return
      }

      setEvents(prev => [
        ...prev,
        { type: 'log', message: '✅ Analysis triggered on your machine via claude -p' },
        { type: 'log', message: '⏳ Running in the background — scores will appear as videos are processed' },
        { type: 'log', message: '📋 Check logs/pipeline-*.log for real-time progress' },
        { type: 'done', code: 0, success: true },
      ])

      // Refresh status after a short delay to pick up any immediate changes
      setTimeout(() => refreshStatus(), 3000)
    } catch (e) {
      setEvents(prev => [...prev, { type: 'error', message: String(e) }])
    } finally {
      setRunning(false)
    }
  }, [running, interests, interestsDirty, workContext, workContextDirty])

  const analysedPct = status.total > 0 ? Math.round((status.analyzed / status.total) * 100) : 0

  return (
    <div className="p-6 space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold">AI Analysis</h1>
        <p className="text-sm text-muted-foreground mt-1">Score videos by relevance to your interests using Terminal Claude</p>
      </div>

      {/* Status Overview */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <div className="text-3xl font-bold text-foreground">{status.total}</div>
            <div className="text-xs text-muted-foreground mt-1">Total Videos</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <div className="text-3xl font-bold text-green-600">{status.analyzed}</div>
            <div className="text-xs text-muted-foreground mt-1">Analysed</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <div className="text-3xl font-bold text-blue-600">{status.transcripts}</div>
            <div className="text-xs text-muted-foreground mt-1">Transcripts</div>
          </CardContent>
        </Card>
      </div>

      {/* Transcript backfill */}
      {status.missing_transcripts > 0 && (
        <Card className="border-blue-200 bg-blue-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <FileText className="w-4 h-4 text-blue-600 flex-none" />
                <div>
                  <p className="text-sm font-medium text-blue-800">
                    {status.missing_transcripts} video{status.missing_transcripts !== 1 ? 's' : ''} missing transcripts
                  </p>
                  <p className="text-xs text-blue-600 mt-0.5">
                    Transcripts improve AI analysis quality significantly
                  </p>
                </div>
              </div>
              <Button
                onClick={fetchTranscripts}
                disabled={fetchingTranscripts}
                size="sm"
                variant="outline"
                className="gap-2 border-blue-300 text-blue-700 hover:bg-blue-100 flex-none"
              >
                {fetchingTranscripts
                  ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />{transcriptsSaved > 0 ? `${transcriptsSaved} fetched` : 'Fetching...'}</>
                  : <><RefreshCw className="w-3.5 h-3.5" />Fetch Transcripts</>
                }
              </Button>
            </div>
            {transcriptEvents.length > 0 && (
              <div className="mt-3 max-h-32 overflow-y-auto rounded bg-background border border-blue-100 p-2 space-y-0.5">
                {transcriptEvents.slice(-50).map((e, i) => (
                  <p key={i} className={`text-[11px] font-mono ${e.type === 'error' ? 'text-red-500' : 'text-muted-foreground'}`}>
                    {e.message}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Progress bar */}
      {status.total > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Analysis coverage</span>
            <span>{analysedPct}%</span>
          </div>
          <Progress value={analysedPct} className="h-2" />
        </div>
      )}

      {/* Interests Management */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Your Interests</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Videos will be scored based on how relevant they are to these topics.
          </p>

          <div className="flex flex-wrap gap-2">
            {interests.map(topic => (
              <div
                key={topic}
                className="flex items-center gap-1.5 bg-primary/10 text-primary border border-primary/20 rounded-full px-3 py-1 text-xs"
              >
                {topic}
                <button onClick={() => removeInterest(topic)} className="hover:text-red-400 transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Input
              value={newInterest}
              onChange={e => setNewInterest(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addInterest()}
              placeholder="Add interest (e.g. React hooks)"
              className="h-8 text-xs"
            />
            <Button onClick={addInterest} size="sm" variant="outline" className="gap-1">
              <Plus className="w-3.5 h-3.5" />
              Add
            </Button>
          </div>

          {interestsDirty && (
            <div className="space-y-1.5">
              <Button
                onClick={saveInterests}
                disabled={savingInterests}
                size="sm"
                className="gap-2"
              >
                {savingInterests ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Interests
              </Button>
              {saveError && (
                <p className="text-xs text-red-500">{saveError}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Work Context */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <BriefcaseBusiness className="w-4 h-4 text-muted-foreground" />
            What are you currently building?
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Describe your current project. Videos that directly help will be scored higher.
            </p>
            <Button
              onClick={detectContext}
              disabled={detectingContext}
              size="sm"
              variant="outline"
              className="gap-1.5 flex-none text-xs"
            >
              {detectingContext
                ? <Loader2 className="w-3 h-3 animate-spin" />
                : <FolderSearch className="w-3 h-3" />
              }
              {detectingContext ? 'Scanning...' : 'Select Folder'}
            </Button>
          </div>
          {detectedProjectCount !== null && (
            <p className="text-[11px] text-primary">
              ✓ Scanned {detectedProjectCount} project{detectedProjectCount !== 1 ? 's' : ''} from your workspace
            </p>
          )}
          <textarea
            value={workContext}
            onChange={e => { setWorkContext(e.target.value); setWorkContextDirty(true) }}
            placeholder="e.g. Building a WooCommerce plugin that handles custom checkout fields and integrates with a third-party shipping API..."
            className="w-full h-24 text-xs bg-background border border-input rounded-md px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-ring text-foreground placeholder:text-muted-foreground"
          />
          {workContextDirty && (
            <div className="space-y-1.5">
              <Button
                onClick={saveWorkContextFn}
                disabled={savingWorkContext}
                size="sm"
                variant="outline"
                className="gap-2"
              >
                {savingWorkContext ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Context
              </Button>
              {workContextError && (
                <p className="text-xs text-red-500">{workContextError}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Run Analysis */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Run Analysis</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {status.unanalyzed === 0 ? (
            <p className="text-sm text-green-600 font-medium">All videos have been analysed.</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {status.unanalyzed} video{status.unanalyzed !== 1 ? 's' : ''} awaiting analysis. Uses{' '}
              <code className="text-xs bg-muted px-1 rounded">claude -p</code> — no API key needed.
            </p>
          )}

          <div className="flex items-center gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Batch size</label>
              <Input
                type="number"
                value={batchSize}
                onChange={e => setBatchSize(e.target.value)}
                min="1"
                max="20"
                className="h-8 text-xs w-24"
                disabled={running}
              />
            </div>

            {running && scored > 0 && (
              <div className="text-sm text-muted-foreground self-end mb-0.5">
                {scored} scored this run
              </div>
            )}

            <Button
              onClick={runAnalysis}
              disabled={running || status.unanalyzed === 0}
              className="gap-2 self-end"
            >
              {running ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Analysing...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Start Analysis
                </>
              )}
            </Button>
          </div>

          <ProgressStream events={events} running={running} />
        </CardContent>
      </Card>
    </div>
  )
}
