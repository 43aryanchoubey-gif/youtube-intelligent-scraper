'use client'

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Zap, Plus } from 'lucide-react'
import type { Project } from './page'

interface TopicSuggestion {
  topic: string
  count: number
}

interface Props {
  projects: Project[]
  interests: string[]
}

export function SettingsClient({ projects: initialProjects, interests: initialInterests }: Props) {
  // --- Projects state ---
  const [projects, setProjects] = useState<Project[]>(initialProjects)
  const [projectSaving, setProjectSaving] = useState(false)
  const [projectStatus, setProjectStatus] = useState<string | null>(null)

  // New project form
  const [newName, setNewName] = useState('')
  const [newPath, setNewPath] = useState('')
  const [newDesc, setNewDesc] = useState('')

  // --- Interests state ---
  const [interestsText, setInterestsText] = useState(initialInterests.join('\n'))
  const [interestSaving, setInterestSaving] = useState(false)
  const [interestStatus, setInterestStatus] = useState<string | null>(null)

  // --- Suggestions state ---
  const [libraryTopics, setLibraryTopics] = useState<TopicSuggestion[]>([])
  const [defaultSuggestions, setDefaultSuggestions] = useState<string[]>([])
  const [suggestionsExpanded, setSuggestionsExpanded] = useState(false)

  useEffect(() => {
    fetch('/api/settings/interests/suggestions')
      .then(r => r.json())
      .then(data => {
        setLibraryTopics(data.fromLibrary ?? [])
        setDefaultSuggestions(data.defaults ?? [])
      })
      .catch(() => {})
  }, [])

  function appendInterest(topic: string) {
    const current = interestsText.trim()
    const lines = current ? current.split('\n').map(l => l.trim()) : []
    if (lines.includes(topic)) return
    setInterestsText(current ? `${current}\n${topic}` : topic)
  }

  function setActive(index: number) {
    setProjects(prev => prev.map((p, i) => ({ ...p, active: i === index })))
  }

  function removeProject(index: number) {
    setProjects(prev => {
      const next = prev.filter((_, i) => i !== index)
      // If we removed the active one, mark the first remaining as active
      if (prev[index]?.active && next.length > 0) {
        next[0].active = true
      }
      return next
    })
  }

  function addProject() {
    if (!newName.trim() || !newPath.trim()) return
    const isFirst = projects.length === 0
    setProjects(prev => [
      ...prev.map(p => ({ ...p, active: isFirst ? false : p.active })),
      { name: newName.trim(), path: newPath.trim(), description: newDesc.trim(), active: isFirst },
    ])
    setNewName('')
    setNewPath('')
    setNewDesc('')
  }

  async function saveProjects() {
    setProjectSaving(true)
    setProjectStatus(null)
    try {
      const res = await fetch('/api/settings/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projects }),
      })
      setProjectStatus(res.ok ? 'Projects saved.' : 'Failed to save projects.')
    } catch {
      setProjectStatus('Network error — please try again.')
    } finally {
      setProjectSaving(false)
    }
  }

  async function saveInterests() {
    setInterestSaving(true)
    setInterestStatus(null)
    const interests = interestsText
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
    try {
      const res = await fetch('/api/settings/interests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interests }),
      })
      setInterestStatus(res.ok ? 'Interests saved.' : 'Failed to save interests.')
    } catch {
      setInterestStatus('Network error — please try again.')
    } finally {
      setInterestSaving(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Section A: Project Configuration */}
      <Card>
        <CardHeader>
          <CardTitle>Project Configuration</CardTitle>
          <CardDescription>
            Add your local projects. The active project&apos;s context is used during AI video analysis.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Existing projects */}
          {projects.length > 0 ? (
            <div className="space-y-2">
              {projects.map((project, i) => (
                <div
                  key={i}
                  className="flex items-start gap-3 p-3 rounded-md border border-border bg-muted/30"
                >
                  <input
                    type="radio"
                    name="active-project"
                    checked={project.active}
                    onChange={() => setActive(i)}
                    className="mt-1 accent-primary cursor-pointer"
                    aria-label={`Set ${project.name} as active project`}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{project.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{project.path}</p>
                    {project.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">{project.description}</p>
                    )}
                  </div>
                  {project.active && (
                    <span className="text-xs text-primary font-medium shrink-0">Active</span>
                  )}
                  <button
                    onClick={() => removeProject(i)}
                    className="text-xs text-destructive hover:underline shrink-0"
                    aria-label={`Remove ${project.name}`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No projects added yet.</p>
          )}

          {/* Add new project form */}
          <div className="space-y-2 pt-2 border-t border-border">
            <p className="text-sm font-medium text-foreground">Add a project</p>
            <Input
              placeholder="Project name"
              value={newName}
              onChange={e => setNewName(e.target.value)}
            />
            <Input
              placeholder="/Users/you/projects/my-project"
              value={newPath}
              onChange={e => setNewPath(e.target.value)}
            />
            <Input
              placeholder="Short description (optional)"
              value={newDesc}
              onChange={e => setNewDesc(e.target.value)}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={addProject}
              disabled={!newName.trim() || !newPath.trim()}
            >
              Add Project
            </Button>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <Button onClick={saveProjects} disabled={projectSaving}>
              {projectSaving ? 'Saving…' : 'Save Projects'}
            </Button>
            {projectStatus && (
              <p className="text-sm text-muted-foreground">{projectStatus}</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Section B: Interests */}
      <Card>
        <CardHeader>
          <CardTitle>Learning Interests</CardTitle>
          <CardDescription>
            One interest per line. These are used to score video relevance during AI analysis.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">

          {/* Suggested topics from DB — expandable */}
          {(libraryTopics.length > 0 || defaultSuggestions.length > 0) && (
            <div className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
              <button
                onClick={() => setSuggestionsExpanded(e => !e)}
                className="flex items-center gap-2 text-sm font-medium text-foreground w-full text-left"
              >
                <Zap className="w-4 h-4 text-yellow-400" />
                Suggested topics
                <span className="ml-auto text-xs text-muted-foreground">
                  {suggestionsExpanded ? 'Hide' : 'Show'}
                </span>
              </button>

              {suggestionsExpanded && (
                <div className="space-y-3 pt-1">
                  {libraryTopics.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground">From your video library</p>
                      <div className="flex flex-wrap gap-1.5">
                        {libraryTopics.map(({ topic, count }) => {
                          const inList = interestsText.split('\n').map(l => l.trim()).includes(topic)
                          return (
                            <button
                              key={topic}
                              onClick={() => appendInterest(topic)}
                              disabled={inList}
                              title={`${count} video${count !== 1 ? 's' : ''} cover this`}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors ${
                                inList
                                  ? 'border-primary/30 bg-primary/10 text-primary opacity-60 cursor-default'
                                  : 'border-border hover:bg-accent hover:border-primary/40 text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {inList ? null : <Plus className="w-2.5 h-2.5" />}
                              {topic}
                              <span className="opacity-50">·{count}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {defaultSuggestions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground">Platform defaults</p>
                      <div className="flex flex-wrap gap-1.5">
                        {defaultSuggestions.map(topic => {
                          const inList = interestsText.split('\n').map(l => l.trim()).includes(topic)
                          return (
                            <button
                              key={topic}
                              onClick={() => appendInterest(topic)}
                              disabled={inList}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-colors ${
                                inList
                                  ? 'border-primary/30 bg-primary/10 text-primary opacity-60 cursor-default'
                                  : 'border-border hover:bg-accent hover:border-primary/40 text-muted-foreground hover:text-foreground'
                              }`}
                            >
                              {inList ? null : <Plus className="w-2.5 h-2.5" />}
                              {topic}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <textarea
            className="w-full min-h-[220px] rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-y"
            placeholder="Next.js App Router advanced patterns&#10;Claude API and Anthropic SDK&#10;Supabase full-stack development"
            value={interestsText}
            onChange={e => setInterestsText(e.target.value)}
          />
          <div className="flex items-center gap-3">
            <Button onClick={saveInterests} disabled={interestSaving}>
              {interestSaving ? 'Saving…' : 'Save Interests'}
            </Button>
            {interestStatus && (
              <p className="text-sm text-muted-foreground">{interestStatus}</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
