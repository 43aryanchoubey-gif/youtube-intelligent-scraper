import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

function extractTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i'))
    || xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return m ? m[1].trim() : ''
}

function extractAttrLink(block: string): string {
  const m = block.match(/<link[^>]+href=["']([^"']+)["']/i)
  return m ? m[1] : ''
}

function decodeEntities(str: string): string {
  return str.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
}

function parseRssXml(xml: string) {
  const items: { title: string; link: string; summary: string | null; pubDate: string }[] = []
  const itemRegex = /<(?:item|entry)>([\s\S]*?)<\/(?:item|entry)>/g
  let match
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1]
    const title = decodeEntities(extractTag(block, 'title'))
    const link = extractTag(block, 'link') || extractAttrLink(block)
    const rawSummary = extractTag(block, 'summary') || extractTag(block, 'description') || ''
    const summary = decodeEntities(rawSummary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 500)
    const pubDate = extractTag(block, 'published') || extractTag(block, 'updated') || extractTag(block, 'pubDate')
    if (title && link && pubDate) items.push({ title, link: link.trim(), summary: summary || null, pubDate })
  }
  return items
}

export async function POST() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )

  const { data: sources } = await supabase.from('ai_pulse_sources').select('*').eq('enabled', true)
  if (!sources?.length) return NextResponse.json({ fetched: 0 })

  // Process ALL sources in parallel — total time = slowest source, not sum
  const results = await Promise.allSettled(
    sources.map(async (source) => {
      const rows: Record<string, unknown>[] = []

      if (source.source_type === 'rss') {
        const res = await fetch(source.source_url, {
          headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0' },
          signal: AbortSignal.timeout(8_000),
        })
        if (!res.ok) return 0
        const xml = await res.text()
        for (const item of parseRssXml(xml)) {
          const publishedAt = new Date(item.pubDate)
          if (isNaN(publishedAt.getTime())) continue
          rows.push({
            source_id: source.id, tool_name: source.tool_name,
            title: `${source.tool_name}: ${item.title}`, summary: item.summary,
            url: item.link, published_at: publishedAt.toISOString(), source_type: 'rss', raw_content: null,
          })
        }
      } else if (source.source_type === 'github') {
        // GitHub source fetching intentionally removed — was burning repo CI
        // minutes / GITHUB_TOKEN quota. Will be restored once a personal
        // GitHub PAT is wired in via GITHUB_TOKEN env var.
        return 0
      } else if (source.source_type === 'reddit') {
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
        const SIGNAL = /\b(release[ds]?|new model|new feature|launch|announc|changelog|breaking change|migration|upgrade|deprecat|discontinu|open.sourc|free tier|pricing|v\d+\.\d+|sdk\b|api (change|update|key|limit|endpoint)|now (support|available|free|live)|rolling out|shipped|just (released|launched|shipped|dropped))\b/i

        const res = await fetch(source.source_url, {
          headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0', 'Accept': 'application/rss+xml, text/xml' },
          signal: AbortSignal.timeout(8_000),
        })
        if (!res.ok) return 0
        const xml = await res.text()
        for (const item of parseRssXml(xml)) {
          const title = item.title
          if (title.length < 20) continue
          const publishedAt = new Date(item.pubDate)
          if (isNaN(publishedAt.getTime())) continue
          if (NOISE.some(p => p.test(title))) continue
          if (!SIGNAL.test(title)) continue
          rows.push({
            source_id: source.id, tool_name: source.tool_name,
            title: `${source.tool_name}: ${title}`, summary: item.summary,
            url: item.link, published_at: publishedAt.toISOString(), source_type: 'reddit', raw_content: null,
          })
        }
      }

      if (!rows.length) return 0
      // Single bulk upsert instead of N sequential calls
      const { error } = await supabase.from('ai_pulse_updates').upsert(rows, { onConflict: 'url', ignoreDuplicates: true })
      await supabase.from('ai_pulse_sources').update({ last_fetched_at: new Date().toISOString() }).eq('id', source.id)
      return error ? 0 : rows.length
    })
  )

  const totalFetched = results.reduce((sum, r) => sum + (r.status === 'fulfilled' ? (r.value ?? 0) : 0), 0)

  await supabase.from('settings').upsert(
    { key: 'pulse_last_run', value: new Date().toISOString(), updated_at: new Date().toISOString() },
    { onConflict: 'key' }
  )

  return NextResponse.json({ fetched: totalFetched })
}
