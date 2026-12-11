import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
)

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  // Fetch all settings keys related to scheduling
  const { data: settings } = await supabase
    .from('settings')
    .select('key, value, updated_at')
    .or('key.like.pipeline_%,key.like.pulse_%,key.like.github_releases_%,key.like.reddit_top_%')

  const settingsMap = new Map((settings || []).map(s => [s.key, { value: s.value, updated_at: s.updated_at }]))

  // Fetch pulse source stats
  const { data: sources } = await supabase
    .from('ai_pulse_sources')
    .select('id, tool_name, source_type, source_url, enabled, last_fetched_at')
    .order('tool_name')

  // Fetch counts
  const { count: totalUpdates } = await supabase
    .from('ai_pulse_updates')
    .select('*', { count: 'exact', head: true })

  const { count: totalMatches } = await supabase
    .from('ai_pulse_video_matches')
    .select('*', { count: 'exact', head: true })

  const { count: unmatchedUpdates } = await supabase
    .from('ai_pulse_updates')
    .select('*', { count: 'exact', head: true })
    .not('id', 'in', `(SELECT update_id FROM ai_pulse_video_matches)`)

  // Channel scraping stats
  const { data: channels } = await supabase
    .from('channels')
    .select('id, name, last_scraped')
    .order('last_scraped', { ascending: false, nullsFirst: false })

  // Source type breakdown
  const { data: sourceBreakdown } = await supabase
    .from('ai_pulse_updates')
    .select('source_type')

  const typeCounts: Record<string, number> = {}
  for (const row of sourceBreakdown || []) {
    typeCounts[row.source_type] = (typeCounts[row.source_type] || 0) + 1
  }

  // Run history — last 50 runs across all jobs
  const { data: runHistory } = await supabase
    .from('job_run_history')
    .select('id, job_id, started_at, finished_at, duration_ms, status, items_processed, error_message, metadata')
    .order('started_at', { ascending: false })
    .limit(50)

  // YouTube API quota estimate — count match searches today
  const todayStart = new Date()
  todayStart.setUTCHours(7, 0, 0, 0) // YouTube quota resets at midnight PT = 07:00 UTC
  if (todayStart.getTime() > Date.now()) todayStart.setDate(todayStart.getDate() - 1)

  const { data: todayRuns } = await supabase
    .from('job_run_history')
    .select('metadata')
    .eq('job_id', 'pulse-match')
    .gte('started_at', todayStart.toISOString())

  // GitHub API quota tracking (personal PAT: 5,000 req/hr)
  const { data: ghRuns } = await supabase
    .from('job_run_history')
    .select('metadata')
    .eq('job_id', 'github-releases')
    .gte('started_at', todayStart.toISOString())

  let ghApiRequests = 0
  for (const run of ghRuns || []) {
    ghApiRequests += (run.metadata as any)?.api_requests || 0
  }

  // Sum pulse-match quota (YouTube search)
  let quotaUsed = 0
  for (const run of todayRuns || []) {
    const searches = (run.metadata as any)?.searches || 0
    quotaUsed += searches * 100 + searches * 1
  }

  // Sum pipeline quota (channel scraping — channels.list, playlistItems.list, videos.list)
  const { data: pipelineRuns } = await supabase
    .from('job_run_history')
    .select('metadata')
    .eq('job_id', 'pipeline')
    .gte('started_at', todayStart.toISOString())

  for (const run of pipelineRuns || []) {
    quotaUsed += (run.metadata as any)?.yt_api_units || 0
  }

  // 7-day success rate per job
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const { data: weekRuns } = await supabase
    .from('job_run_history')
    .select('job_id, status')
    .gte('started_at', sevenDaysAgo)

  const successRates: Record<string, { total: number; success: number; rate: number; lastSuccess: string | null }> = {}
  for (const run of weekRuns || []) {
    if (!successRates[run.job_id]) successRates[run.job_id] = { total: 0, success: 0, rate: 0, lastSuccess: null }
    successRates[run.job_id].total++
    if (run.status === 'success') successRates[run.job_id].success++
  }
  for (const key of Object.keys(successRates)) {
    const r = successRates[key]
    r.rate = r.total > 0 ? Math.round((r.success / r.total) * 100) : 0
  }

  // Last successful run per job
  const { data: lastSuccessRuns } = await supabase
    .from('job_run_history')
    .select('job_id, finished_at')
    .eq('status', 'success')
    .order('finished_at', { ascending: false })
    .limit(100)

  const seenJobs = new Set<string>()
  for (const run of lastSuccessRuns || []) {
    if (!seenJobs.has(run.job_id) && successRates[run.job_id]) {
      successRates[run.job_id].lastSuccess = run.finished_at
      seenJobs.add(run.job_id)
    }
  }

  // Daily update counts for trend chart (last 14 days)
  const { data: rawTrend } = await supabase
      .from('ai_pulse_updates')
      .select('published_at, source_type')
      .gte('published_at', new Date(Date.now() - 14 * 86_400_000).toISOString())

    const byDay: Record<string, { github: number; rss: number; reddit: number }> = {}
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)
      byDay[d] = { github: 0, rss: 0, reddit: 0 }
    }
    for (const row of rawTrend || []) {
      const day = new Date(row.published_at).toISOString().slice(0, 10)
      if (byDay[day] && (row.source_type === 'github' || row.source_type === 'rss' || row.source_type === 'reddit')) {
        byDay[day][row.source_type as 'github' | 'rss' | 'reddit']++
      }
    }
  const trendData = Object.entries(byDay).map(([date, counts]) => ({ date, ...counts }))

  return NextResponse.json({
    jobs: [
      {
        id: 'pipeline',
        name: 'YouTube Pipeline',
        description: 'Scrapes channels, fetches transcripts, runs AI analysis',
        schedule: 'Every 10 minutes',
        lastRun: settingsMap.get('pipeline_last_run')?.value || null,
        isRunning: settingsMap.get('pipeline_running')?.value === 'true',
        lastSummary: settingsMap.get('pipeline_last_summary')?.value || null,
        lastError: settingsMap.get('pipeline_diag_error')?.value || null,
      },
      {
        id: 'pulse-fetch',
        name: 'AI Pulse Fetch',
        description: 'Fetches RSS blogs, GitHub releases, Reddit posts',
        schedule: 'Every 10 minutes',
        lastRun: settingsMap.get('pulse_last_run')?.value || null,
        isRunning: false,
        lastError: null,
      },
      {
        id: 'pulse-match',
        name: 'YouTube Matcher',
        description: 'Searches YouTube for videos covering AI updates',
        schedule: 'Every 6 hours',
        lastRun: settingsMap.get('pulse_match_last_run')?.value || null,
        isRunning: false,
        lastError: null,
      },
      {
        id: 'github-releases',
        name: 'GitHub Releases',
        description: 'Fetches releases from 21 tracked repos via authenticated API (personal PAT). Falls back to .atom feed if no token.',
        schedule: 'Every 2 hours',
        lastRun: settingsMap.get('github_releases_last_run')?.value || null,
        isRunning: false,
        lastError: null,
      },
      {
        id: 'reddit-top',
        name: 'Reddit Top Posts',
        description: 'Pulls top 5 daily posts from r/ClaudeAI, r/ChatGPT, r/cursor via public .json endpoint (no auth).',
        schedule: 'Every 1 hour',
        lastRun: settingsMap.get('reddit_top_last_run')?.value || null,
        isRunning: false,
        lastError: null,
      },
    ],
    stats: {
      totalUpdates: totalUpdates || 0,
      totalMatches: totalMatches || 0,
      typeCounts,
    },
    sources: sources || [],
    channels: (channels || []).slice(0, 20),
    runHistory: runHistory || [],
    quota: { used: quotaUsed, limit: 10_000, resetsAt: new Date(todayStart.getTime() + 86_400_000).toISOString() },
    githubQuota: { used: ghApiRequests, limit: 5_000, period: 'per hour' },
    successRates,
    trend: trendData || [],
  })
}
