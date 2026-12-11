'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Zap, Plus, X, CheckCircle2, Loader2, Youtube, ArrowLeft, ArrowRight } from 'lucide-react'

interface LibraryTopic {
  topic: string
  count: number
}

type SkillLevel = 'beginner' | 'intermediate' | 'advanced' | ''

const SKILL_LEVELS = [
  {
    value: 'beginner' as const,
    number: '01',
    title: "I'm a complete noob.",
    description: "Never touched this topic — start from the ground up.",
  },
  {
    value: 'intermediate' as const,
    number: '02',
    title: 'I know the basics.',
    description: 'Familiar with the fundamentals, ready to go deeper.',
  },
  {
    value: 'advanced' as const,
    number: '03',
    title: "I'm in deep.",
    description: 'Comfortable with the topic, still sharpening the edges.',
  },
]

export default function OnboardingPage() {
  const router = useRouter()

  const [step, setStep] = useState<1 | 2>(1)
  const [libraryTopics, setLibraryTopics] = useState<LibraryTopic[]>([])
  const [defaults, setDefaults] = useState<string[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [custom, setCustom] = useState('')
  const [customList, setCustomList] = useState<string[]>([])
  const [skillLevel, setSkillLevel] = useState<SkillLevel>('')
  const [saving, setSaving] = useState(false)
  const [loadingTopics, setLoadingTopics] = useState(true)

  useEffect(() => {
    fetch('/api/settings/interests/suggestions')
      .then(r => r.json())
      .then(data => {
        setLibraryTopics(data.fromLibrary ?? [])
        setDefaults(data.defaults ?? [])
        setSelected(new Set(data.defaults ?? []))
      })
      .catch(() => {})
      .finally(() => setLoadingTopics(false))
  }, [])

  function toggleTopic(topic: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(topic)) next.delete(topic)
      else next.add(topic)
      return next
    })
  }

  function addCustom() {
    const trimmed = custom.trim()
    if (!trimmed || customList.includes(trimmed) || selected.has(trimmed)) return
    setCustomList(prev => [...prev, trimmed])
    setSelected(prev => new Set([...prev, trimmed]))
    setCustom('')
  }

  function removeCustom(item: string) {
    setCustomList(prev => prev.filter(i => i !== item))
    setSelected(prev => { const next = new Set(prev); next.delete(item); return next })
  }

  async function save() {
    const interests = Array.from(selected).filter(Boolean)
    if (!interests.length) return
    setSaving(true)
    try {
      // Save interests and skill level in parallel
      await Promise.all([
        fetch('/api/settings/interests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ interests }),
        }),
        fetch('/api/settings/refinement', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            goals: [],
            roadblocks: [],
            priorKnowledge: [],
            skillLevel,
            maxDuration: 0,
            recencyDays: 0,
          }),
        }),
      ])
      router.push('/recommendations')
    } catch {
      setSaving(false)
    }
  }

  const libraryTopicNames = new Set(libraryTopics.map(t => t.topic))
  const defaultsNotInLibrary = defaults.filter(d => !libraryTopicNames.has(d))

  return (
    <div className="min-h-screen bg-background flex items-start justify-center px-4 py-12">
      <div className="w-full max-w-2xl space-y-8">

        {/* Step indicator */}
        <div className="flex items-center justify-center gap-2">
          <span className="text-xs text-muted-foreground uppercase tracking-wider">
            Step {step === 1 ? '01 · Topic' : '02 · Level'}
          </span>
        </div>

        {step === 1 ? (
          /* ─── STEP 1: Topic Selection ──────────────────────────────── */
          <>
            {/* Header */}
            <div className="text-center space-y-2">
              <div className="flex items-center justify-center gap-2 mb-4">
                <div className="w-9 h-9 rounded bg-red-600 flex items-center justify-center">
                  <Youtube className="w-5 h-5 text-white" />
                </div>
              </div>
              <h1 className="text-2xl font-bold text-foreground">What do you want to <span className="italic text-primary">learn</span>?</h1>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Pick a direction below. We&apos;ll curate videos around the level and goals you share next.
              </p>
            </div>

            {/* Topics from video library */}
            {loadingTopics ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                {libraryTopics.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-yellow-400" />
                      <p className="text-sm font-semibold text-foreground">From your video library</p>
                      <span className="text-xs text-muted-foreground">— most-covered topics</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {libraryTopics.map(({ topic, count }) => (
                        <button
                          key={topic}
                          onClick={() => toggleTopic(topic)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors ${
                            selected.has(topic)
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {selected.has(topic) && <CheckCircle2 className="w-3 h-3" />}
                          {topic}
                          <span className="opacity-60">·{count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {defaultsNotInLibrary.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-semibold text-foreground">Suggested interests</p>
                    <div className="flex flex-wrap gap-2">
                      {defaultsNotInLibrary.map(topic => (
                        <button
                          key={topic}
                          onClick={() => toggleTopic(topic)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors ${
                            selected.has(topic)
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'border-border hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          {selected.has(topic) && <CheckCircle2 className="w-3 h-3" />}
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Custom interests */}
            <div className="space-y-3">
              <div className="flex items-center justify-center">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <div className="h-px w-16 bg-border" />
                  OR TYPE YOUR OWN
                  <div className="h-px w-16 bg-border" />
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  value={custom}
                  onChange={e => setCustom(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && addCustom()}
                  placeholder="Or type your own topic..."
                  className="flex-1 px-3 py-2 rounded-md border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
                <button
                  onClick={addCustom}
                  disabled={!custom.trim()}
                  className="flex items-center gap-1 px-3 py-2 rounded-md border border-border text-sm text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-40 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
              {customList.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {customList.map(item => (
                    <span
                      key={item}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs bg-primary/10 text-primary border border-primary/20"
                    >
                      {item}
                      <button onClick={() => removeCustom(item)} className="hover:text-red-400 transition-colors">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Next step */}
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <p className="text-sm text-muted-foreground">
                {selected.size} interest{selected.size !== 1 ? 's' : ''} selected
              </p>
              <button
                onClick={() => setStep(2)}
                disabled={selected.size === 0}
                className="flex items-center gap-2 px-5 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                Next
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </>
        ) : (
          /* ─── STEP 2: Skill Level ──────────────────────────────────── */
          <>
            <div className="text-center space-y-2">
              <h1 className="text-2xl font-bold text-foreground">How much do you already <span className="italic text-primary">know</span>?</h1>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                We&apos;ll match the depth of what you watch to where you are right now.
              </p>
            </div>

            <div className="space-y-3">
              {SKILL_LEVELS.map(lvl => (
                <button
                  key={lvl.value}
                  onClick={() => setSkillLevel(lvl.value)}
                  className={`w-full text-left p-5 rounded-lg border-2 transition-all ${
                    skillLevel === lvl.value
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-start gap-4">
                      <span className={`text-2xl font-light italic ${
                        skillLevel === lvl.value ? 'text-primary' : 'text-muted-foreground/40'
                      }`}>
                        {lvl.number}
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">{lvl.title}</h3>
                        <p className="text-xs text-muted-foreground mt-0.5">{lvl.description}</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                      skillLevel === lvl.value
                        ? 'border-primary bg-primary'
                        : 'border-border'
                    }`}>
                      {skillLevel === lvl.value && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary-foreground" />
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            {/* Navigation */}
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <button
                onClick={() => setStep(1)}
                className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {saving ? 'Finding videos...' : 'Find my videos'}
                {!saving && <ArrowRight className="w-4 h-4" />}
              </button>
            </div>

            {/* Step dots */}
            <div className="flex items-center justify-center gap-2">
              <div className="w-8 h-1 rounded-full bg-primary" />
              <div className="w-8 h-1 rounded-full bg-primary" />
            </div>
          </>
        )}

      </div>
    </div>
  )
}
