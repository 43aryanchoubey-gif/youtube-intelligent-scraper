/**
 * Netlify scheduled function — AI Pulse RSS fetcher
 * Runs every minute: fetches RSS feeds only (no auth, no rate limits)
 * RSS: 4 feeds × 60/hour = 240 req/hour — fine for all major tech blogs
 * GitHub releases are handled separately by pulse-github-cron (every 10 minutes)
 */

import { runRssFetch } from '../../src/scraper/pulse-fetcher.js'

export const config = {
  schedule: '* * * * *',
}

export const handler = async () => {
  try {
    const result = await runRssFetch()
    console.log(`[pulse-fetch-cron] fetched=${result.fetched} errors=${result.errors.length}`)
    if (result.errors.length) {
      console.warn('[pulse-fetch-cron]', result.errors.join(' | '))
    }
  } catch (err) {
    console.error('[pulse-fetch-cron] fatal:', err.message)
  }
  return { statusCode: 200 }
}
