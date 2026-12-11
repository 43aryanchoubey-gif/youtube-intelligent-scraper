import 'server-only'
import { supabase } from './supabase'

async function getDefaultInterestsFromDb(): Promise<string[]> {
  try {
    const { data } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'default_interests')
      .single()
    if (data?.value) return JSON.parse(data.value) as string[]
  } catch { /* fall through */ }
  return []
}

async function getDefaultWorkContextFromDb(): Promise<string> {
  try {
    const { data } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'default_work_context')
      .single()
    if (data?.value) return data.value as string
  } catch { /* fall through */ }
  return ''
}

export async function getInterests(userId: string): Promise<string[]> {
  try {
    const { data } = await supabase
      .from('user_settings')
      .select('value')
      .eq('user_id', userId)
      .eq('key', 'interests')
      .single()
    if (data?.value) return JSON.parse(data.value) as string[]
  } catch { /* fall through */ }
  return getDefaultInterestsFromDb()
}

export async function getDefaultWorkContext(): Promise<string> {
  return getDefaultWorkContextFromDb()
}

export async function getWorkContext(userId: string): Promise<string> {
  try {
    const { data } = await supabase
      .from('user_settings')
      .select('value')
      .eq('user_id', userId)
      .eq('key', 'work_context')
      .single()
    return data?.value ?? ''
  } catch {
    return ''
  }
}

export async function saveWorkContext(userId: string, context: string): Promise<void> {
  await supabase.from('user_settings').upsert(
    { user_id: userId, key: 'work_context', value: context.trim().slice(0, 1000) },
    { onConflict: 'user_id,key' }
  )
}

export async function getPipelineLastRun(): Promise<{
  lastRun: string | null
  summary: { scraped: number; transcripts: number; analysed: number } | null
}> {
  try {
    const [runResult, summaryResult] = await Promise.all([
      supabase.from('settings').select('value').eq('key', 'pipeline_last_run').single(),
      supabase.from('settings').select('value').eq('key', 'pipeline_last_summary').single(),
    ])
    return {
      lastRun: runResult.data?.value ?? null,
      summary: summaryResult.data?.value ? JSON.parse(summaryResult.data.value) : null,
    }
  } catch {
    return { lastRun: null, summary: null }
  }
}

export async function saveInterests(userId: string, interests: string[]): Promise<void> {
  await supabase.from('user_settings').upsert(
    { user_id: userId, key: 'interests', value: JSON.stringify(interests) },
    { onConflict: 'user_id,key' }
  )
}

export interface RefinementData {
  goals: string[]
  roadblocks: string[]
  priorKnowledge: string[]
  skillLevel: '' | 'beginner' | 'intermediate' | 'advanced'
  maxDuration: number
  minDuration: number
  recencyDays: number
  minViews: number
}

const DEFAULT_REFINEMENT: RefinementData = {
  goals: [],
  roadblocks: [],
  priorKnowledge: [],
  skillLevel: '',
  maxDuration: 0,
  minDuration: 0,
  recencyDays: 0,
  minViews: 0,
}

export async function getRefinement(userId: string): Promise<RefinementData> {
  try {
    const { data } = await supabase
      .from('user_settings')
      .select('value')
      .eq('user_id', userId)
      .eq('key', 'refinement')
      .single()
    if (data?.value) return { ...DEFAULT_REFINEMENT, ...JSON.parse(data.value) }
  } catch { /* fall through */ }
  return DEFAULT_REFINEMENT
}

export async function saveRefinement(userId: string, refinement: Partial<RefinementData>): Promise<void> {
  const clean: RefinementData = {
    goals: Array.isArray(refinement.goals) ? refinement.goals : [],
    roadblocks: Array.isArray(refinement.roadblocks) ? refinement.roadblocks : [],
    priorKnowledge: Array.isArray(refinement.priorKnowledge) ? refinement.priorKnowledge : [],
    skillLevel: (typeof refinement.skillLevel === 'string' ? refinement.skillLevel : '') as RefinementData['skillLevel'],
    maxDuration: typeof refinement.maxDuration === 'number' ? refinement.maxDuration : 0,
    minDuration: typeof refinement.minDuration === 'number' ? refinement.minDuration : 0,
    recencyDays: typeof refinement.recencyDays === 'number' ? refinement.recencyDays : 0,
    minViews: typeof refinement.minViews === 'number' ? refinement.minViews : 0,
  }
  await supabase.from('user_settings').upsert(
    { user_id: userId, key: 'refinement', value: JSON.stringify(clean) },
    { onConflict: 'user_id,key' }
  )
}
