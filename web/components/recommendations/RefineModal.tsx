'use client'

import { useState, useEffect } from 'react'
import { X, Plus, SlidersHorizontal } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

export interface RefinementSettings {
  goals: string[]
  roadblocks: string[]
  priorKnowledge: string[]
  skillLevel: 'beginner' | 'intermediate' | 'advanced' | ''
  maxDuration: number // 0 = no limit, otherwise seconds
  minDuration: number // 0 = no limit
  recencyDays: number // 0 = no limit
  minViews: number // 0 = no limit
}

const EMPTY_SETTINGS: RefinementSettings = {
  goals: [],
  roadblocks: [],
  priorKnowledge: [],
  skillLevel: '',
  maxDuration: 0,
  minDuration: 0,
  recencyDays: 0,
  minViews: 0,
}

const TABS = [
  { key: 'goals', label: 'Goals' },
  { key: 'roadblocks', label: 'Roadblocks' },
  { key: 'priorKnowledge', label: 'Prior Knowledge' },
  { key: 'filters', label: 'Filters' },
] as const

type TabKey = (typeof TABS)[number]['key']

const TAB_DESCRIPTIONS: Record<TabKey, { title: string; placeholder: string }> = {
  goals: {
    title: 'What are you trying to achieve?',
    placeholder: 'e.g. Build repeatable workflows with agents and MCP',
  },
  roadblocks: {
    title: 'What\'s blocking you right now?',
    placeholder: 'e.g. Can\'t get Claude Code hooks working reliably',
  },
  priorKnowledge: {
    title: 'What do you already know well?',
    placeholder: 'e.g. Basic Claude API, prompt engineering fundamentals',
  },
  filters: {
    title: 'Filter your results',
    placeholder: '',
  },
}

const TAG_COLOURS: Record<string, string> = {
  goals: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  roadblocks: 'bg-red-500/15 text-red-400 border-red-500/30',
  priorKnowledge: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
}

interface RefineModalProps {
  settings: RefinementSettings
  onApply: (settings: RefinementSettings) => void
  onApplyAndRefresh: (settings: RefinementSettings) => void
}

export function RefineModal({ settings, onApply, onApplyAndRefresh }: RefineModalProps) {
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<TabKey>('goals')
  const [draft, setDraft] = useState<RefinementSettings>(settings)
  const [inputValue, setInputValue] = useState('')

  // Sync draft when settings change externally
  useEffect(() => {
    setDraft(settings)
  }, [settings])

  const totalCount = draft.goals.length + draft.roadblocks.length + draft.priorKnowledge.length

  function addTag() {
    const trimmed = inputValue.trim()
    if (!trimmed) return
    if (activeTab === 'filters') return

    setDraft(prev => {
      const list = [...prev[activeTab]]
      if (list.includes(trimmed)) return prev
      return { ...prev, [activeTab]: [...list, trimmed] }
    })
    setInputValue('')
  }

  function removeTag(tab: 'goals' | 'roadblocks' | 'priorKnowledge', value: string) {
    setDraft(prev => ({
      ...prev,
      [tab]: prev[tab].filter(t => t !== value),
    }))
  }

  function handleApplyClose() {
    onApply(draft)
    setOpen(false)
  }

  function handleApplyRefresh() {
    onApplyAndRefresh(draft)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="h-8 px-3 rounded-md border border-border text-xs flex items-center gap-1.5 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Refine
          {totalCount > 0 && (
            <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-primary text-primary-foreground font-medium">
              {totalCount}
            </span>
          )}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" />
            Adjust Signal
          </DialogTitle>
        </DialogHeader>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border">
          {TABS.map(tab => {
            const count = tab.key === 'filters' ? 0 : draft[tab.key].length
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-2 text-sm transition-colors border-b-2 -mb-px ${
                  activeTab === tab.key
                    ? 'border-primary text-foreground font-medium'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
                {count > 0 && (
                  <span className="ml-1.5 text-xs text-primary">{count}</span>
                )}
              </button>
            )
          })}
        </div>

        {/* Tab content */}
        <div className="space-y-4 min-h-[200px]">
          {activeTab !== 'filters' ? (
            <>
              <p className="text-sm text-muted-foreground">
                {TAB_DESCRIPTIONS[activeTab].title}
              </p>

              {/* Input */}
              <div className="space-y-2">
                <input
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addTag()}
                  placeholder={TAB_DESCRIPTIONS[activeTab].placeholder}
                  className="w-full px-3 py-2.5 rounded-md border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
                <p className="text-xs text-muted-foreground">
                  Press Enter to add — AI will use this to re-rank your videos.
                </p>
              </div>

              {/* Tags */}
              {draft[activeTab].length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Active {TABS.find(t => t.key === activeTab)?.label}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {draft[activeTab].map(tag => (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border ${TAG_COLOURS[activeTab]}`}
                      >
                        {tag}
                        <button
                          onClick={() => removeTag(activeTab, tag)}
                          className="hover:opacity-70 transition-opacity"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Filters tab — matches SGNL layout */
            <div className="space-y-5">
              <p className="text-sm text-muted-foreground">
                Set limits on the types of videos pulled in. These filters apply to the video itself — not its content.
              </p>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Video Length</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { min: 0, max: 0, label: 'Any' },
                    { min: 0, max: 300, label: 'Under 5 min' },
                    { min: 300, max: 1200, label: '5–20 min' },
                    { min: 1200, max: 3600, label: '20–60 min' },
                    { min: 3600, max: 0, label: '60+ min' },
                  ].map(opt => {
                    const isActive = draft.minDuration === opt.min && draft.maxDuration === opt.max
                    return (
                      <button
                        key={opt.label}
                        onClick={() => setDraft(prev => ({ ...prev, minDuration: opt.min, maxDuration: opt.max }))}
                        className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                          isActive
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border text-muted-foreground hover:border-primary/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Views</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: 0, label: 'Any' },
                    { value: 1000, label: '1K+' },
                    { value: 10000, label: '10K+' },
                    { value: 100000, label: '100K+' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setDraft(prev => ({ ...prev, minViews: opt.value }))}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                        draft.minViews === opt.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Publishing Date</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: 0, label: 'Any time' },
                    { value: 7, label: 'Past week' },
                    { value: 30, label: 'Past month' },
                    { value: 90, label: 'Past 3 months' },
                    { value: 365, label: 'This year' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setDraft(prev => ({ ...prev, recencyDays: opt.value }))}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                        draft.recencyDays === opt.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Skill Level</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: '' as const, label: 'Any' },
                    { value: 'beginner' as const, label: 'Beginner' },
                    { value: 'intermediate' as const, label: 'Intermediate' },
                    { value: 'advanced' as const, label: 'Advanced' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setDraft(prev => ({ ...prev, skillLevel: opt.value }))}
                      className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                        draft.skillLevel === opt.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground hover:border-primary/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-border">
          <p className="text-xs text-muted-foreground">
            Changes shape your next refresh
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleApplyClose}
              className="px-4 py-2 rounded-md text-sm border border-border text-foreground hover:bg-accent transition-colors"
            >
              Apply &amp; Close
            </button>
            <button
              onClick={handleApplyRefresh}
              className="px-4 py-2 rounded-md text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium"
            >
              Apply &amp; Refresh
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export { EMPTY_SETTINGS }
