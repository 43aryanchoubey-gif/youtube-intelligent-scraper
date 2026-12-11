import type { Config } from '@netlify/functions'

/**
 * Netlify Scheduled Function — runs every 10 minutes
 * Triggers the background pipeline function.
 * YouTube scraping is throttled inside the background function (max once per 2 hours)
 * to protect YouTube API quota. Catch-up analysis always runs every 10 minutes.
 */
export default async () => {
  const baseUrl = process.env.URL ?? process.env.DEPLOY_URL
  if (!baseUrl) {
    console.error('[pipeline-cron] No URL env var — cannot trigger background function')
    return
  }

  const cronSecret = process.env.CRON_SECRET
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cronSecret) {
    headers['x-cron-secret'] = cronSecret
  }

  // Call the background function — Netlify responds 202 immediately
  // and the function runs for up to 15 minutes
  const res = await fetch(`${baseUrl}/.netlify/functions/pipeline-run-background`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ triggered_by: 'cron', timestamp: new Date().toISOString() }),
  })

  console.log(`[pipeline-cron] Background function triggered — status ${res.status}`)
}

export const config: Config = {
  schedule: '*/10 * * * *',
}
