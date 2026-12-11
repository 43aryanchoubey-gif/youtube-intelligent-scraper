import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { sendJobFailureAlert } from '../../lib/email'

// Reddit exposes any URL as JSON by appending `.json`. No auth, no quota.
// We pull the daily top posts for each sub, keep the highest upvoted ones,
// and upsert them into ai_pulse_updates. Dedup handled by UNIQUE(url).
const SUBREDDITS = [
  { sub: 'ClaudeAI',  tool: 'reddit-claudeai' },
  { sub: 'ChatGPT',   tool: 'reddit-chatgpt' },
  { sub: 'cursor',    tool: 'reddit-cursor' },
]

const TOP_N = 5
const FETCH_LIMIT = 25
const USER_AGENT = 'youtube-intelligent-scraper/1.0 (reddit-top-cron)'

type RedditPost = {
  title: string
  selftext: string
  permalink: string
  created_utc: number
  ups: number
  stickied: boolean
  over_18: boolean
  url_overridden_by_dest?: string
}

function buildSummary(post: RedditPost): string | null {
  const body = (post.selftext || '').trim()
  if (body) return body.slice(0, 500)
  if (post.url_overridden_by_dest) return `[Link] ${post.url_overridden_by_dest}`
  return null
}

async function retryFetch(url: string, opts: RequestInit, maxAttempts = 3): Promise<Response> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const res = await fetch(url, opts)
      if (res.ok || res.status === 404) return res
      if (i === maxAttempts - 1) return res
    } catch (err) {
      if (i === maxAttempts - 1) throw err
    }
    await new Promise(r => setTimeout(r, 1000 * Math.pow(2, i) + Math.random() * 500))
  }
  throw new Error('retryFetch: unreachable')
}

export default async () => {
  const startedAt = new Date()
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    console.error('[reddit-top-cron] Missing Supabase env vars — aborting')
    return
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  })

  const rows: Record<string, unknown>[] = []

  for (const { sub, tool } of SUBREDDITS) {
    try {
      const res = await retryFetch(
        `https://www.reddit.com/r/${sub}/top.json?t=day&limit=${FETCH_LIMIT}`,
        { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8_000) },
      )
      if (!res.ok) {
        console.warn(`[reddit-top-cron] r/${sub} returned ${res.status}`)
        continue
      }
      const data = (await res.json()) as { data?: { children?: Array<{ data: RedditPost }> } }
      const children = data?.data?.children ?? []

      const top = children
        .map(c => c.data)
        .filter(p => p && !p.stickied && !p.over_18)
        .sort((a, b) => (b.ups ?? 0) - (a.ups ?? 0))
        .slice(0, TOP_N)

      for (const post of top) {
        rows.push({
          tool_name: tool,
          title: post.title,
          summary: buildSummary(post),
          url: `https://www.reddit.com${post.permalink}`,
          published_at: new Date(post.created_utc * 1000).toISOString(),
          source_type: 'reddit',
          raw_content: (post.selftext || '').trim() || null,
        })
      }
    } catch (err) {
      console.error(`[reddit-top-cron] r/${sub} error:`, err instanceof Error ? err.message : err)
    }
  }

  let inserted = 0
  let errorMessage: string | null = null

  if (!rows.length) {
    console.log('[reddit-top-cron] No rows collected')
  } else {
    const { error, count } = await supabase
      .from('ai_pulse_updates')
      .upsert(rows, { onConflict: 'url', ignoreDuplicates: true, count: 'exact' })

    if (error) {
      errorMessage = error.message
      console.error('[reddit-top-cron] Upsert error:', error.message)
    } else {
      inserted = count ?? 0
      console.log(`[reddit-top-cron] Collected ${rows.length} candidates, inserted ${inserted} new rows`)
    }
  }

  // Write run history for scheduling dashboard
  const finishedAt = new Date()
  await supabase.from('job_run_history').insert({
    job_id: 'reddit-top',
    started_at: startedAt.toISOString(),
    finished_at: finishedAt.toISOString(),
    duration_ms: finishedAt.getTime() - startedAt.getTime(),
    status: errorMessage ? 'error' : 'success',
    items_processed: inserted,
    error_message: errorMessage,
    metadata: { subreddits: SUBREDDITS.length, candidates: rows.length, inserted },
  })

  await supabase.from('settings').upsert(
    { key: 'reddit_top_last_run', value: finishedAt.toISOString(), updated_at: finishedAt.toISOString() },
    { onConflict: 'key' },
  )

  if (errorMessage) {
    await sendJobFailureAlert({
      jobId: 'reddit-top',
      errorMessage,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      metadata: { subreddits: SUBREDDITS.length, candidates: rows.length },
    }).catch(() => {})
  }
}

export const config: Config = {
  schedule: '0 * * * *', // hourly — 720 runs/month, well under Netlify free tier
}
