/**
 * GitHub Releases fetcher for AI Pulse
 * Fetches latest releases from tracked GitHub repos and writes to ai_pulse_updates
 */

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const GITHUB_API_HEADERS = {
  'Accept': 'application/vnd.github+json',
  'User-Agent': 'youtube-intelligent-scraper/1.0',
  ...(process.env.GITHUB_TOKEN ? { 'Authorization': `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
}

/**
 * Fetch latest releases from a single GitHub repo source
 * @param {Object} source - row from ai_pulse_sources
 * @returns {number} count of new updates inserted
 */
async function fetchGitHubSource(source) {
  const res = await fetch(`${source.source_url}?per_page=10`, {
    headers: GITHUB_API_HEADERS,
  })

  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${source.source_url}`)
  }

  const releases = await res.json()
  let inserted = 0

  for (const release of releases) {
    if (release.draft) continue

    // Strip markdown from body, keep first 500 chars as summary
    const summary = (release.body || '')
      .replace(/#{1,6}\s/g, '')
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .trim()
      .slice(0, 500) || null

    const { error } = await supabase
      .from('ai_pulse_updates')
      .upsert({
        source_id: source.id,
        tool_name: source.tool_name,
        title: `${source.tool_name}: ${release.tag_name} — ${release.name || release.tag_name}`,
        summary,
        url: release.html_url,
        published_at: release.published_at,
        source_type: 'github',
        raw_content: release.body || null,
      }, { onConflict: 'url', ignoreDuplicates: true })

    if (!error) inserted++
  }

  return inserted
}

/**
 * Run GitHub fetcher for all enabled GitHub sources
 * @returns {{ fetched: number, errors: string[] }}
 */
export async function fetchAllGitHubReleases() {
  const { data: sources, error } = await supabase
    .from('ai_pulse_sources')
    .select('*')
    .eq('source_type', 'github')
    .eq('enabled', true)

  if (error) throw new Error(`Failed to load sources: ${error.message}`)

  let totalFetched = 0
  const errors = []

  for (const source of sources || []) {
    try {
      const count = await fetchGitHubSource(source)
      totalFetched += count

      // Update last_fetched_at
      await supabase
        .from('ai_pulse_sources')
        .update({ last_fetched_at: new Date().toISOString() })
        .eq('id', source.id)
    } catch (err) {
      errors.push(`${source.source_url}: ${err.message}`)
    }
  }

  return { fetched: totalFetched, errors }
}
