import { cn, levelColour } from '@/lib/utils'

interface LevelBadgeProps {
  level: string | null | undefined
  className?: string
}

export function LevelBadge({ level, className }: LevelBadgeProps) {
  if (!level) return null

  return (
    <span className={cn('inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium rounded border capitalize', levelColour(level), className)}>
      {level}
    </span>
  )
}
