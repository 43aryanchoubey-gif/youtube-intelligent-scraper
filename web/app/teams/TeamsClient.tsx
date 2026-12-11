'use client'

import { useState } from 'react'
import { Users, Plus, UserPlus, Trash2, Crown, Shield, User, Link2, Copy, Check, LogIn, Clock, X } from 'lucide-react'

interface Member {
  id: string
  email: string
  name: string
  role: string
  joined_at: string
}

interface Team {
  id: string
  name: string
  owner_id: string
  invite_code?: string
  role: string
  members?: Member[]
}

interface PendingInvite {
  email: string
  role: string
  invited_at: string
}

interface Props {
  initialTeams: Team[]
  currentUserId: string
}

export function TeamsClient({ initialTeams, currentUserId }: Props) {
  const [teams, setTeams] = useState<Team[]>(initialTeams)
  const [selected, setSelected] = useState<Team | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([])
  const [newTeamName, setNewTeamName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('member')
  const [creating, setCreating] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [joining, setJoining] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [joinError, setJoinError] = useState('')

  async function selectTeam(team: Team) {
    try {
      const res = await fetch(`/api/teams/${team.id}`)
      if (!res.ok) { setError('Failed to load team'); return }
      const data = await res.json()
      setSelected({ ...team, ...data.team })
      setMembers(data.members ?? [])
      setPendingInvites(data.pending ?? [])
      setError('')
    } catch {
      setError('Failed to load team')
    }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault()
    if (!newTeamName.trim()) return
    setCreating(true)
    const res = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newTeamName.trim() }),
    })
    const data = await res.json()
    setCreating(false)
    if (res.ok) {
      const t = { ...data.team, role: 'admin' }
      setTeams(prev => [...prev, t])
      setNewTeamName('')
      selectTeam(t)
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault()
    if (!selected || !inviteEmail.trim()) return
    setInviting(true)
    setError('')
    const res = await fetch(`/api/teams/${selected.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
    })
    const data = await res.json()
    setInviting(false)
    if (res.ok) {
      if (data.member) {
        setMembers(prev => [...prev.filter(m => m.id !== data.member.id), data.member])
      } else if (data.pending) {
        setPendingInvites(prev => [...prev.filter(p => p.email !== data.pending.email), data.pending])
      }
      setInviteEmail('')
    } else {
      setError(data.error ?? 'Failed to add member')
    }
  }

  async function joinTeam(e: React.FormEvent) {
    e.preventDefault()
    if (!joinCode.trim()) return
    setJoining(true)
    setJoinError('')
    const res = await fetch('/api/teams/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: joinCode.trim() }),
    })
    const data = await res.json()
    setJoining(false)
    if (res.ok || data.alreadyMember) {
      const t = { ...data.team, role: 'member' }
      setTeams(prev => prev.some(x => x.id === t.id) ? prev : [...prev, t])
      setJoinCode('')
      if (!data.alreadyMember) selectTeam(t)
    } else {
      setJoinError(data.error ?? 'Invalid code')
    }
  }

  function copyCode(code: string) {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  async function removeMember(userId: string) {
    if (!selected) return
    try {
      const res = await fetch(`/api/teams/${selected.id}/members`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      })
      if (res.ok) setMembers(prev => prev.filter(m => m.id !== userId))
      else setError('Failed to remove member')
    } catch {
      setError('Failed to remove member')
    }
  }

  async function cancelInvite(email: string) {
    if (!selected) return
    await fetch(`/api/teams/${selected.id}/pending?email=${encodeURIComponent(email)}`, { method: 'DELETE' })
    setPendingInvites(prev => prev.filter(p => p.email !== email))
  }

  function roleIcon(role: string) {
    if (role === 'admin') return <Crown className="w-3.5 h-3.5 text-amber-500" />
    if (role === 'member') return <User className="w-3.5 h-3.5 text-muted-foreground" />
    return <Shield className="w-3.5 h-3.5 text-blue-500" />
  }

  const canManage = selected && (selected.role === 'admin' || selected.owner_id === currentUserId)

  return (
    <div className="flex h-full">
      {/* Team list */}
      <div className="w-64 flex-none border-r border-border flex flex-col">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Users className="w-4 h-4" /> Teams
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {teams.map(team => (
            <button
              key={team.id}
              onClick={() => selectTeam(team)}
              className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                selected?.id === team.id
                  ? 'bg-primary/10 text-primary font-medium'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              <span className="truncate block">{team.name}</span>
              <span className="text-xs capitalize opacity-60">{team.role}</span>
            </button>
          ))}
          {teams.length === 0 && (
            <p className="text-xs text-muted-foreground px-3 py-4 text-center">No teams yet</p>
          )}
        </div>

        <div className="p-3 border-t border-border space-y-2">
          <form onSubmit={createTeam} className="flex gap-1.5">
            <input
              value={newTeamName}
              onChange={e => setNewTeamName(e.target.value)}
              placeholder="New team name"
              className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
            <button
              type="submit"
              disabled={creating || !newTeamName.trim()}
              className="p-1.5 rounded-md bg-primary text-primary-foreground disabled:opacity-50 hover:bg-primary/90 transition-colors"
              title="Create team"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
          <form onSubmit={joinTeam} className="flex gap-1.5">
            <input
              value={joinCode}
              onChange={e => setJoinCode(e.target.value)}
              placeholder="Join with code…"
              className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
            />
            <button
              type="submit"
              disabled={joining || !joinCode.trim()}
              className="p-1.5 rounded-md border border-border text-muted-foreground hover:bg-accent disabled:opacity-50 transition-colors"
              title="Join team"
            >
              <LogIn className="w-3.5 h-3.5" />
            </button>
          </form>
          {joinError && <p className="text-[10px] text-red-500">{joinError}</p>}
        </div>
      </div>

      {/* Team detail */}
      {selected ? (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-lg">
            <h1 className="text-xl font-semibold text-foreground mb-1">{selected.name}</h1>
            <p className="text-sm text-muted-foreground">{members.length} member{members.length !== 1 ? 's' : ''}</p>

            {/* Invite code */}
            {selected.invite_code && (
              <div className="mt-3 mb-6 flex items-center gap-2 p-3 rounded-lg bg-muted/50 border border-border">
                <Link2 className="w-4 h-4 text-muted-foreground flex-none" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-muted-foreground">Invite code — share with teammates</p>
                  <p className="text-sm font-mono font-semibold text-foreground tracking-widest">{selected.invite_code}</p>
                </div>
                <button
                  onClick={() => copyCode(selected.invite_code!)}
                  className="p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                  title="Copy code"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
            {!selected.invite_code && <div className="mb-6" />}

            {canManage && (
              <div className="bg-card border border-border rounded-lg p-4 mb-6">
                <h3 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                  <UserPlus className="w-4 h-4" /> Add Member
                </h3>
                <form onSubmit={invite} className="flex gap-2">
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="Email address"
                    className="flex-1 px-3 py-1.5 rounded-md border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
                  />
                  <select
                    value={inviteRole}
                    onChange={e => setInviteRole(e.target.value)}
                    className="px-2 py-1.5 rounded-md border border-border bg-background text-sm text-foreground focus:outline-none"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button
                    type="submit"
                    disabled={inviting || !inviteEmail.trim()}
                    className="px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-sm disabled:opacity-50 hover:bg-primary/90 transition-colors"
                  >
                    {inviting ? '…' : 'Add'}
                  </button>
                </form>
                {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
              </div>
            )}

            {pendingInvites.length > 0 && (
              <div className="mb-4">
                <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <Clock className="w-3 h-3" /> Pending Invites
                </h4>
                <div className="space-y-2">
                  {pendingInvites.map(invite => (
                    <div
                      key={invite.email}
                      className="flex items-center gap-3 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 rounded-lg"
                    >
                      <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center flex-none">
                        <Clock className="w-4 h-4 text-amber-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-foreground truncate">{invite.email}</p>
                        <p className="text-xs text-amber-600 dark:text-amber-400">Awaiting registration · {invite.role}</p>
                      </div>
                      {canManage && (
                        <button
                          onClick={() => cancelInvite(invite.email)}
                          className="p-1 rounded text-muted-foreground hover:text-red-500 transition-colors"
                          title="Cancel invite"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              {members.map(member => (
                <div
                  key={member.id}
                  className="flex items-center gap-3 p-3 bg-card border border-border rounded-lg"
                >
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-none">
                    <span className="text-sm font-medium text-primary">
                      {member.name?.charAt(0).toUpperCase() ?? '?'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{member.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{member.email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {roleIcon(member.role)}
                    <span className="text-xs text-muted-foreground capitalize">{member.role}</span>
                  </div>
                  {canManage && member.id !== currentUserId && (
                    <button
                      onClick={() => removeMember(member.id)}
                      className="p-1 rounded text-muted-foreground hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground">Select a team or create one</p>
          </div>
        </div>
      )}
    </div>
  )
}
