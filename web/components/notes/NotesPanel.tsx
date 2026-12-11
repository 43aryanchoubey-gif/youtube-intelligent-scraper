'use client'

import { useState, useEffect, useRef } from 'react'
import { X, Plus, Trash2, StickyNote, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Note {
  id: string
  content: string
  timestamp_sec: number | null
  created_at: string
}

interface Props {
  videoId: string
  videoTitle: string
  onClose: () => void
}

function formatTime(sec: number | null): string {
  if (sec === null) return ''
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function NotesPanel({ videoId, videoTitle, onClose }: Props) {
  const [notes, setNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(true)
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    fetch(`/api/notes/${videoId}`)
      .then(r => r.json())
      .then((d: { notes: Note[] }) => setNotes(d.notes || []))
      .finally(() => setLoading(false))
    setTimeout(() => textareaRef.current?.focus(), 100)
  }, [videoId])

  const handleSave = async () => {
    if (!content.trim()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/notes/${videoId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })
      const d = await res.json() as { note: Note }
      setNotes(prev => [...prev, d.note])
      setContent('')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (noteId: string) => {
    setNotes(prev => prev.filter(n => n.id !== noteId))
    await fetch(`/api/notes/note/${noteId}`, { method: 'DELETE' })
  }

  return (
    <div className="fixed inset-y-0 right-0 w-80 bg-card border-l border-border shadow-xl z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div className="flex-1 min-w-0 pr-2">
          <div className="flex items-center gap-2 mb-0.5">
            <StickyNote className="w-4 h-4 text-amber-500 flex-none" />
            <p className="text-sm font-semibold text-foreground">Notes</p>
          </div>
          <p className="text-xs text-muted-foreground line-clamp-2 leading-snug">{videoTitle}</p>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-none"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Notes list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : notes.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <StickyNote className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-xs">No notes yet</p>
          </div>
        ) : (
          notes.map(note => (
            <div key={note.id} className="rounded-lg border border-border bg-background p-3 group">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm text-foreground whitespace-pre-wrap flex-1">{note.content}</p>
                <button
                  onClick={() => handleDelete(note.id)}
                  className="p-1 rounded text-muted-foreground hover:text-red-500 hover:bg-accent transition-colors flex-none opacity-0 group-hover:opacity-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <p suppressHydrationWarning className="text-[10px] text-muted-foreground mt-2">
                {new Date(note.created_at).toLocaleDateString('en-GB', {
                  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                })}
                {note.timestamp_sec !== null && (
                  <span className="ml-2 text-primary">{formatTime(note.timestamp_sec)}</span>
                )}
              </p>
            </div>
          ))
        )}
      </div>

      {/* New note input */}
      <div className="p-4 border-t border-border space-y-2">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={e => setContent(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSave() }}
          placeholder="Add a note… (⌘+Enter to save)"
          rows={3}
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
        />
        <button
          onClick={handleSave}
          disabled={!content.trim() || saving}
          className={cn(
            'w-full flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors',
            'bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed'
          )}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Save note
        </button>
      </div>
    </div>
  )
}
