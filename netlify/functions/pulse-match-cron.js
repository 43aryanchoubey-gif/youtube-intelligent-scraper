/**
 * Netlify scheduled function — AI Pulse YouTube matcher
 * Runs every hour: finds YouTube videos that covered each update
 * Quota safe — most hourly runs have 0 new updates = 0 API calls
 * Worst case busy day: ~3 releases × ~105 units = ~315 units total (well under 10k/day)
 */

import { runPulseMatcher } from '../../src/scraper/pulse-matcher.js'

export const config = {
  schedule: '0 * * * *',
}

export const handler = async () => {
  try {
    const result = await runPulseMatcher()
    console.log(`[pulse-match-cron] matched=${result.matched} errors=${result.errors.length}`)
    if (result.errors.length) {
      console.warn('[pulse-match-cron]', result.errors.join(' | '))
    }
  } catch (err) {
    console.error('[pulse-match-cron] fatal:', err.message)
  }
  return { statusCode: 200 }
}
