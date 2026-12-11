'use client'

import { useEffect, useRef, useState } from 'react'
import { Bell, LogOut, Users, User, ChevronDown, Menu } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { useSidebar } from './SidebarContext'

interface Notification {
  id: string
  type: string
  payload: Record<string, unknown> | null
  read: boolean
  created_at: string
}

interface SessionUser {
  id: string
  email: string
  name: string
}

export function Header() {
  const router = useRouter()
  const { toggle } = useSidebar()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [notifOpen, setNotifOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)
  const userRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetch('/api/auth/me').then(r => r.json()).then(d => setUser(d.user ?? null))
    fetch('/api/notifications').then(r => r.json()).then(d => setNotifications(d.notifications ?? []))
  }, [])

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false)
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const unread = notifications.filter(n => !n.read).length

  async function markAllRead() {
    await fetch('/api/notifications', { method: 'PATCH' })
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    setUser(null)
    router.refresh()
  }

  function notifLabel(n: Notification) {
    if (n.type === 'team_invite') {
      const by = (n.payload as { invited_by?: string })?.invited_by ?? 'Someone'
      return `${by} added you to a team`
    }
    if (n.type === 'pulse_update') {
      const p = n.payload as { title?: string; tool_name?: string; source_type?: string } | null
      const toolName = p?.tool_name || 'AI tool'
      const sourceLabel = p?.source_type === 'github' ? 'New release' : 'New update'
      return `${sourceLabel}: ${p?.title || toolName}`
    }
    return n.type.replace(/_/g, ' ')
  }

  return (
    <header className="h-12 flex-none flex items-center justify-between gap-2 px-4 border-b border-border bg-card">
      {/* Hamburger — mobile only */}
      <button
        onClick={toggle}
        className="md:hidden p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        aria-label="Open menu"
      >
        <Menu className="w-4 h-4" />
      </button>
      <div className="flex items-center gap-2 ml-auto">
      {/* Notification bell */}
      <div className="relative" ref={notifRef}>
        <button
          onClick={() => { setNotifOpen(p => !p); if (!notifOpen && unread > 0) markAllRead() }}
          className="relative p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <Bell className="w-4 h-4" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" />
          )}
        </button>

        {notifOpen && (
          <div className="absolute right-0 top-full mt-1 w-72 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
            <div className="px-3 py-2 border-b border-border flex items-center justify-between">
              <span className="text-sm font-medium">Notifications</span>
              {notifications.length > 0 && (
                <button onClick={markAllRead} className="text-xs text-muted-foreground hover:text-foreground">
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-64 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground px-3 py-4 text-center">No notifications</p>
              ) : (
                notifications.map(n => {
                  const url = (n.payload as { url?: string } | null)?.url
                  const Wrapper = url ? 'a' : 'div'
                  const linkProps = url ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : {}
                  return (
                    <Wrapper
                      key={n.id}
                      {...linkProps as any}
                      className={cn(
                        'block px-3 py-2 text-sm border-b border-border last:border-0 transition-colors',
                        !n.read && 'bg-primary/5',
                        url && 'hover:bg-muted cursor-pointer'
                      )}
                    >
                      <p className="text-foreground line-clamp-2">{notifLabel(n)}</p>
                      <p suppressHydrationWarning className="text-xs text-muted-foreground mt-0.5">
                        {new Date(n.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </Wrapper>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* User menu */}
      {user ? (
        <div className="relative" ref={userRef}>
          <button
            onClick={() => setUserOpen(p => !p)}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-sm text-foreground hover:bg-accent transition-colors"
          >
            <div className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center">
              <span className="text-xs font-medium text-primary">{user.name.charAt(0).toUpperCase()}</span>
            </div>
            <span className="max-w-24 truncate">{user.name}</span>
            <ChevronDown className="w-3 h-3 text-muted-foreground" />
          </button>

          {userOpen && (
            <div className="absolute right-0 top-full mt-1 w-44 bg-card border border-border rounded-lg shadow-lg z-50 overflow-hidden">
              <Link
                href="/teams"
                onClick={() => setUserOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-accent transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                My Teams
              </Link>
              <div className="border-t border-border" />
              <button
                onClick={logout}
                className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-accent transition-colors w-full text-left"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      ) : (
        <Link
          href="/login"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <User className="w-3.5 h-3.5" />
          Sign In
        </Link>
      )}
      </div>
    </header>
  )
}
