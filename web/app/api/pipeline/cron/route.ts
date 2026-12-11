import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'
export const maxDuration = 10

export async function GET(req: Request) {
  // Verify cron secret
  const auth = req.headers.get('authorization') ?? req.headers.get('x-cron-secret')
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && auth !== `Bearer ${cronSecret}` && auth !== cronSecret) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  // Check if pipeline already running
  const { data: lock } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'pipeline_running')
    .single()

  if (lock?.value === 'true') {
    return NextResponse.json({ skipped: true, reason: 'Pipeline already running' })
  }

  // Record trigger time
  await supabase.from('settings').upsert(
    { key: 'pipeline_last_trigger', value: new Date().toISOString(), updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  )

  // Trigger the Netlify background function
  // It handles scraping + transcripts + analysis + notifications + lock management
  const baseUrl = process.env.URL ?? process.env.DEPLOY_URL ?? process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : null

  const deployUrl = process.env.URL ?? process.env.DEPLOY_URL

  if (!deployUrl) {
    // Can't call background function without knowing the URL (local dev mode)
    return NextResponse.json({
      started: false,
      reason: 'No DEPLOY_URL set — run pipeline locally via CLI: node src/cli/pipeline.js run',
    })
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cronSecret) headers['x-cron-secret'] = cronSecret

  // Fire-and-forget — background function responds 202 immediately
  fetch(`${deployUrl}/.netlify/functions/pipeline-run-background`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ triggered_by: 'api', timestamp: new Date().toISOString() }),
  }).catch(err => console.error('[pipeline/cron] Failed to trigger background function:', err.message))

  return NextResponse.json({ started: true, mode: 'background-function' })
}
