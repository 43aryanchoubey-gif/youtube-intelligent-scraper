'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { X, Search, ChevronUp, ChevronDown, FileText, Loader2, Download, ClipboardPaste, Wifi } from 'lucide-react'
import { Input } from '@/components/ui/input'
import type { Video } from '@/lib/db'

interface TranscriptViewerProps {
  video: Video | null
  onClose: () => void
}

interface Transcript {
  full_text: string
  language: string | null
  word_count: number | null
  is_auto_generated: number
}

export function TranscriptViewer({ video, onClose }: TranscriptViewerProps) {
  const [transcript, setTranscript] = useState<Transcript | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [matchIndex, setMatchIndex] = useState(0)
  const [matches, setMatches] = useState<number[]>([])
  const [fetching, setFetching] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [queued, setQueued] = useState(false)
  const [pasteMode, setPasteMode] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [saving, setSaving] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!video) return
    setLoading(true)
    setError(null)
    setTranscript(null)
    setSearch('')
    setMatches([])

    fetch(`/api/transcripts/${video.id}`)
      .then(r => r.json())
      .then(data => {
        if (data.error) throw new Error(data.error)
        setTranscript(data)
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [video?.id])

  const escapeHtml = (str: string) =>
    str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const getHighlightedText = useCallback((text: string, query: string) => {
    if (!query.trim()) return escapeHtml(text)

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
    return parts
      .map((part) =>
        part.toLowerCase() === query.toLowerCase()
          ? `<mark class="bg-amber-200 text-amber-900 rounded px-0.5">${escapeHtml(part)}</mark>`
          : escapeHtml(part)
      )
      .join('')
  }, [])

  useEffect(() => {
    if (!transcript || !search.trim()) {
      setMatches([])
      setMatchIndex(0)
      return
    }
    const text = transcript.full_text.toLowerCase()
    const q = search.toLowerCase()
    const found: number[] = []
    let idx = text.indexOf(q)
    while (idx !== -1) {
      found.push(idx)
      idx = text.indexOf(q, idx + 1)
    }
    setMatches(found)
    setMatchIndex(0)
  }, [search, transcript])

  useEffect(() => {
    if (!contentRef.current || matches.length === 0) return
    const marks = contentRef.current.querySelectorAll('mark')
    if (marks[matchIndex]) {
      marks[matchIndex].scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [matchIndex, matches])

  async function handleFetchFromYouTube() {
    if (!video) return
    setFetching(true)
    setFetchError(null)
    setQueued(false)

    // Strategy 1: server-side edge fetch (5+ fallback strategies, no daemon needed)
    let edgeFailed = false
    try {
      const edgeRes = await fetch(`/api/transcripts/fetch-edge/${video.id}`, { method: 'POST' })
      const edgeData = await edgeRes.json()
      if (edgeRes.ok && edgeData.text) {
        // Save to DB then display
        const saveRes = await fetch(`/api/transcripts/${video.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_text: edgeData.text }),
        })
        if (saveRes.ok) {
          setTranscript({ full_text: edgeData.text, language: edgeData.language ?? null, word_count: edgeData.wordCount ?? null, is_auto_generated: 1 })
          setError(null)
          setFetching(false)
          return
        }
      }
      // Server responded but all strategies failed — no point queuing for local daemon
      if (!edgeRes.ok) edgeFailed = true
    } catch { /* network error — fall through to daemon as residential-IP fallback */ }

    // Strategy 2: Netlify Lambda (ANDROID InnerTube — same infrastructure as pipeline)
    if (edgeFailed) {
      try {
        const lambdaRes = await fetch(`/.netlify/functions/fetch-transcript?videoId=${video.id}`)
        const lambdaData = await lambdaRes.json()
        if (lambdaRes.ok && lambdaData.text) {
          setTranscript({ full_text: lambdaData.text, language: lambdaData.language ?? null, word_count: lambdaData.wordCount ?? null, is_auto_generated: 1 })
          setError(null)
          setFetching(false)
          return
        }
      } catch { /* fall through */ }

      // Strategy 3: yt-dlp Netlify Function (works when YOUTUBE_COOKIES_B64 env var is set)
      try {
        const ytdlpRes = await fetch(`/.netlify/functions/transcript-ytdlp?videoId=${video.id}`)
        const ytdlpData = await ytdlpRes.json()
        if (ytdlpRes.ok && ytdlpData.text) {
          // Save to DB then display
          await fetch(`/api/transcripts/${video.id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_text: ytdlpData.text }),
          })
          setTranscript({ full_text: ytdlpData.text, language: ytdlpData.language ?? null, word_count: ytdlpData.wordCount ?? null, is_auto_generated: 1 })
          setError(null)
          setFetching(false)
          return
        }
      } catch { /* fall through */ }

      setFetchError('no-transcript')
      setFetching(false)
      return
    }

    // Strategy 3: queue to local daemon (residential IP fallback — only when edge unreachable)
    try {
      const res = await fetch('/api/transcripts/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: video.id }),
      })
      if (res.ok) {
        setQueued(true)
        setFetching(false)
        const poll = setInterval(async () => {
          try {
            const t = await fetch(`/api/transcripts/${video.id}`).then(r => r.json())
            if (!t.error && t.full_text) {
              clearInterval(poll)
              setTranscript(t)
              setError(null)
              setQueued(false)
            }
          } catch { /* keep polling */ }
        }, 5000)
        setTimeout(() => {
          clearInterval(poll)
          setQueued(q => { if (q) { setFetchError('no-daemon'); return false } return q })
        }, 180_000)
        return
      }
    } catch { /* fall through */ }

    setFetchError('YouTube is blocking transcript access from this server. Please paste manually.')
    setFetching(false)
  }

  async function handleSavePasted() {
    if (!video || !pasteText.trim()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/transcripts/${video.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_text: pasteText }),
      })
      const data = await res.json()
      if (res.ok) {
        setTranscript({ full_text: pasteText.trim(), language: null, word_count: data.wordCount, is_auto_generated: 0 })
        setError(null)
        setPasteMode(false)
        setPasteText('')
      } else {
        setFetchError(data.error ?? 'Failed to save')
      }
    } catch {
      setFetchError('Failed to save transcript')
    } finally {
      setSaving(false)
    }
  }

  if (!video) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-2xl max-h-[80vh] flex flex-col bg-card border border-border rounded-lg shadow-2xl">
        {/* Header */}
        <div className="flex items-start gap-3 p-4 border-b border-border">
          <FileText className="w-5 h-5 text-primary mt-0.5 flex-none" />
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold text-foreground line-clamp-1">{video.title}</h2>
            <p className="text-xs text-muted-foreground">{video.channel_name}</p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-none"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        {transcript && (
          <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search transcript..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            {matches.length > 0 && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span>{matchIndex + 1}/{matches.length}</span>
                <button
                  onClick={() => setMatchIndex(i => Math.max(0, i - 1))}
                  disabled={matchIndex === 0}
                  className="p-1 rounded hover:bg-accent disabled:opacity-40"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setMatchIndex(i => Math.min(matches.length - 1, i + 1))}
                  disabled={matchIndex === matches.length - 1}
                  className="p-1 rounded hover:bg-accent disabled:opacity-40"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
            )}
            {search && matches.length === 0 && (
              <span className="text-xs text-muted-foreground">No matches</span>
            )}
          </div>
        )}

        {/* Metadata */}
        {transcript && (
          <div className="flex items-center gap-4 px-4 py-2 border-b border-border bg-muted/20 text-[10px] text-muted-foreground">
            {transcript.word_count && <span suppressHydrationWarning>{transcript.word_count.toLocaleString()} words</span>}
            {transcript.language && <span>Language: {transcript.language.toUpperCase()}</span>}
            {Boolean(transcript.is_auto_generated) && <span className="text-amber-500">Auto-generated</span>}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="p-4">
            {loading && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            )}
            {error && !pasteMode && (
              <div className="flex flex-col items-center gap-4 py-10">
                {queued ? (
                  <div className="flex flex-col items-center gap-3">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      Queued — local daemon fetching transcript…
                    </div>
                    <p className="text-xs text-muted-foreground/70 text-center max-w-xs">
                      Your Mac's background daemon will grab it within 30 seconds using your residential IP.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">No transcript saved yet for this video</p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleFetchFromYouTube}
                        disabled={fetching}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs hover:bg-primary/90 disabled:opacity-50 transition-colors"
                      >
                        {fetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}
                        {fetching ? 'Fetching…' : 'Fetch Transcript'}
                      </button>
                      <button
                        onClick={() => setPasteMode(true)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        Paste manually
                      </button>
                    </div>
                    {(fetchError === 'no-transcript' || fetchError === 'no-daemon') && (
                      <div className="w-full max-w-xs rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 space-y-2 text-left">
                        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">YouTube blocks all server IPs</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          Fix: export your YouTube cookies and add <code className="font-mono bg-amber-100 dark:bg-amber-900/50 px-1 rounded">YOUTUBE_COOKIES_B64</code> to Netlify env vars.
                        </p>
                        <ol className="text-xs text-amber-700 dark:text-amber-400 list-decimal list-inside space-y-0.5">
                          <li>Install <strong>Get cookies.txt LOCALLY</strong> Chrome extension</li>
                          <li>Go to youtube.com (logged in) → click extension → Export</li>
                          <li>Run: <code className="font-mono bg-amber-100 dark:bg-amber-900/50 px-1 rounded">base64 -w 0 cookies.txt</code></li>
                          <li>Add output as <code className="font-mono bg-amber-100 dark:bg-amber-900/50 px-1 rounded">YOUTUBE_COOKIES_B64</code> in Netlify</li>
                        </ol>
                      </div>
                    )}
                    {fetchError && fetchError !== 'no-transcript' && fetchError !== 'no-daemon' && (
                      <p className="text-xs text-red-500 text-center max-w-xs">{fetchError}</p>
                    )}
                  </>
                )}
              </div>
            )}
            {pasteMode && (
              <div className="flex flex-col gap-3 py-4">
                <p className="text-xs text-muted-foreground">Paste the transcript text below (copy from YouTube captions or any source):</p>
                <textarea
                  value={pasteText}
                  onChange={e => setPasteText(e.target.value)}
                  placeholder="Paste transcript here…"
                  className="w-full h-48 px-3 py-2 rounded-md border border-border bg-background text-sm text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary/50"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleSavePasted}
                    disabled={saving || !pasteText.trim()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs hover:bg-primary/90 disabled:opacity-50 transition-colors"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    {saving ? 'Saving…' : 'Save transcript'}
                  </button>
                  <button
                    onClick={() => { setPasteMode(false); setFetchError(null) }}
                    className="px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:bg-accent transition-colors"
                  >
                    Cancel
                  </button>
                </div>
                {fetchError && <p className="text-xs text-red-500">{fetchError}</p>}
              </div>
            )}
            {transcript && !loading && (
              <div
                ref={contentRef}
                className="text-sm text-foreground/80 leading-relaxed whitespace-pre-wrap"
                dangerouslySetInnerHTML={{
                  __html: getHighlightedText(transcript.full_text, search),
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
