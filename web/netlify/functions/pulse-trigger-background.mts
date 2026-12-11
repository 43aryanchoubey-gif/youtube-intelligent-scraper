import type { Handler } from '@netlify/functions'
import { createClient } from '@supabase/supabase-js'

/**
 * HTTP trigger — runs RSS + GitHub fetch on demand
 * Fully self-contained — no cross-directory imports
 */

function extractTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i'))
    || xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return m ? m[1].trim() : ''
}

function extractAttrLink(block: string): string {
  const m = block.match(/<link[^>]+href=["']([^"']+)["']/i)
  return m ? m[1] : ''
}

function stripHtml(str: string): string {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function decodeEntities(str: string): string {
  return str.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
}

function parseRssXml(xml: string) {
  const items: { title: string; link: string; summary: string | null; pubDate: string }[] = []
  const itemRegex = /<(?:item|entry)>([\s\S]*?)<\/(?:item|entry)>/g
  let match
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1]
    const title = decodeEntities(extractTag(block, 'title'))
    const link = extractTag(block, 'link') || extractAttrLink(block)
    const summary = decodeEntities(stripHtml(extractTag(block, 'summary') || extractTag(block, 'description') || '')).slice(0, 500)
    const pubDate = extractTag(block, 'published') || extractTag(block, 'updated') || extractTag(block, 'pubDate')
    if (title && link && pubDate) items.push({ title, link: link.trim(), summary: summary || null, pubDate })
  }
  return items
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  const { data: sources } = await supabase.from('ai_pulse_sources').select('*').eq('enabled', true)
  if (!sources?.length) return { statusCode: 200, body: JSON.stringify({ fetched: 0 }) }

  const githubHeaders: Record<string, string> = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'youtube-intelligent-scraper/1.0' }
  if (process.env.GITHUB_TOKEN) githubHeaders['Authorization'] = `Bearer ${process.env.GITHUB_TOKEN}`

  const NOISE = [
    /^(help|how do i|how to|why is|why does|why did|is it|can i|should i|what is|what are|what does)\b/i,
    /^(rant|unpopular opinion|debate|am i the only|eli5|explain|confused|struggling|need help|need advice)\b/i,
    /^(i made|i built|i created|i vibe.?coded|showcase|show off|my project|check out my)\b/i,
    /^(question[:\s]|asking|quick question)/i,
    /^(im |i'm |i am |i've |i hate |i love |my experience|my thoughts|my workflow)/i,
    /^(anyone|has anyone|does anyone|can anyone)/i,
    /^(look at|check this out|thought you|just (found|saw|noticed|tried|realised))\b/i,
    /^(damn|wtf|smh|bruh|psa: )/i,
    /^(daily|weekly|monthly) (thread|discussion|megathread|showcase)/i,
    /(megathread|mod post|pinned post)/i,
    /\?$/,
    /(meme|😂|🤣|💀|😭|😆|🤦|🙄|😤|🫡|👀)[.\s!]*$/,
    /(hallucinated|froze my|crashed my|broke my|deleted my|lost my)/i,
    /^(some (folks|people|users)|a lot of people|everyone is)/i,
    /^(this (is|was|isn't|wasn't)|just|only|so |ok so |okay so )/i,
    /^(how i |when i |when .+ accuses|my .+ experience|pair .+ with)/i,
    /^(best |worst |top \d|tier list|comparison|vs |which )/i,
    /\b(hours? a day|per day|daily driver|my setup|my workflow|hardware)\b/i,
    /\b(accuses|complains|argues|refuses|apologise|sorry|thank|praise)\b/i,
  ]
  // Only action/event keywords — model names alone are too broad (personal posts mention them)
  const SIGNAL = /\b(release[ds]?|new model|new feature|launch|announc|changelog|breaking change|migration|upgrade|deprecat|discontinu|open.sourc|free tier|pricing|v\d+\.\d+|sdk\b|api (change|update|key|limit|endpoint)|now (support|available|free|live)|rolling out|shipped|just (released|launched|shipped|dropped))\b/i

  /** Fetch a single source — returns count of new items inserted */
  async function fetchOne(source: any): Promise<number> {
    let count = 0

    if (source.source_type === 'rss') {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 8_000)
      let xml: string
      try {
        const res = await fetch(source.source_url, { signal: controller.signal, headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0' } })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        xml = await res.text()
      } finally { clearTimeout(timeout) }

      for (const item of parseRssXml(xml)) {
        const publishedAt = new Date(item.pubDate)
        if (isNaN(publishedAt.getTime())) continue
        const { error } = await supabase.from('ai_pulse_updates').upsert({
          source_id: source.id, tool_name: source.tool_name,
          title: `${source.tool_name}: ${item.title}`, summary: item.summary,
          url: item.link, published_at: publishedAt.toISOString(), source_type: 'rss', raw_content: null,
        }, { onConflict: 'url', ignoreDuplicates: true })
        if (!error) count++
      }
    } else if (source.source_type === 'reddit') {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 8_000)
      let xml: string
      try {
        const res = await fetch(source.source_url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0', 'Accept': 'application/rss+xml, text/xml' },
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        xml = await res.text()
      } finally { clearTimeout(timeout) }

      for (const item of parseRssXml(xml)) {
        const title = item.title
        if (title.length < 20) continue
        const publishedAt = new Date(item.pubDate)
        if (isNaN(publishedAt.getTime())) continue
        if (NOISE.some(p => p.test(title))) continue
        if (!SIGNAL.test(title)) continue
        const { error } = await supabase.from('ai_pulse_updates').upsert({
          source_id: source.id, tool_name: source.tool_name,
          title: `${source.tool_name}: ${title}`, summary: item.summary,
          url: item.link, published_at: publishedAt.toISOString(), source_type: 'reddit', raw_content: null,
        }, { onConflict: 'url', ignoreDuplicates: true })
        if (!error) count++
      }
    } else if (source.source_type === 'github') {
      const res = await fetch(`${source.source_url}?per_page=10`, { headers: githubHeaders })
      if (!res.ok) throw new Error(`GitHub API ${res.status}`)
      const releases = await res.json() as any[]
      for (const release of releases) {
        if (release.draft) continue
        const summary = (release.body || '').replace(/#{1,6}\s/g, '').replace(/\*\*/g, '').replace(/`/g, '').trim().slice(0, 500) || null
        const { error } = await supabase.from('ai_pulse_updates').upsert({
          source_id: source.id, tool_name: source.tool_name,
          title: `${source.tool_name}: ${release.tag_name} — ${release.name || release.tag_name}`,
          summary, url: release.html_url, published_at: release.published_at, source_type: 'github', raw_content: release.body || null,
        }, { onConflict: 'url', ignoreDuplicates: true })
        if (!error) count++
      }
    }

    await supabase.from('ai_pulse_sources').update({ last_fetched_at: new Date().toISOString() }).eq('id', source.id)
    return count
  }

  // Log run start
  const runStart = Date.now()
  const { data: runRow } = await supabase.from('job_run_history').insert({ job_id: 'pulse-fetch', status: 'running' }).select('id').single()
  const runId = runRow?.id

  // Fetch ALL sources in parallel — each has its own 8s timeout
  const results = await Promise.allSettled(sources.map(s => fetchOne(s)))
  let totalFetched = 0
  const failedSources: string[] = []
  for (const r of results) {
    if (r.status === 'fulfilled') totalFetched += r.value
    else { failedSources.push(String(r.reason)); console.error(`[pulse-trigger] Source failed: ${r.reason}`) }
  }

  // Generate notifications for high-signal updates (GitHub releases, breaking changes)
  if (totalFetched > 0) {
    try {
      // Get all users who have interests set
      const { data: allUserSettings } = await supabase
        .from('user_settings')
        .select('user_id, value')
        .eq('key', 'interests')

      // Get updates inserted in the last 15 minutes (this run's window)
      const { data: recentUpdates } = await supabase
        .from('ai_pulse_updates')
        .select('id, tool_name, title, source_type, url')
        .gte('created_at', new Date(Date.now() - 15 * 60_000).toISOString())
        .in('source_type', ['github', 'rss'])

      if (recentUpdates?.length && allUserSettings?.length) {
        const notifications: { user_id: string; type: string; payload: Record<string, unknown> }[] = []
        for (const userSetting of allUserSettings) {
          let interests: string[] = []
          try { interests = JSON.parse(userSetting.value) } catch { continue }
          if (!interests.length) continue

          const interestPattern = new RegExp(interests.map(i => i.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i')
          for (const update of recentUpdates) {
            if (interestPattern.test(update.title) || interestPattern.test(update.tool_name)) {
              notifications.push({
                user_id: userSetting.user_id,
                type: 'pulse_update',
                payload: { title: update.title, tool_name: update.tool_name, source_type: update.source_type, url: update.url },
              })
            }
          }
        }
        if (notifications.length) {
          await supabase.from('notifications').insert(notifications.slice(0, 50)) // Cap at 50 per run
        }
      }
    } catch (err: any) {
      console.error(`[pulse-trigger] Notification generation failed: ${err.message}`)
    }
  }

  // Log run completion
  const durationMs = Date.now() - runStart
  if (runId) {
    await supabase.from('job_run_history').update({
      finished_at: new Date().toISOString(),
      duration_ms: durationMs,
      status: failedSources.length > sources.length / 2 ? 'error' : 'success',
      items_processed: totalFetched,
      error_message: failedSources.length ? failedSources.slice(0, 3).join('; ') : null,
      metadata: { source_count: sources.length, failed_count: failedSources.length },
    }).eq('id', runId)
  }

  await supabase.from('settings').upsert({ key: 'pulse_last_run', value: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'key' })
  console.log(`[pulse-trigger] Done — fetched ${totalFetched} in ${durationMs}ms`)
  return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fetched: totalFetched }) }
}
