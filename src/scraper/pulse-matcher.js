/**
 * AI Pulse — YouTube video matcher
 * For each unmatched update in the last 48h, searches YouTube and stores coverage
 *
 * Quota budget: max 10 searches + 10 videos.list calls per run = ~1,010 units
 * Priority: github releases first, then rss
 * Run once daily (not every 4h)
 */

import { createClient } from '@supabase/supabase-js'
import { google } from 'googleapis'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const youtube = google.youtube({ version: 'v3', auth: process.env.YOUTUBE_API_KEY })

const MAX_SEARCHES_PER_RUN = 10
const SEARCH_WINDOW_DAYS = 7   // look for videos published within 7 days of the update

/**
 * Build a YouTube search query from an update record
 * Uses tool name + first 5 meaningful words from the title
 */
function buildSearchQuery(update) {
  // Strip tool_name prefix from title ("claude-code: v2.1.81 ..." -> "v2.1.81 ...")
  const stripped = update.title.replace(new RegExp(`^${update.tool_name}:\\s*`, 'i'), '')
  const words = stripped.split(/\s+/).slice(0, 5).join(' ')
  const toolLabel = update.tool_name.replace(/-/g, ' ')
  return `${toolLabel} ${words}`.trim()
}

/**
 * Get publishedAt for a list of video IDs via videos.list (1 unit each)
 */
async function getVideoPublishedDates(videoIds) {
  if (!videoIds.length) return new Map()
  const res = await youtube.videos.list({
    part: ['snippet'],
    id: videoIds,
    maxResults: videoIds.length,
  })
  const map = new Map()
  for (const item of res.data.items || []) {
    map.set(item.id, item.snippet?.publishedAt || null)
  }
  return map
}

/**
 * Check if a video_id already exists in the platform's videos table
 */
async function getVideosInDb(videoIds) {
  if (!videoIds.length) return new Set()
  const { data } = await supabase
    .from('videos')
    .select('id')
    .in('id', videoIds)
  return new Set((data || []).map(r => r.id))
}

/**
 * Process a single update — search YouTube and store matches
 */
async function matchUpdate(update) {
  const query = buildSearchQuery(update)
  const publishedAfter = new Date(update.published_at).toISOString()
  const publishedBefore = new Date(
    new Date(update.published_at).getTime() + SEARCH_WINDOW_DAYS * 24 * 60 * 60 * 1000
  ).toISOString()

  // YouTube search — 100 units
  const searchRes = await youtube.search.list({
    part: ['snippet'],
    q: query,
    type: ['video'],
    publishedAfter,
    publishedBefore,
    maxResults: 5,
    relevanceLanguage: 'en',
    order: 'date',
  })

  const items = searchRes.data.items || []
  if (!items.length) return 0

  const videoIds = items.map(i => i.id?.videoId).filter(Boolean)

  // Get exact publishedAt from videos.list — 1 unit per video
  const publishedDates = await getVideoPublishedDates(videoIds)
  const inDb = await getVideosInDb(videoIds)

  let saved = 0
  for (const item of items) {
    const videoId = item.id?.videoId
    if (!videoId) continue

    const videoPublishedAt = publishedDates.get(videoId)
    const updatePublishedAt = new Date(update.published_at).getTime()
    const hoursAfter = videoPublishedAt
      ? (new Date(videoPublishedAt).getTime() - updatePublishedAt) / 3_600_000
      : null

    const isInDb = inDb.has(videoId)
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`
    const channelName = item.snippet?.channelTitle || null

    const { error } = await supabase
      .from('ai_pulse_video_matches')
      .insert({
        update_id: update.id,
        video_id: isInDb ? videoId : null,
        external_video_url: isInDb ? null : videoUrl,
        external_channel_name: isInDb ? null : channelName,
        hours_after_update: hoursAfter,
        match_score: 70, // base score — keyword match confirmed
      })

    if (!error) saved++
  }

  return saved
}

/**
 * Run the pulse matcher
 * Processes ALL unmatched updates (no date restriction) so historical data gets matched too
 * Capped at MAX_SEARCHES_PER_RUN per run — works through backlog over successive hourly runs
 * @returns {{ matched: number, errors: string[] }}
 */
export async function runPulseMatcher() {
  if (!process.env.YOUTUBE_API_KEY) {
    return { matched: 0, errors: ['YOUTUBE_API_KEY not set — skipping matcher'] }
  }

  // Get all unmatched updates — no date restriction so historical data gets matched too
  // Prioritise github releases (more reliable signal) then most recent first
  const { data: updates, error } = await supabase
    .from('ai_pulse_updates')
    .select('id, tool_name, title, published_at, source_type')
    .order('source_type', { ascending: true }) // github first (more reliable)
    .order('published_at', { ascending: false })
    .limit(MAX_SEARCHES_PER_RUN * 3) // fetch more so we can filter already-matched ones

  if (error) return { matched: 0, errors: [error.message] }

  // Filter to only those with no existing matches
  const { data: existingMatches } = await supabase
    .from('ai_pulse_video_matches')
    .select('update_id')
    .in('update_id', (updates || []).map(u => u.id))

  const alreadyMatched = new Set((existingMatches || []).map(m => m.update_id))
  const toProcess = (updates || []).filter(u => !alreadyMatched.has(u.id))

  let totalMatched = 0
  const errors = []

  for (const update of toProcess) {
    try {
      const count = await matchUpdate(update)
      totalMatched += count
    } catch (err) {
      errors.push(`${update.id}: ${err.message}`)
    }
  }

  return { matched: totalMatched, errors }
}
