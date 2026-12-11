import { supabase } from './supabase'

export interface TimestampEntry {
  time: string
  seconds: number
  topic: string
  relevance: string
}

export interface LearningPathVideo {
  id: string
  title: string
  channel: string
  score: number
  duration_mins: number
  why_now: string
  order_reason: string
}

export interface LearningPathWeek {
  week: number
  theme: string
  total_minutes: number
  videos: LearningPathVideo[]
}

export interface LearningPlan {
  weeks: LearningPathWeek[]
  backlog: { id: string; title: string; score: number; defer_reason: string }[]
  totalVideos: number
  totalMinutes: number
  generatedAt: string
  storedAt?: string
}

export async function getLearningPath(): Promise<LearningPlan | null> {
  const { data } = await supabase
    .from('settings')
    .select('value, updated_at')
    .eq('key', 'learning_path')
    .single()

  if (!data) return null
  try {
    return { ...JSON.parse(data.value), storedAt: data.updated_at }
  } catch {
    return null
  }
}
