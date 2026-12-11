'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Search,
  Tv2,
  Video,
  Sparkles,
  Star,
  Clock,
  Download,
  Youtube,
  GitBranch,
  Bookmark,
  Users,
  Settings,
  Zap,
  CalendarClock,
  Compass,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSidebar } from './SidebarContext'

const navItems = [
  { href: '/discover', label: 'Find Videos', icon: Compass },
  { href: '/', label: 'Search', icon: Search },
  { href: '/channels', label: 'Channels', icon: Tv2 },
  { href: '/videos', label: 'Video Library', icon: Video },
  { href: '/collections', label: 'Collections', icon: Bookmark },
  { href: '/analysis', label: 'AI Analysis', icon: Sparkles },
  { href: '/recommendations', label: 'Recommendations', icon: Star },
  { href: '/ai-pulse', label: 'AI Pulse', icon: Zap },
  { href: '/knowledge-graph', label: 'Knowledge Graph', icon: GitBranch },
  { href: '/watch-history', label: 'Watch History', icon: Clock },
  { href: '/export', label: 'Export', icon: Download },
  { href: '/scheduling', label: 'Scheduling', icon: CalendarClock },
  { href: '/teams', label: 'Teams', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
]

export function Sidebar() {
  const pathname = usePathname()
  const { open, close } = useSidebar()

  return (
    <aside
      className={cn(
        // Desktop: always visible, static in flow
        'md:static md:flex md:w-56 md:translate-x-0',
        // Mobile: fixed overlay drawer, z-50 above backdrop
        'fixed inset-y-0 left-0 z-50 w-72 flex flex-col',
        'transition-transform duration-200 ease-in-out',
        // Mobile: hidden by default, shown when open
        open ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        'flex-none flex-col border-r border-border bg-card'
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-border">
        <div className="w-7 h-7 rounded bg-red-600 flex items-center justify-center flex-none">
          <Youtube className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">YT Scraper</p>
          <p className="text-[10px] text-muted-foreground">AI Dashboard</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              onClick={close}
              className={cn(
                'flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors',
                active
                  ? 'bg-primary/10 text-primary font-medium'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              )}
            >
              <Icon className="w-4 h-4 flex-none" />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-border">
        <p className="text-[10px] text-muted-foreground text-center">
          Built by AiDan.Systems
        </p>
      </div>
    </aside>
  )
}
