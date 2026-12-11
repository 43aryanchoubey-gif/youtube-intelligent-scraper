export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { getInterests } from '@/lib/interests'
import { SettingsClient } from './SettingsClient'

export interface Project {
  name: string
  path: string
  description: string
  active: boolean
}

async function getProjects(): Promise<Project[]> {
  try {
    const { data } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'user_projects')
      .single()
    if (data?.value) return JSON.parse(data.value) as Project[]
  } catch {
    // fall through
  }
  return []
}

export default async function SettingsPage() {
  const user = await getSessionUser()
  if (!user) redirect('/login')

  let projects: Project[] = []
  let interests: string[] = []

  try {
    ;[projects, interests] = await Promise.all([getProjects(), getInterests(user.id)])
  } catch (err) {
    console.error('[/settings] Failed to load:', err)
  }

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Configure your projects and learning interests for AI analysis.
        </p>
      </div>
      <SettingsClient projects={projects} interests={interests} />
    </div>
  )
}
