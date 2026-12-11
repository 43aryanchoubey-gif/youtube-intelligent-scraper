import { supabase } from './supabase'

// ─── Types ─────────────────────────────────────────────────────────────────

export interface Channel {
  id: string
  name: string
  url: string
  thumbnail_url: string | null
  subscriber_count: number | null
  video_count: number | null
  description: string | null
  last_scraped: string | null
  created_at: string
}

export interface Video {
  id: string
  channel_id: string
  channel_name: string
  title: string
  description: string | null
  duration: number | null
  views: number | null
  likes: number | null
  upload_date: string | null
  thumbnail_url: string | null
  url: string
  language: string | null
  tags: string | null
  created_at: string
  // Joined fields from relevance_scores
  score?: number | null
  estimated_learning_value?: string | null
  key_topics?: string | null
  watch_priority?: number | null
  reasoning?: string | null
  prerequisites?: string | null
  key_takeaways?: string | null
  user_interests?: string | null
  watched?: number
  composite_score?: number | null
}

export interface Transcript {
  id: number
  video_id: string
  full_text: string
  language: string | null
  word_count: number | null
  is_auto_generated: boolean
  created_at: string
}

export interface RelevanceScore {
  id: number
  video_id: string
  score: number
  user_interests: string | null
  key_topics: string | null
  reasoning: string | null
  watch_priority: number | null
  estimated_learning_value: string | null
  prerequisites: string | null
  key_takeaways: string | null
  created_at: string
}

export interface WatchHistoryEntry {
  id: number
  video_id: string
  watched_at: string
  completed: boolean
  rating: number | null
  notes: string | null
  // Joined fields
  title?: string
  url?: string
  channel_name?: string
  thumbnail_url?: string
  score?: number | null
}

export interface DbStats {
  total_channels: number
  total_videos: number
  total_transcripts: number
  total_analyzed: number
  total_watched: number
  avg_relevance_score: number | null
}

export interface VideoFilters {
  channel_id?: string
  min_score?: number
  max_score?: number
  min_duration?: number
  max_duration?: number
  level?: string
  has_transcript?: boolean
  search?: string
  sort?: 'score' | 'date' | 'views' | 'duration'
  page?: number
  limit?: number
  user_id?: string
}

// ─── Channel Queries ────────────────────────────────────────────────────────

export async function getAllChannels(): Promise<Channel[]> {
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .order('last_scraped', { ascending: false, nullsFirst: false })
  if (error) throw error
  return data || []
}

export async function getChannelById(id: string): Promise<Channel | undefined> {
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .eq('id', id)
    .single()
  if (error && error.code !== 'PGRST116') throw error
  return data || undefined
}

export async function deleteChannel(id: string): Promise<void> {
  const { error } = await supabase.from('channels').delete().eq('id', id)
  if (error) throw error
}

// ─── Video Queries ──────────────────────────────────────────────────────────

export async function getVideos(filters: VideoFilters = {}): Promise<{ videos: Video[]; total: number }> {
  const {
    channel_id,
    min_score,
    max_score,
    min_duration,
    max_duration,
    level,
    has_transcript,
    search,
    sort = 'date',
    page = 1,
    limit = 50,
    user_id,
  } = filters

  const safeLimit = Math.min(200, Math.max(1, limit))
  const offset = (Math.max(1, page) - 1) * safeLimit

  const [videosResult, countResult] = await Promise.all([
    supabase.rpc('get_videos', {
      p_channel_id: channel_id || null,
      p_min_score: min_score ?? null,
      p_max_score: max_score ?? null,
      p_min_duration: min_duration ?? null,
      p_max_duration: max_duration ?? null,
      p_level: level || null,
      p_has_transcript: has_transcript ?? null,
      p_search: search || null,
      p_sort: sort,
      p_limit: safeLimit,
      p_offset: offset,
      p_user_id: user_id || null,
    }),
    supabase.rpc('count_videos', {
      p_channel_id: channel_id || null,
      p_min_score: min_score ?? null,
      p_max_score: max_score ?? null,
      p_min_duration: min_duration ?? null,
      p_max_duration: max_duration ?? null,
      p_level: level || null,
      p_has_transcript: has_transcript ?? null,
      p_search: search || null,
      p_user_id: user_id || null,
    }),
  ])

  if (videosResult.error) throw videosResult.error
  if (countResult.error) throw countResult.error

  return {
    videos: (videosResult.data || []) as Video[],
    total: (countResult.data as number) || 0,
  }
}

export async function getVideoById(id: string, userId?: string): Promise<Video | undefined> {
  const { data: videoData, error: videoError } = await supabase
    .from('videos')
    .select('*, channels(name)')
    .eq('id', id)
    .single()
  if (videoError && videoError.code !== 'PGRST116') throw videoError
  if (!videoData) return undefined

  let scoreQuery = supabase
    .from('relevance_scores')
    .select('score, estimated_learning_value, key_topics, watch_priority, reasoning, prerequisites, key_takeaways, user_interests')
    .eq('video_id', id)
  if (userId) scoreQuery = scoreQuery.eq('user_id', userId)
  const { data: scoreData } = await scoreQuery.single()

  let watchQuery = supabase
    .from('watch_history')
    .select('id', { count: 'exact', head: true })
    .eq('video_id', id)
    .eq('completed', true)
  if (userId) watchQuery = watchQuery.eq('user_id', userId)
  const { count: watchedCount } = await watchQuery

  const channel = videoData.channels as { name: string } | null
  return {
    ...videoData,
    channel_name: channel?.name || '',
    channels: undefined,
    score: scoreData?.score ?? null,
    estimated_learning_value: scoreData?.estimated_learning_value ?? null,
    key_topics: scoreData?.key_topics ?? null,
    watch_priority: scoreData?.watch_priority ?? null,
    reasoning: scoreData?.reasoning ?? null,
    prerequisites: scoreData?.prerequisites ?? null,
    key_takeaways: scoreData?.key_takeaways ?? null,
    user_interests: scoreData?.user_interests ?? null,
    watched: watchedCount || 0,
  } as Video
}

export async function getVideosByChannel(channelId: string): Promise<Video[]> {
  const { data, error } = await supabase
    .from('videos')
    .select('*, channels(name), relevance_scores(score, estimated_learning_value)')
    .eq('channel_id', channelId)
    .order('upload_date', { ascending: false })
  if (error) throw error

  return (data || []).map((v: any) => ({
    ...v,
    channel_name: v.channels?.name || '',
    score: v.relevance_scores?.[0]?.score ?? null,
    estimated_learning_value: v.relevance_scores?.[0]?.estimated_learning_value ?? null,
    channels: undefined,
    relevance_scores: undefined,
  })) as Video[]
}

// ─── Transcript Queries ─────────────────────────────────────────────────────

export async function getTranscript(videoId: string): Promise<Transcript | undefined> {
  const { data, error } = await supabase
    .from('transcripts')
    .select('*')
    .eq('video_id', videoId)
    .single()
  if (error && error.code !== 'PGRST116') throw error
  return data || undefined
}

// ─── Relevance Queries ──────────────────────────────────────────────────────

/** Returns true if the user has any relevance scores of their own. */
export async function userHasScores(userId: string): Promise<boolean> {
  const { count } = await supabase
    .from('relevance_scores')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
  return (count ?? 0) > 0
}

export async function getTopRecommendations(limit = 50, excludeWatched = false, minScore = 60, userId?: string): Promise<Video[]> {
  const { data, error } = await supabase.rpc('get_top_recommendations', {
    p_limit: limit,
    p_exclude_watched: excludeWatched,
    p_min_score: minScore,
    p_user_id: userId || null,
  })
  if (error) throw error
  return (data || []) as Video[]
}

export async function getInterestsLastUpdated(): Promise<string | null> {
  const { data } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'interests_updated_at')
    .single()
  return data?.value ?? null
}

export async function isAnalysisStale(): Promise<boolean> {
  const interestsUpdated = await getInterestsLastUpdated()
  if (!interestsUpdated) return false
  const { data } = await supabase
    .from('relevance_scores')
    .select('created_at')
    .order('created_at', { ascending: false })
    .limit(1)
    .single()
  if (!data?.created_at) return false
  return new Date(interestsUpdated) > new Date(data.created_at)
}

export async function getAnalysisStatus(userId?: string): Promise<{
  total: number
  analyzed: number
  unanalyzed: number
  transcripts: number
  missing_transcripts: number
}> {
  let analyzedQuery = supabase.from('relevance_scores').select('id', { count: 'exact', head: true })
  if (userId) analyzedQuery = analyzedQuery.or(`user_id.eq.${userId},user_id.is.null`)

  const [videosResult, analyzedResult, transcriptsResult] = await Promise.all([
    supabase.from('videos').select('id', { count: 'exact', head: true }),
    analyzedQuery,
    supabase.from('transcripts').select('id', { count: 'exact', head: true }),
  ])

  const total = videosResult.count || 0
  const analyzed = analyzedResult.count || 0
  const transcripts = transcriptsResult.count || 0

  return {
    total,
    analyzed,
    unanalyzed: total - analyzed,
    transcripts,
    missing_transcripts: total - transcripts,
  }
}

export async function getTopics(): Promise<Array<{ topic: string; count: number }>> {
  const { data, error } = await supabase
    .from('relevance_scores')
    .select('key_topics')
    .not('key_topics', 'is', null)
    .gte('score', 40)
  if (error) throw error

  const topicMap = new Map<string, number>()
  for (const row of data || []) {
    try {
      const topics: string[] = JSON.parse(row.key_topics)
      for (const t of topics) {
        topicMap.set(t, (topicMap.get(t) || 0) + 1)
      }
    } catch {
      // Skip malformed JSON
    }
  }

  return Array.from(topicMap.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 50)
}

// ─── Watch History Queries ───────────────────────────────────────────────────

export async function getWatchHistory(userId: string, limit?: number): Promise<WatchHistoryEntry[]> {
  let query = supabase
    .from('watch_history')
    .select('*, videos(title, url, thumbnail_url, channels(name), relevance_scores(score, user_id))')
    .eq('user_id', userId)
    .order('watched_at', { ascending: false })

  if (limit) {
    query = query.limit(limit)
  }

  const { data, error } = await query
  if (error) throw error

  return (data || []).map((w: any) => {
    const scores: Array<{ score: number; user_id: string }> = w.videos?.relevance_scores ?? []
    const userScore = scores.find((s) => s.user_id === userId) ?? scores[0] ?? null
    return {
      id: w.id,
      video_id: w.video_id,
      watched_at: w.watched_at,
      completed: w.completed,
      rating: w.rating,
      notes: w.notes,
      title: w.videos?.title,
      url: w.videos?.url,
      thumbnail_url: w.videos?.thumbnail_url,
      channel_name: w.videos?.channels?.name,
      score: userScore?.score ?? null,
    }
  }) as WatchHistoryEntry[]
}

export async function markWatched(videoId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('watch_history')
    .upsert(
      { video_id: videoId, user_id: userId, completed: true, watched_at: new Date().toISOString() },
      { onConflict: 'video_id,user_id' }
    )
  if (error) throw error
}

export async function unmarkWatched(videoId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('watch_history')
    .delete()
    .eq('video_id', videoId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function updateWatchEntry(videoId: string, userId: string, rating: number | null, notes: string | null): Promise<void> {
  const { error } = await supabase
    .from('watch_history')
    .update({ rating, notes })
    .eq('video_id', videoId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function isWatched(videoId: string, userId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('watch_history')
    .select('id', { count: 'exact', head: true })
    .eq('video_id', videoId)
    .eq('user_id', userId)
    .eq('completed', true)
  if (error) throw error
  return (count || 0) > 0
}

// ─── Stats Queries ───────────────────────────────────────────────────────────

export async function getStats(userId?: string): Promise<DbStats> {
  const analyzedQuery = userId
    ? supabase.from('relevance_scores').select('id', { count: 'exact', head: true }).or(`user_id.eq.${userId},user_id.is.null`)
    : supabase.from('relevance_scores').select('id', { count: 'exact', head: true })
  const watchedQuery = userId
    ? supabase.from('watch_history').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('completed', true)
    : supabase.from('watch_history').select('id', { count: 'exact', head: true }).eq('completed', true)
  const avgQuery = userId
    ? supabase.from('relevance_scores').select('score').or(`user_id.eq.${userId},user_id.is.null`)
    : supabase.from('relevance_scores').select('score')

  const [channels, videos, transcripts, analyzed, watched, avgScore] = await Promise.all([
    supabase.from('channels').select('id', { count: 'exact', head: true }),
    supabase.from('videos').select('id', { count: 'exact', head: true }),
    supabase.from('transcripts').select('id', { count: 'exact', head: true }),
    analyzedQuery,
    watchedQuery,
    avgQuery,
  ])

  const scores = (avgScore.data || []).map((r: any) => r.score as number)
  const avg = scores.length
    ? scores.reduce((a, b) => a + b, 0) / scores.length
    : null

  return {
    total_channels: channels.count || 0,
    total_videos: videos.count || 0,
    total_transcripts: transcripts.count || 0,
    total_analyzed: analyzed.count || 0,
    total_watched: watched.count || 0,
    avg_relevance_score: avg,
  }
}

// ─── Export Queries ──────────────────────────────────────────────────────────

export async function getAllVideosForExport(userId?: string): Promise<Video[]> {
  const query = supabase
    .from('videos')
    .select('*, channels(name), relevance_scores(score, estimated_learning_value, key_topics, reasoning, user_id)')

  const { data, error } = await query
  if (error) throw error

  return (data || [])
    .map((v: any) => {
      const scores: any[] = v.relevance_scores ?? []
      const userScore = userId ? (scores.find((s: any) => s.user_id === userId) ?? scores[0] ?? null) : (scores[0] ?? null)
      return {
        ...v,
        channel_name: v.channels?.name || '',
        score: userScore?.score ?? null,
        estimated_learning_value: userScore?.estimated_learning_value ?? null,
        key_topics: userScore?.key_topics ?? null,
        reasoning: userScore?.reasoning ?? null,
        channels: undefined,
        relevance_scores: undefined,
      }
    })
    .sort((a: Video, b: Video) => (b.score ?? 0) - (a.score ?? 0)) as Video[]
}
