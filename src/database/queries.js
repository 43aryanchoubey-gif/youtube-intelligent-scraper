/**
 * Database Query Functions
 * Supabase-backed async operations for the Node.js scraper pipeline.
 * All functions return Promises.
 */

import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config()

let _supabase = null

function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) {
      throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env')
    }
    _supabase = createClient(url, key, { auth: { persistSession: false } })
  }
  return _supabase
}

// ─── Channel Queries ─────────────────────────────────────────────────────────

export async function upsertChannel(channel) {
  const supabase = getSupabase()
  const { error } = await supabase.from('channels').upsert(channel, { onConflict: 'id' })
  if (error) throw error
}

export async function getChannelById(id) {
  const supabase = getSupabase()
  const { data, error } = await supabase.from('channels').select('*').eq('id', id).single()
  if (error && error.code !== 'PGRST116') throw error
  return data || null
}

export async function getAllChannels() {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .order('last_scraped', { ascending: false, nullsFirst: false })
  if (error) throw error
  return data || []
}

export async function updateChannelLastScraped(id, lastScraped) {
  const supabase = getSupabase()
  const { error } = await supabase.from('channels').update({ last_scraped: lastScraped }).eq('id', id)
  if (error) throw error
}

// ─── Video Queries ────────────────────────────────────────────────────────────

export async function upsertVideo(video) {
  const supabase = getSupabase()
  const { error } = await supabase.from('videos').upsert(video, { onConflict: 'id' })
  if (error) throw error
}

export async function getVideoById(id) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('videos')
    .select('*, channels(name)')
    .eq('id', id)
    .single()
  if (error && error.code !== 'PGRST116') throw error
  return data || null
}

export async function getVideosByChannelId(channelId) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('videos')
    .select('*')
    .eq('channel_id', channelId)
    .order('upload_date', { ascending: false })
  if (error) throw error
  return data || []
}

export async function countVideosByChannelId(channelId) {
  const supabase = getSupabase()
  const { count, error } = await supabase
    .from('videos')
    .select('id', { count: 'exact', head: true })
    .eq('channel_id', channelId)
  if (error) throw error
  return count || 0
}

// ─── Transcript Queries ───────────────────────────────────────────────────────

export async function upsertTranscript(transcript) {
  const supabase = getSupabase()
  const { error } = await supabase
    .from('transcripts')
    .upsert(transcript, { onConflict: 'video_id' })
  if (error) throw error
}

export async function getTranscriptByVideoId(videoId) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('transcripts')
    .select('*')
    .eq('video_id', videoId)
    .single()
  if (error && error.code !== 'PGRST116') throw error
  return data || null
}

export async function transcriptExists(videoId) {
  const supabase = getSupabase()
  const { count, error } = await supabase
    .from('transcripts')
    .select('id', { count: 'exact', head: true })
    .eq('video_id', videoId)
  if (error) throw error
  return (count || 0) > 0
}

// ─── Relevance Score Queries ──────────────────────────────────────────────────

export async function upsertRelevanceScore(relevanceScore) {
  const supabase = getSupabase()
  const { error } = await supabase
    .from('relevance_scores')
    .upsert(relevanceScore, { onConflict: 'video_id,user_id' })
  if (error) throw error
}

export async function getRelevanceScoreByVideoId(videoId) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('relevance_scores')
    .select('*')
    .eq('video_id', videoId)
    .single()
  if (error && error.code !== 'PGRST116') throw error
  return data || null
}

export async function getTopScores(limit = 20) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('relevance_scores')
    .select('*, videos(title, duration, views, upload_date, url, channels(name))')
    .order('score', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function getScoresByRange(minScore, maxScore) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('relevance_scores')
    .select('*, videos(title, duration, url, channels(name))')
    .gte('score', minScore)
    .lte('score', maxScore)
    .order('score', { ascending: false })
  if (error) throw error
  return data || []
}

// ─── Watch History Queries ────────────────────────────────────────────────────

export async function insertWatchHistory(entry) {
  const supabase = getSupabase()
  const { error } = await supabase.from('watch_history').insert(entry)
  if (error) throw error
}

export async function markVideoWatched(videoId) {
  const supabase = getSupabase()
  const { error } = await supabase
    .from('watch_history')
    .upsert(
      { video_id: videoId, completed: true, watched_at: new Date().toISOString() },
      { onConflict: 'video_id' }
    )
  if (error) throw error
}

export async function getWatchHistoryByVideoId(videoId) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('watch_history')
    .select('*')
    .eq('video_id', videoId)
    .order('watched_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function getAllWatchHistory() {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('watch_history')
    .select('*, videos(title, url, channels(name))')
    .order('watched_at', { ascending: false })
  if (error) throw error
  return data || []
}

// ─── Settings Queries ────────────────────────────────────────────────────────

export async function getSettingValue(key) {
  const supabase = getSupabase()
  const { data } = await supabase.from('settings').select('value').eq('key', key).single()
  return data?.value ?? null
}

export async function setSettingValue(key, value) {
  const supabase = getSupabase()
  const { error } = await supabase
    .from('settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) throw error
}

// ─── Analysis Helpers ─────────────────────────────────────────────────────────

export async function getUnanalysedVideoIds(userId, limit) {
  const supabase = getSupabase()
  const { data: scored } = await supabase
    .from('relevance_scores')
    .select('video_id')
    .eq('user_id', userId)
  const scoredSet = new Set((scored || []).map(r => r.video_id))
  const fetchLimit = limit ? limit * 4 : 500
  const { data: videos, error } = await supabase
    .from('videos')
    .select('id')
    .order('created_at', { ascending: false })
    .limit(fetchLimit)
  if (error) throw error
  const ids = (videos || []).map(r => r.id).filter(id => !scoredSet.has(id))
  return limit ? ids.slice(0, limit) : ids
}

export async function getAllUsers() {
  const supabase = getSupabase()
  const { data, error } = await supabase.from('users').select('id, email, name')
  if (error) throw error
  return data || []
}

export async function getUserSettingValue(userId, key) {
  const supabase = getSupabase()
  const { data } = await supabase
    .from('user_settings')
    .select('value')
    .eq('user_id', userId)
    .eq('key', key)
    .single()
  return data?.value ?? null
}

// ─── Statistics Queries ───────────────────────────────────────────────────────

// Video ids that have no transcript yet (for `scrape transcripts`).
export async function getVideoIdsMissingTranscripts(limit) {
  const supabase = getSupabase()
  const { data: withT } = await supabase.from('transcripts').select('video_id')
  const haveSet = new Set((withT || []).map(r => r.video_id))
  const { data: videos, error } = await supabase
    .from('videos')
    .select('id')
    .order('created_at', { ascending: false })
    .limit(limit ? limit * 4 : 1000)
  if (error) throw error
  const ids = (videos || []).map(r => r.id).filter(id => !haveSet.has(id))
  return limit ? ids.slice(0, limit) : ids
}

// Video ids with no relevance score at all (any user) — for `analyze all`.
export async function getUnscoredVideoIds(limit) {
  const supabase = getSupabase()
  const { data: scored } = await supabase.from('relevance_scores').select('video_id')
  const scoredSet = new Set((scored || []).map(r => r.video_id))
  const { data: videos, error } = await supabase
    .from('videos')
    .select('id')
    .order('created_at', { ascending: false })
    .limit(limit ? limit * 4 : 1000)
  if (error) throw error
  const ids = (videos || []).map(r => r.id).filter(id => !scoredSet.has(id))
  return limit ? ids.slice(0, limit) : ids
}

// Scored videos with the full detail the export CLI needs, score >= minScore.
export async function getScoredVideos(minScore = 0) {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('relevance_scores')
    .select('score, key_topics, estimated_learning_value, watch_priority, prerequisites, key_takeaways, reasoning, videos(id, title, description, url, duration, views, upload_date, channels(name, url), transcripts(full_text))')
    .gte('score', minScore)
    .order('score', { ascending: false })
  if (error) throw error
  return data || []
}

export async function getOverviewStats() {
  const supabase = getSupabase()
  const [channels, videos, transcripts, analyzed, watched, avgScore] = await Promise.all([
    supabase.from('channels').select('id', { count: 'exact', head: true }),
    supabase.from('videos').select('id', { count: 'exact', head: true }),
    supabase.from('transcripts').select('id', { count: 'exact', head: true }),
    supabase.from('relevance_scores').select('id', { count: 'exact', head: true }),
    supabase.from('watch_history').select('id', { count: 'exact', head: true }),
    supabase.from('relevance_scores').select('score'),
  ])

  const scores = (avgScore.data || []).map(r => r.score)
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null

  return {
    total_channels: channels.count || 0,
    total_videos: videos.count || 0,
    total_transcripts: transcripts.count || 0,
    total_analyzed: analyzed.count || 0,
    total_watched: watched.count || 0,
    avg_relevance_score: avg,
  }
}
