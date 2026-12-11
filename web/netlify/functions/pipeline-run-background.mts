import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import type { Config } from '@netlify/functions'
import { sendJobFailureAlert } from '../../lib/email'

const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3'

const DEVELOPER_FOCUS_AREAS = [
  'Claude Code agents hooks skills CLAUDE.md workflow optimisation',
  'MCP Model Context Protocol server development and configuration',
  'AI agent orchestration multi-agent systems autonomous development',
  'Agentic development patterns autonomous code generation workflows',
  'Prompting techniques context management token efficiency LLM',
  'n8n workflow automation connecting AI agents external systems APIs',
  'AI-assisted development productivity developer tools AI pair programming',
  'RAG systems vector databases knowledge retrieval for AI applications',
  'AI code review automated testing agentic CI CD pipelines',
  'LLM application architecture production AI systems deployment',
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function parseDuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/)
  if (!m) return 0
  return (parseInt(m[1] ?? '0') * 3600) + (parseInt(m[2] ?? '0') * 60) + parseInt(m[3] ?? '0')
}

function formatDuration(s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${m}:${String(sec).padStart(2, '0')}`
}

function summarise(text: string, maxWords = 4000): string {
  if (!text) return ''
  const words = text.split(/\s+/)
  if (words.length <= maxWords) return text
  return words.slice(0, maxWords).join(' ') + '...'
}

// ─── Retry with exponential backoff ──────────────────────────────────────────

// Non-retryable errors: billing, auth, invalid request — retrying won't help
const NON_RETRYABLE = /credit balance|too low|invalid.*api.*key|unauthorized|forbidden/i

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 1000,
): Promise<T> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err: any) {
      const msg = err?.message ?? err?.error?.message ?? String(err)
      if (NON_RETRYABLE.test(msg)) throw err // Don't waste time retrying
      if (attempt === maxAttempts - 1) throw err
      const delay = baseDelayMs * Math.pow(2, attempt) + Math.random() * 500
      console.log(`[retry] Attempt ${attempt + 1} failed, retrying in ${Math.round(delay)}ms`)
      await new Promise(r => setTimeout(r, delay))
    }
  }
  throw new Error('retryWithBackoff: unreachable')
}

// ─── YouTube RSS (zero API quota — 15 most recent videos per channel) ────────

// youtube.com/feeds/videos.xml?channel_id=UC... is the public Atom feed every
// channel exposes. No API key, no quota. We use it as a cheap "has anything
// new landed?" probe before spending Data API units on playlistItems + videos.
async function getRecentVideoIdsViaRSS(channelId: string): Promise<string[] | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
      {
        headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0' },
        signal: AbortSignal.timeout(6_000),
      }
    )
    if (!res.ok) return null
    const xml = await res.text()
    const ids: string[] = []
    const re = /<yt:videoId>([^<]+)<\/yt:videoId>/g
    let m: RegExpExecArray | null
    while ((m = re.exec(xml)) !== null) ids.push(m[1])
    return ids
  } catch {
    return null
  }
}

// ─── YouTube API (REST, no googleapis package needed) ─────────────────────────

// YouTube quota costs per endpoint:
// channels.list (contentDetails) = 1, playlistItems.list = 1, videos.list (snippet+contentDetails+statistics) = 5
let ytApiUnits = 0

function quotaCost(path: string): number {
  if (path.startsWith('/videos?')) return 5
  return 1
}

async function ytGet(path: string, key: string) {
  return retryWithBackoff(async () => {
    const sep = path.includes('?') ? '&' : '?'
    const res = await fetch(`${YOUTUBE_API}${path}${sep}key=${key}`)
    if (!res.ok) throw new Error(`YouTube API ${path}: ${res.status}`)
    ytApiUnits += quotaCost(path)
    return res.json() as Promise<any>
  }, 3, 2000)
}

async function getChannelUploadsPlaylist(channelId: string, apiKey: string): Promise<string | null> {
  const data = await ytGet(`/channels?part=contentDetails&id=${channelId}`, apiKey)
  return data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads ?? null
}

async function getPlaylistVideoIds(playlistId: string, apiKey: string, max = 50): Promise<string[]> {
  const ids: string[] = []
  let pageToken = ''
  while (ids.length < max) {
    const page = pageToken ? `&pageToken=${pageToken}` : ''
    const data = await ytGet(
      `/playlistItems?part=contentDetails&playlistId=${playlistId}&maxResults=50${page}`,
      apiKey,
    )
    for (const item of data.items ?? []) {
      ids.push(item.contentDetails.videoId)
      if (ids.length >= max) break
    }
    pageToken = data.nextPageToken ?? ''
    if (!pageToken) break
  }
  return ids
}

async function getVideoDetails(ids: string[], apiKey: string, channelId: string): Promise<any[]> {
  const results: any[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50).join(',')
    const data = await ytGet(
      `/videos?part=snippet,contentDetails,statistics&id=${batch}`,
      apiKey,
    )
    for (const v of data.items ?? []) {
      results.push({
        id: v.id,
        channel_id: channelId,
        title: v.snippet.title,
        description: v.snippet.description?.slice(0, 2000) ?? '',
        duration: parseDuration(v.contentDetails.duration),
        views: parseInt(v.statistics.viewCount ?? '0'),
        likes: parseInt(v.statistics.likeCount ?? '0'),
        upload_date: v.snippet.publishedAt,
        thumbnail_url: v.snippet.thumbnails?.high?.url ?? v.snippet.thumbnails?.default?.url ?? '',
        url: `https://www.youtube.com/watch?v=${v.id}`,
        language: v.snippet.defaultLanguage ?? v.snippet.defaultAudioLanguage ?? 'en',
      })
    }
  }
  return results
}

// ─── Transcript (inline implementation — avoids youtube-transcript npm package) ──

const YT_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)'

async function fetchTranscript(videoId: string): Promise<string | null> {
  // Strategy 1: yt-dlp with YouTube cookies (set YOUTUBE_COOKIES_B64 in Netlify env vars)
  if (process.env.YOUTUBE_COOKIES_B64) {
    const siteUrl = process.env.URL ?? process.env.DEPLOY_URL ?? ''
    if (siteUrl) {
      try {
        const res = await fetch(`${siteUrl}/.netlify/functions/transcript-ytdlp?videoId=${videoId}`)
        if (res.ok) {
          const data = await res.json() as { text?: string }
          if (data.text?.trim()) return data.text.trim()
        }
      } catch { /* fall through to InnerTube */ }
    }
  }

  // Strategy 2: InnerTube ANDROID client (blocked on most server IPs since 2025)
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': YT_UA },
      body: JSON.stringify({
        context: { client: { clientName: 'ANDROID', clientVersion: '20.10.38' } },
        videoId,
      }),
    })
    if (!res.ok) return null
    const data = await res.json() as any
    const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks
    if (!Array.isArray(tracks) || !tracks.length) return null

    const track = tracks.find((t: any) => t.languageCode === 'en') ?? tracks[0]
    if (!track?.baseUrl) return null

    const captionRes = await fetch(track.baseUrl, { headers: { 'User-Agent': YT_UA } })
    if (!captionRes.ok) return null
    const xml = await captionRes.text()

    const segments: string[] = []
    const regex = /<text[^>]*>([\s\S]*?)<\/text>/g
    let m
    while ((m = regex.exec(xml)) !== null) {
      const text = m[1]
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '').trim()
      if (text) segments.push(text)
    }
    return segments.length ? segments.join(' ').replace(/\s+/g, ' ').trim() : null
  } catch {
    return null
  }
}

// ─── Analysis ─────────────────────────────────────────────────────────────────

function buildPrompt(video: any, transcript: string | null, interests: string[]): string {
  const focusAreas = interests.length > 0
    ? interests.map(i => `- ${i}`).join('\n')
    : DEVELOPER_FOCUS_AREAS.map(f => `- ${f}`).join('\n')

  const hasTranscript = !!transcript
  const wordCount = transcript ? transcript.split(/\s+/).length : 0
  const transcriptSection = hasTranscript
    ? `## TRANSCRIPT (${wordCount} words — analyse carefully, your score MUST reflect actual content):
${summarise(transcript!, 4000)}`
    : `## TRANSCRIPT: Not available — score conservatively based on title and description only. Cap score at 65 unless the title unambiguously matches the 85–100 criteria.`

  return `You are scoring YouTube videos for a senior developer who builds production SaaS apps using Claude Code autonomously. Score how much this video will DIRECTLY IMPROVE their Claude Code workflow, AI agent design, MCP server usage, and AI-assisted development.

${hasTranscript
  ? '⚠️ TRANSCRIPT AVAILABLE — ground your entire analysis in what was actually SAID and DEMONSTRATED in the video. Do not score based on the title alone. Key takeaways must quote or directly paraphrase specific techniques from the transcript.'
  : '⚠️ NO TRANSCRIPT — cap score at 65. Score conservatively.'}

## Developer focus areas:
${focusAreas}

## Scoring rubric — apply precisely:

**85–100 (Must watch — direct workflow improvement):**
- Claude Code: hooks (PreToolUse/PostToolUse/UserPromptSubmit), agents, skills, CLAUDE.md patterns, subagents, permission automation
- MCP (Model Context Protocol) server development, configuration, building new MCP tools, orchestration
- AI agent architecture, multi-agent orchestration, agentic loops, autonomous development patterns
- Prompting techniques for code generation, context management, token efficiency, system prompt design
- Claude API advanced usage: streaming, tool use, RAG pipelines, caching, batch processing
- n8n + AI integration, automating AI workflows with external APIs and agents
- Context engineering, long-context strategies, knowledge retrieval for AI systems

**60–84 (Worth watching — improves AI development approach):**
- AI-assisted development workflows, pair programming with AI, developer productivity with AI tools
- Cursor/Copilot/AI IDE patterns applicable to Claude Code workflows
- LLM application architecture that improves how you build AI-powered products
- Testing and CI/CD patterns designed for agentic code generation
- Vector databases and embedding strategies for AI applications
- Building AI tools, CLI utilities, and developer tooling with LLMs
- Web scraping and data extraction using AI (Firecrawl, Playwright + AI, browser automation)

**30–59 (Low priority — useful tech but not workflow focused):**
- General web dev tutorials (React, Next.js, Tailwind, Supabase) without AI workflow angle
- Backend/API development without AI component
- DevOps and deployment without connection to AI workflow improvement

**0–29 (Filter out — no workflow relevance):**
- Generic tutorials without any AI or automation angle
- Business, marketing, personal development content
- Mobile development, gaming, music, cooking, finance/trading
- YouTube growth and content creation tutorials

## Video to analyse:
**Title:** ${video.title}
**Channel:** ${video.channel_name ?? 'Unknown'}
**Duration:** ${formatDuration(video.duration)}
**Views:** ${video.views?.toLocaleString() ?? 0}
**Upload Date:** ${new Date(video.upload_date).toLocaleDateString('en-GB')}
**Description:** ${video.description?.slice(0, 600) ?? 'No description'}

${transcriptSection}

## Response format (JSON only — no markdown):

IMPORTANT for key_topics: first element MUST be one of: "claude-code", "agents", "mcp", "automation", "prompting", "ai-dev", "testing", "general"
IMPORTANT for key_takeaways: extract SPECIFIC techniques, commands, configurations, or code patterns actually demonstrated in this video. If transcript available, paraphrase directly from what was said — not generic advice. Minimum 3 takeaways.
IMPORTANT for reasoning: if transcript available, cite specific content from it that drove your score.

{
  "score": <0-100>,
  "key_topics": ["<category>", "topic2", "topic3"],
  "estimated_learning_value": "<beginner|intermediate|advanced>",
  "watch_priority": <1-5>,
  "prerequisites": ["prereq1"],
  "key_takeaways": ["specific technique from video 1", "specific technique from video 2", "specific technique from video 3"],
  "reasoning": "<2-3 sentences grounded in transcript content — what specifically was covered, demonstrated, or coded that drove this score>",
  "analysed_with": "${hasTranscript ? 'transcript' : 'title_description'}"
}`
}

function parseResponse(text: string) {
  const VALID_CATEGORIES = ['claude-code', 'agents', 'mcp', 'automation', 'prompting', 'ai-dev', 'testing', 'general']
  try {
    const match = text.match(/\{[\s\S]*\}/)
    if (!match) throw new Error('No JSON')
    const a = JSON.parse(match[0])
    const topics = Array.isArray(a.key_topics) ? a.key_topics : []
    if (!VALID_CATEGORIES.includes(topics[0])) topics.unshift('general')
    return {
      score: Math.min(100, Math.max(0, a.score ?? 0)),
      key_topics: topics,
      estimated_learning_value: a.estimated_learning_value ?? 'intermediate',
      watch_priority: Math.min(5, Math.max(1, a.watch_priority ?? 3)),
      prerequisites: Array.isArray(a.prerequisites) ? a.prerequisites : [],
      key_takeaways: Array.isArray(a.key_takeaways) ? a.key_takeaways : [],
      reasoning: a.reasoning ?? '',
    }
  } catch {
    return { score: 0, key_topics: ['general'], estimated_learning_value: 'unknown', watch_priority: 5, prerequisites: [], key_takeaways: [], reasoning: 'Parse failed' }
  }
}

// ─── Main Pipeline ────────────────────────────────────────────────────────────
// Background function — Netlify automatically responds 202 and runs this for up to 15 minutes

export default async (req: Request) => {
  // Resolve env vars — support both NEXT_PUBLIC_ and plain names
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? ''
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
  const anthropicKey = process.env.ANTHROPIC_API_KEY ?? ''
  const youtubeKey = process.env.YOUTUBE_API_KEY ?? ''

  // Diagnostic: use raw fetch (no SDK) so it never throws on empty creds
  const writeDiag = async (diagKey: string, value: string) => {
    const authKey = supabaseKey || anonKey
    if (!supabaseUrl || !authKey) { console.log(`[pipeline-diag] ${diagKey}=${value} (missing creds: url=${!!supabaseUrl} key=${!!authKey})`); return }
    try {
      await fetch(`${supabaseUrl}/rest/v1/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': authKey,
          'Authorization': `Bearer ${authKey}`,
          'Prefer': 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({ key: diagKey, value, updated_at: new Date().toISOString() }),
      })
    } catch (e: any) { console.log(`[pipeline-diag] write failed: ${e.message}`) }
  }

  // Write proof-of-life — visible in DB if creds work, in Netlify logs if not
  console.log('[pipeline-run] Starting. Env check:', JSON.stringify({ hasUrl: !!supabaseUrl, hasKey: !!supabaseKey, hasAnonKey: !!anonKey, hasAnthropicKey: !!anthropicKey, hasYoutubeKey: !!youtubeKey }))
  await writeDiag('pipeline_diag_started', new Date().toISOString())
  await writeDiag('pipeline_diag_env', JSON.stringify({ hasUrl: !!supabaseUrl, hasKey: !!supabaseKey, hasAnonKey: !!anonKey, hasAnthropicKey: !!anthropicKey, hasYoutubeKey: !!youtubeKey }))

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
  const anthropic = new Anthropic({ apiKey: anthropicKey })
  const apiKey = youtubeKey

  const log = (msg: string) => console.log(`[pipeline-run] ${msg}`)

  // ── Atomic lock via Supabase RPC (prevents race between two simultaneous runs) ──
  const pipelineStartedAt = new Date()
  const { data: lockAcquired } = await supabase.rpc('acquire_pipeline_lock', { p_stale_minutes: 20 })
  if (!lockAcquired) {
    log('Already running — skipping')
    return
  }

  // Record run start in job_run_history
  const { data: runRow } = await supabase
    .from('job_run_history')
    .insert({ job_id: 'pipeline', status: 'running', started_at: pipelineStartedAt.toISOString() })
    .select('id')
    .single()
  const runId = runRow?.id ?? null

  ytApiUnits = 0

  try {
  await supabase.from('settings').upsert(
    { key: 'pipeline_last_trigger', value: pipelineStartedAt.toISOString(), updated_at: pipelineStartedAt.toISOString() },
    { onConflict: 'key' },
  )

  // ── Get all channels and users ──
  // Sort by last_scraped ASC so stale channels are processed first.
  // Limit to 5 channels per run so we stay well within the 15-min Lambda limit.
  // Each channel is only scraped if it hasn't been scraped in the last 2 hours.
  const { data: allChannels } = await supabase
    .from('channels')
    .select('*')
    .order('last_scraped', { ascending: true, nullsFirst: true })

  if (!allChannels?.length) {
    log('No channels tracked — done')
    await supabase.from('settings').upsert({ key: 'pipeline_running', value: 'false', updated_at: new Date().toISOString() }, { onConflict: 'key' })
    return
  }

  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000
  const channelsToScrape = allChannels
    .filter(c => !c.last_scraped || new Date(c.last_scraped).getTime() < twoHoursAgo)
    .slice(0, 5)  // max 5 channels per run to stay within 15-min Lambda limit

  const { data: allUsers } = await supabase.from('users').select('id')

  log(`${channelsToScrape.length} channels need scraping (of ${allChannels.length} total), ${allUsers?.length ?? 0} users`)
  const highScoreVideoIds: string[] = []
  let totalScraped = 0
  let totalTranscripts = 0
  let totalAnalysed = 0

  for (const channel of channelsToScrape) {
    try {
      log(`Channel: ${channel.name}`)

      // Existing video IDs for this channel — used by both RSS and API paths
      const { data: existing } = await supabase.from('videos').select('id').eq('channel_id', channel.id)
      const existingIds = new Set((existing ?? []).map((v: any) => v.id))

      // RSS-first probe (0 quota). Only falls back to the Data API if RSS
      // is unavailable, or if the channel has never been scraped — first-time
      // sync still needs the full playlist walk to catch old content.
      let newIds: string[] = []
      const isFirstScrape = !channel.last_scraped
      let usedRss = false

      if (!isFirstScrape) {
        const rssIds = await getRecentVideoIdsViaRSS(channel.id)
        if (rssIds && rssIds.length) {
          usedRss = true
          newIds = rssIds.filter(id => !existingIds.has(id))
          log(`  RSS: ${newIds.length} new (of ${rssIds.length})`)
          if (!newIds.length) {
            await supabase.from('channels').update({ last_scraped: new Date().toISOString() }).eq('id', channel.id)
            continue
          }
        }
      }

      // Fallback: full Data API walk (first-time scrape, or RSS failure)
      if (!usedRss) {
        const uploadsPlaylistId = await getChannelUploadsPlaylist(channel.id, apiKey)
        if (!uploadsPlaylistId) { log(`  No uploads playlist for ${channel.name}`); continue }
        const allVideoIds = await getPlaylistVideoIds(uploadsPlaylistId, apiKey, 200)
        newIds = allVideoIds.filter(id => !existingIds.has(id))
        log(`  API: ${newIds.length} new (of ${allVideoIds.length} total)`)
        if (!newIds.length) {
          await supabase.from('channels').update({ last_scraped: new Date().toISOString() }).eq('id', channel.id)
          continue
        }
      }

      // Fetch details for new videos
      const videoDetails = await getVideoDetails(newIds, apiKey, channel.id)

      // Upsert videos
      for (const video of videoDetails) {
        await supabase.from('videos').upsert(video, { onConflict: 'id' })
      }

      // Update channel last_scraped
      await supabase.from('channels').update({ last_scraped: new Date().toISOString() }).eq('id', channel.id)
      totalScraped += videoDetails.length

      // ── Transcript + Per-user Analysis ──
      for (const video of videoDetails) {
        try {
          // Fetch transcript once per video
          const transcriptText = await fetchTranscript(video.id)

          if (transcriptText) {
            await supabase.from('transcripts').upsert(
              {
                video_id: video.id,
                full_text: transcriptText,
                language: 'en',
                word_count: transcriptText.split(/\s+/).length,
              },
              { onConflict: 'video_id' },
            )
            totalTranscripts++
          }

          // Score per user
          for (const user of allUsers || []) {
            try {
              const { data: intSetting } = await supabase
                .from('user_settings')
                .select('value')
                .eq('user_id', user.id)
                .eq('key', 'interests')
                .single()

              let userInterests: string[] = DEVELOPER_FOCUS_AREAS
              if (intSetting?.value) {
                try { userInterests = JSON.parse(intSetting.value) } catch {}
              }

              const prompt = buildPrompt({ ...video, channel_name: channel.name }, transcriptText, userInterests)
              const message = await retryWithBackoff(() => anthropic.messages.create({
                model: 'claude-haiku-4-5-20251001',
                max_tokens: 2048,
                messages: [{ role: 'user', content: prompt }],
              }), 3, 3000)

              const analysis = parseResponse((message.content[0] as any).text)

              await supabase.from('relevance_scores').upsert(
                {
                  video_id: video.id,
                  user_id: user.id,
                  score: analysis.score,
                  user_interests: JSON.stringify(userInterests),
                  key_topics: JSON.stringify(analysis.key_topics),
                  reasoning: analysis.reasoning,
                  watch_priority: analysis.watch_priority,
                  estimated_learning_value: analysis.estimated_learning_value,
                  prerequisites: JSON.stringify(analysis.prerequisites),
                  key_takeaways: JSON.stringify(analysis.key_takeaways),
                },
                { onConflict: 'video_id,user_id' },
              )

              totalAnalysed++
              log(`  Scored: ${video.title.slice(0, 50)} → ${analysis.score}/100 (user ${user.id.slice(0, 8)})`)

              if (analysis.score >= 80) {
                highScoreVideoIds.push(video.id)
              }

              // Slight delay between users to avoid Claude rate limits
              await new Promise(r => setTimeout(r, 300))
            } catch (err: any) {
              log(`  Error scoring ${video.id} for user ${user.id}: ${err.message}`)
            }
          }
        } catch (err: any) {
          log(`  Error processing ${video.id}: ${err.message}`)
        }
      }
    } catch (err: any) {
      log(`Error processing channel ${channel.name}: ${err.message}`)
    }
  }

  // ── Catch-up: score existing unscored videos (up to 15 per user per run) ──
  // Time guard: Netlify background functions die at 15 min with no cleanup.
  // Stop processing if we've used 12 min to leave 3 min for finalize + DB writes.
  const HARD_DEADLINE_MS = 12 * 60 * 1000
  log('Catch-up: scoring existing unscored videos...')
  for (const user of allUsers || []) {
    if (Date.now() - pipelineStartedAt.getTime() > HARD_DEADLINE_MS) {
      log('Time guard: approaching 15-min Netlify limit — stopping catch-up early')
      break
    }
    try {
      const { data: intSetting } = await supabase
        .from('user_settings').select('value').eq('user_id', user.id).eq('key', 'interests').single()
      let userInterests: string[] = DEVELOPER_FOCUS_AREAS
      if (intSetting?.value) { try { userInterests = JSON.parse(intSetting.value) } catch {} }

      // Find videos with no score at all (neither user-specific nor global/null).
      // Videos with global scores (user_id=null) are treated as done — they already
      // surface in recommendations via the DB function fallback, avoiding redundant
      // Claude API calls for 1,300+ already-scored videos.
      const { data: allVideoIds } = await supabase.from('videos').select('id').limit(10000)
      const { data: scoredIds } = await supabase.from('relevance_scores').select('video_id')
        .or(`user_id.eq.${user.id},user_id.is.null`).limit(10000)
      const scored = new Set((scoredIds ?? []).map((r: any) => r.video_id))
      const unscored = (allVideoIds ?? []).map((v: any) => v.id).filter((id: string) => !scored.has(id)).slice(0, 15)

      if (!unscored.length) { log(`  User ${user.id.slice(0, 8)}: all videos scored`); continue }
      log(`  User ${user.id.slice(0, 8)}: ${unscored.length} unscored videos to catch up`)

      for (const videoId of unscored) {
        if (Date.now() - pipelineStartedAt.getTime() > HARD_DEADLINE_MS) {
          log('Time guard: stopping mid-batch — will continue next run')
          break
        }
        try {
          const { data: videoRow } = await supabase.from('videos').select('*, channels(name)').eq('id', videoId).single()
          if (!videoRow) continue

          // Get transcript from DB, or fetch from YouTube if missing
          let { data: transcriptRow } = await supabase.from('transcripts').select('full_text').eq('video_id', videoId).single()
          if (!transcriptRow?.full_text) {
            // Try InnerTube ANDROID first, then yt-dlp (works when YOUTUBE_COOKIES_B64 is set)
            let fetched = await fetchTranscript(videoId)
            if (!fetched && (process.env.URL ?? process.env.DEPLOY_URL)) {
              try {
                const siteUrl = process.env.URL ?? process.env.DEPLOY_URL ?? ''
                const ytdlpRes = await fetch(`${siteUrl}/.netlify/functions/transcript-ytdlp?videoId=${videoId}`)
                if (ytdlpRes.ok) {
                  const ytdlpData = await ytdlpRes.json() as any
                  if (ytdlpData.text) fetched = ytdlpData.text
                }
              } catch { /* continue without transcript */ }
            }
            if (fetched) {
              await supabase.from('transcripts').upsert(
                { video_id: videoId, full_text: fetched, language: 'en', word_count: fetched.split(/\s+/).length },
                { onConflict: 'video_id' },
              )
              transcriptRow = { full_text: fetched }
            }
          }

          const prompt = buildPrompt(
            { ...videoRow, channel_name: (videoRow.channels as any)?.name ?? 'Unknown' },
            transcriptRow?.full_text ?? null,
            userInterests,
          )
          const message = await retryWithBackoff(() => anthropic.messages.create({
            model: 'claude-haiku-4-5-20251001',
            max_tokens: 2048,
            messages: [{ role: 'user', content: prompt }],
          }), 3, 3000)
          const analysis = parseResponse((message.content[0] as any).text)
          await supabase.from('relevance_scores').upsert(
            {
              video_id: videoId,
              user_id: user.id,
              score: analysis.score,
              user_interests: JSON.stringify(userInterests),
              key_topics: JSON.stringify(analysis.key_topics),
              reasoning: analysis.reasoning,
              watch_priority: analysis.watch_priority,
              estimated_learning_value: analysis.estimated_learning_value,
              prerequisites: JSON.stringify(analysis.prerequisites),
              key_takeaways: JSON.stringify(analysis.key_takeaways),
            },
            { onConflict: 'video_id,user_id' },
          )
          totalAnalysed++
          if (analysis.score >= 80) highScoreVideoIds.push(videoId)
          await new Promise(r => setTimeout(r, 300))
        } catch (err: any) {
          log(`  Catch-up error ${videoId}: ${err.message}`)
        }
      }
    } catch (err: any) {
      log(`  Catch-up error for user ${user.id}: ${err.message}`)
    }
  }

  // ── Notifications for high-score videos ──
  if (highScoreVideoIds.length > 0) {
    const { data: users } = await supabase.from('users').select('id')
    if (users?.length) {
      const notifications = users.flatMap((user: any) =>
        highScoreVideoIds.map(videoId => ({
          user_id: user.id,
          type: 'high_score_video',
          payload: JSON.stringify({ video_id: videoId }),
          read: false,
        })),
      )
      await supabase.from('notifications').insert(notifications)
    }
    log(`Created notifications for ${highScoreVideoIds.length} high-score videos`)
  }

  // ── Record last run ──
  const pipelineFinishedAt = new Date()
  await supabase.from('settings').upsert(
    { key: 'pipeline_last_summary', value: JSON.stringify({ scraped: totalScraped, transcripts: totalTranscripts, analysed: totalAnalysed }), updated_at: pipelineFinishedAt.toISOString() },
    { onConflict: 'key' },
  )
  await supabase.from('settings').upsert(
    { key: 'pipeline_last_run', value: pipelineFinishedAt.toISOString(), updated_at: pipelineFinishedAt.toISOString() },
    { onConflict: 'key' },
  )
  await supabase.from('settings').upsert(
    { key: 'pipeline_running', value: 'false', updated_at: pipelineFinishedAt.toISOString() },
    { onConflict: 'key' },
  )

  // Finalize run history
  if (runId) {
    await supabase.from('job_run_history').update({
      status: 'success',
      finished_at: pipelineFinishedAt.toISOString(),
      duration_ms: pipelineFinishedAt.getTime() - pipelineStartedAt.getTime(),
      items_processed: totalScraped + totalAnalysed,
      metadata: { scraped: totalScraped, transcripts: totalTranscripts, analysed: totalAnalysed, channels: channelsToScrape.length, yt_api_units: ytApiUnits },
    }).eq('id', runId)
  }

  log('Pipeline complete')
  await writeDiag('pipeline_diag_completed', pipelineFinishedAt.toISOString())

  } catch (err: any) {
    console.error('[pipeline-run] FATAL ERROR:', err.message, err.stack)
    await writeDiag('pipeline_diag_error', err.message ?? String(err))
    const durationMs = Date.now() - pipelineStartedAt.getTime()
    // Record failure in job_run_history + release lock
    if (runId) {
      await supabase.from('job_run_history').update({
        status: 'error',
        finished_at: new Date().toISOString(),
        duration_ms: durationMs,
        error_message: err.message ?? String(err),
      }).eq('id', runId)
    }
    await supabase.from('settings').upsert(
      { key: 'pipeline_running', value: 'false', updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
    await sendJobFailureAlert({ jobId: 'pipeline', errorMessage: err.message ?? String(err), durationMs }).catch(() => {})
  }
}

export const config: Config = {
  background: true, // runs up to 15 min; env vars injected at deploy time
}
