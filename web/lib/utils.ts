import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(seconds: number | null): string {
  if (!seconds) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatViews(views: number | null): string {
  if (views === null || views === undefined) return '—'
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M`
  if (views >= 1_000) return `${(views / 1_000).toFixed(0)}K`
  return views.toString()
}

export function formatSubscribers(count: number | null): string {
  if (count === null || count === undefined) return '—'
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(0)}K`
  return count.toString()
}

export function scoreColour(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'text-muted-foreground'
  if (score >= 70) return 'text-green-600'
  if (score >= 40) return 'text-amber-600'
  return 'text-red-500'
}

export function scoreBgColour(score: number | null | undefined): string {
  if (score === null || score === undefined) return 'bg-muted text-muted-foreground border-border'
  if (score >= 70) return 'bg-green-50 text-green-700 border-green-200'
  if (score >= 40) return 'bg-amber-50 text-amber-700 border-amber-200'
  return 'bg-red-50 text-red-600 border-red-200'
}

export function levelColour(level: string | null | undefined): string {
  if (!level) return 'bg-muted text-muted-foreground border-border'
  switch (level.toLowerCase()) {
    case 'beginner': return 'bg-blue-50 text-blue-700 border-blue-200'
    case 'intermediate': return 'bg-purple-50 text-purple-700 border-purple-200'
    case 'advanced': return 'bg-orange-50 text-orange-700 border-orange-200'
    default: return 'bg-muted text-muted-foreground border-border'
  }
}

export function parseJsonSafe<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback
  try {
    return JSON.parse(str) as T
  } catch {
    return fallback
  }
}
