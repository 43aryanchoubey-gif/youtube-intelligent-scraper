'use client'

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, XCircle, Loader2, Terminal } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'

export interface StreamEvent {
  type: 'start' | 'log' | 'error' | 'scored' | 'batch' | 'done' | 'saved'
    | 'pipeline:context' | 'pipeline:stage' | 'pipeline:channel' | 'pipeline:summary'
  message?: string
  videoId?: string
  score?: number
  words?: number
  code?: number
  success?: boolean
  interests?: string[]
  // pipeline-specific
  stage?: string
  projectCount?: number
  channelName?: string
  scraped?: number
  transcripts?: number
  analysed?: number
}

interface ProgressStreamProps {
  events: StreamEvent[]
  running: boolean
}

export function ProgressStream({ events, running }: ProgressStreamProps) {
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [events])

  if (events.length === 0) return null

  return (
    <div className="rounded-lg border border-border bg-muted/40 overflow-hidden">
      {/* Terminal header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted">
        <Terminal className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground font-mono">Process output</span>
        {running && <Loader2 className="w-3 h-3 animate-spin text-primary ml-auto" />}
      </div>

      {/* Output */}
      <div
        ref={scrollRef}
        className="h-64 overflow-y-auto p-3 font-mono text-xs space-y-0.5"
      >
        {events.length > 500 && (
        <div className="text-muted-foreground italic mb-1">… {events.length - 500} earlier lines omitted</div>
      )}
      {events.slice(-500).map((event, i) => (
          <div key={i} className={getEventClass(event)}>
            {event.type === 'scored' && event.score !== undefined ? (
              <span>
                <CheckCircle className="inline w-3 h-3 mr-1 text-green-700" />
                {event.message}
              </span>
            ) : event.type === 'error' ? (
              <span>
                <XCircle className="inline w-3 h-3 mr-1 text-red-600" />
                {event.message}
              </span>
            ) : event.type === 'done' ? (
              <span className={event.success ? 'text-green-700' : 'text-red-600'}>
                {event.success ? '✅ Complete' : '❌ Failed'} (exit code {event.code})
              </span>
            ) : (
              <span>{event.message}</span>
            )}
          </div>
        ))}
        {running && (
          <div className="text-muted-foreground animate-pulse">▮</div>
        )}
      </div>
    </div>
  )
}

function getEventClass(event: StreamEvent): string {
  switch (event.type) {
    case 'error': return 'text-red-600'
    case 'scored': return 'text-green-700'
    case 'batch': return 'text-blue-700 font-semibold'
    case 'done': return ''
    case 'start': return 'text-primary'
    default: return 'text-muted-foreground'
  }
}
