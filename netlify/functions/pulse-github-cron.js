/**
 * Netlify scheduled function — AI Pulse GitHub releases fetcher
 * Runs every 10 minutes: fetches GitHub releases for tracked repos
 * No GITHUB_TOKEN required — unauthenticated limit is 60 req/hour
 * 6 repos × 6 runs/hour = 36 req/hour — safely under the 60 limit
 */

import { runGitHubFetch } from '../../src/scraper/pulse-fetcher.js'

export const config = {
  schedule: '*/10 * * * *',
}

export const handler = async () => {
  try {
    const result = await runGitHubFetch()
    console.log(`[pulse-github-cron] fetched=${result.fetched} errors=${result.errors.length}`)
    if (result.errors.length) {
      console.warn('[pulse-github-cron]', result.errors.join(' | '))
    }
  } catch (err) {
    console.error('[pulse-github-cron] fatal:', err.message)
  }
  return { statusCode: 200 }
}
