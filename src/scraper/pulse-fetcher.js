/**
 * AI Pulse orchestrator
 * Runs all fetchers, manages pipeline lock, writes status to settings table
 */

import { createClient } from '@supabase/supabase-js'
import { fetchAllGitHubReleases } from './github-releases.js'
import { fetchAllRssFeeds } from './rss-fetcher.js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

async function setSetting(key, value) {
  await supabase
    .from('settings')
    .upsert({ key, value: String(value), updated_at: new Date().toISOString() }, { onConflict: 'key' })
}

async function getSetting(key) {
  const { data } = await supabase.from('settings').select('value').eq('key', key).single()
  return data?.value ?? null
}

/**
 * Run RSS-only fetch (called every minute — no auth, no rate limits)
 */
export async function runRssFetch() {
  const allErrors = []
  let totalFetched = 0
  try {
    const rss = await fetchAllRssFeeds()
    totalFetched += rss.fetched
    allErrors.push(...rss.errors)
    await setSetting('pulse_rss_last_run', new Date().toISOString())
  } catch (err) {
    allErrors.push(err.message)
  }
  return { success: allErrors.length === 0, fetched: totalFetched, errors: allErrors }
}

/**
 * Run GitHub-only fetch (called every 10 minutes — 19 repos × 6/hour = 114 req/hour, needs GITHUB_TOKEN)
 */
export async function runGitHubFetch() {
  const allErrors = []
  let totalFetched = 0
  try {
    const github = await fetchAllGitHubReleases()
    totalFetched += github.fetched
    allErrors.push(...github.errors)
    await setSetting('pulse_github_last_run', new Date().toISOString())
  } catch (err) {
    allErrors.push(err.message)
  }
  return { success: allErrors.length === 0, fetched: totalFetched, errors: allErrors }
}

/**
 * Run full fetch cycle (RSS + GitHub) — used by CLI and manual triggers
 */
export async function runPulseFetch() {
  const isRunning = await getSetting('pulse_running')
  if (isRunning === 'true') {
    return { success: false, fetched: 0, errors: ['Pulse fetch already running — skipping'] }
  }

  await setSetting('pulse_running', 'true')
  let totalFetched = 0
  const allErrors = []

  try {
    const [rss, github] = await Promise.all([fetchAllRssFeeds(), fetchAllGitHubReleases()])
    totalFetched = rss.fetched + github.fetched
    allErrors.push(...rss.errors, ...github.errors)

    await setSetting('pulse_last_run', new Date().toISOString())
    await setSetting('pulse_updates_fetched', String(totalFetched))
    await setSetting('pulse_last_error', allErrors.length ? allErrors.join(' | ') : '')

    return { success: true, fetched: totalFetched, errors: allErrors }
  } catch (err) {
    await setSetting('pulse_last_error', err.message)
    return { success: false, fetched: totalFetched, errors: [err.message, ...allErrors] }
  } finally {
    await setSetting('pulse_running', 'false')
  }
}
