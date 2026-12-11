import type { Config } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'
import { sendJobFailureAlert } from '../../lib/email'

// Uses the authenticated GitHub REST API (personal PAT via GITHUB_TOKEN).
// 5,000 req/hr on personal token. 21 repos × 1 req × every 2 hours = 252/day.
// Falls back to the free .atom HTML feed if no token is set.
const REPOS: Array<{ tool: string; owner: string; repo: string }> = [
  { tool: 'claude-code',   owner: 'anthropics',     repo: 'claude-code' },
  { tool: 'claude-api',    owner: 'anthropics',     repo: 'anthropic-sdk-typescript' },
  { tool: 'claude-api',    owner: 'anthropics',     repo: 'anthropic-sdk-python' },
  { tool: 'openai',        owner: 'openai',         repo: 'openai-python' },
  { tool: 'gemini',        owner: 'google-gemini',  repo: 'generative-ai-js' },
  { tool: 'gemini',        owner: 'googleapis',     repo: 'python-genai' },
  { tool: 'gemma',         owner: 'google-deepmind',repo: 'gemma' },
  { tool: 'meta-ai',       owner: 'meta-llama',     repo: 'llama-models' },
  { tool: 'ollama',        owner: 'ollama',         repo: 'ollama' },
  { tool: 'mistral',       owner: 'mistralai',      repo: 'mistral-common' },
  { tool: 'continue',      owner: 'continuedev',    repo: 'continue' },
  { tool: 'vercel',        owner: 'vercel',         repo: 'next.js' },
  { tool: 'vercel-ai',     owner: 'vercel',         repo: 'ai' },
  { tool: 'supabase',      owner: 'supabase',       repo: 'supabase' },
  { tool: 'huggingface',   owner: 'huggingface',    repo: 'transformers' },
  { tool: 'n8n',           owner: 'n8n-io',         repo: 'n8n' },
  { tool: 'langchain',     owner: 'langchain-ai',   repo: 'langchain' },
  { tool: 'wordpress',     owner: 'WordPress',      repo: 'wordpress-develop' },
  { tool: 'autogen',       owner: 'microsoft',      repo: 'autogen' },
  { tool: 'crewai',        owner: 'crewAIInc',      repo: 'crewAI' },
  { tool: 'cloudflare',    owner: 'cloudflare',     repo: 'workers-sdk' },
]

const USER_AGENT = 'youtube-intelligent-scraper/1.0 (github-releases-cron)'
const MAX_ENTRIES_PER_REPO = 5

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

// ─── Authenticated GitHub API fetch ──────────────────────────────────────────

type GHRelease = {
  tag_name: string
  name: string | null
  html_url: string
  published_at: string
  body: string | null
  draft: boolean
  prerelease: boolean
}

function buildApiHeaders(token: string): Record<string, string> {
  return {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
  }
}

async function fetchViaApi(
  owner: string, repo: string, tool: string, headers: Record<string, string>,
): Promise<Record<string, unknown>[]> {
  const res = await retryFetch(
    `https://api.github.com/repos/${owner}/${repo}/releases?per_page=${MAX_ENTRIES_PER_REPO}`,
    { headers, signal: AbortSignal.timeout(8_000) },
  )
  if (!res.ok) {
    console.warn(`[github-releases-cron] API ${owner}/${repo} returned ${res.status}`)
    return []
  }
  const releases = (await res.json()) as GHRelease[]
  const rows: Record<string, unknown>[] = []
  for (const r of releases) {
    if (r.draft) continue
    const published = new Date(r.published_at)
    if (isNaN(published.getTime())) continue
    const body = (r.body || '').trim()
    const summary = body
      ? body.replace(/#{1,6}\s/g, '').replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim().slice(0, 500)
      : null
    rows.push({
      tool_name: tool,
      title: `${tool}: ${r.tag_name} — ${r.name || r.tag_name}`,
      summary,
      url: r.html_url,
      published_at: published.toISOString(),
      source_type: 'github',
      raw_content: body || null,
    })
  }
  return rows
}

// ─── Fallback: unauthenticated .atom feed ────────────────────────────────────

async function fetchViaAtom(
  owner: string, repo: string, tool: string,
): Promise<Record<string, unknown>[]> {
  const res = await retryFetch(
    `https://github.com/${owner}/${repo}/releases.atom`,
    { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(8_000) },
  )
  if (!res.ok) return []
  const xml = await res.text()
  const rows: Record<string, unknown>[] = []
  const entryBlocks = xml.match(/<entry[^>]*>[\s\S]*?<\/entry>/g) ?? []
  for (const block of entryBlocks.slice(0, MAX_ENTRIES_PER_REPO)) {
    const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '').trim()
    const link = block.match(/<link[^>]+href="([^"]+)"/)?.[1] ?? ''
    const updated = block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/)?.[1]?.trim() ?? ''
    const contentRaw = block.match(/<content[^>]*>([\s\S]*?)<\/content>/)?.[1] ?? ''
    const summary = contentRaw
      ? contentRaw.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
          .replace(/\s+/g, ' ').trim().slice(0, 500) || null
      : null
    const publishedAt = new Date(updated)
    if (!title || !link || isNaN(publishedAt.getTime())) continue
    rows.push({
      tool_name: tool,
      title: `${tool}: ${title}`,
      summary,
      url: link,
      published_at: publishedAt.toISOString(),
      source_type: 'github',
      raw_content: null,
    })
  }
  return rows
}

// ─── Main ────────────────────────────────────────────────────────────────────

export default async () => {
  const startedAt = new Date()
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceKey) {
    console.error('[github-releases-cron] Missing Supabase env vars — aborting')
    return
  }

  const githubToken = process.env.GITHUB_TOKEN
  const useApi = !!githubToken
  const apiHeaders = githubToken ? buildApiHeaders(githubToken) : {}
  const mode = useApi ? 'authenticated-api' : 'atom-fallback'

  console.log(`[github-releases-cron] Mode: ${mode}`)

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  })

  const rows: Record<string, unknown>[] = []
  let errorMessage: string | null = null

  const results = await Promise.allSettled(REPOS.map(async ({ tool, owner, repo }) => {
    try {
      const entries = useApi
        ? await fetchViaApi(owner, repo, tool, apiHeaders)
        : await fetchViaAtom(owner, repo, tool)
      rows.push(...entries)
    } catch (err) {
      console.error(`[github-releases-cron] ${owner}/${repo} error:`,
        err instanceof Error ? err.message : err)
    }
  }))

  const failed = results.filter(r => r.status === 'rejected').length
  let inserted = 0

  if (rows.length) {
    const { error, count } = await supabase
      .from('ai_pulse_updates')
      .upsert(rows, { onConflict: 'url', ignoreDuplicates: true, count: 'exact' })

    if (error) {
      errorMessage = error.message
      console.error('[github-releases-cron] Upsert error:', error.message)
    } else {
      inserted = count ?? 0
    }
  }

  console.log(`[github-releases-cron] Collected ${rows.length} candidates, inserted ${inserted} new rows (failed repos=${failed})`)

  // Write run history for scheduling dashboard
  const finishedAt = new Date()
  await supabase.from('job_run_history').insert({
    job_id: 'github-releases',
    started_at: startedAt.toISOString(),
    finished_at: finishedAt.toISOString(),
    duration_ms: finishedAt.getTime() - startedAt.getTime(),
    status: errorMessage ? 'error' : 'success',
    items_processed: inserted,
    error_message: errorMessage,
    metadata: {
      mode,
      repos_total: REPOS.length,
      repos_failed: failed,
      candidates: rows.length,
      inserted,
      api_requests: REPOS.length,
    },
  })

  await supabase.from('settings').upsert(
    { key: 'github_releases_last_run', value: finishedAt.toISOString(), updated_at: finishedAt.toISOString() },
    { onConflict: 'key' },
  )

  if (errorMessage) {
    await sendJobFailureAlert({
      jobId: 'github-releases',
      errorMessage,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      metadata: { mode, repos_failed: failed, candidates: rows.length },
    }).catch(() => {})
  }
}

export const config: Config = {
  schedule: '0 */2 * * *',
}
