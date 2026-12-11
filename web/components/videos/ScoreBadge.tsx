import { cn, scoreBgColour } from '@/lib/utils'

interface ScoreBadgeProps {
  score: number | null | undefined
  className?: string
}

export function ScoreBadge({ score, className }: ScoreBadgeProps) {
  if (score === null || score === undefined) {
    return (
      <span className={cn('inline-flex items-center px-1.5 py-0.5 text-xs rounded border bg-muted text-muted-foreground border-border', className)}>
        —
      </span>
    )
  }

  return (
    <span className={cn('inline-flex items-center px-1.5 py-0.5 text-xs font-bold rounded border', scoreBgColour(score), className)}>
      {score}
    </span>
  )
}
