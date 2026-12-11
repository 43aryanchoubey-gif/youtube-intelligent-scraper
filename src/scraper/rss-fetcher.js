/**
 * RSS feed fetcher for AI Pulse
 * Parses RSS/Atom XML from official AI blogs and writes to ai_pulse_updates
 */

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const FETCH_TIMEOUT_MS = 10_000

/**
 * Minimal RSS/Atom XML parser — no external deps
 * Handles both RSS 2.0 (<item>) and Atom (<entry>) formats
 */
function parseRssXml(xml) {
  const items = []

  // Support both RSS <item> and Atom <entry>
  const itemRegex = /<(?:item|entry)>([\s\S]*?)<\/(?:item|entry)>/g
  let match

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1]

    const title = decodeEntities(extractTag(block, 'title'))
    const link = extractTag(block, 'link') || extractAttrLink(block)
    const summary = decodeEntities(
      stripHtml(extractTag(block, 'summary') || extractTag(block, 'description') || '')
    ).slice(0, 500)
    const pubDate =
      extractTag(block, 'published') ||
      extractTag(block, 'updated') ||
      extractTag(block, 'pubDate')

    if (title && link && pubDate) {
      items.push({ title, link: link.trim(), summary: summary || null, pubDate })
    }
  }

  return items
}

function extractTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i'))
    || xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return m ? m[1].trim() : ''
}

function extractAttrLink(block) {
  const m = block.match(/<link[^>]+href=["']([^"']+)["']/i)
  return m ? m[1] : ''
}

function stripHtml(str) {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function decodeEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}

/**
 * Fetch and parse a single RSS source
 */
async function fetchRssSource(source) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  let xml
  try {
    const res = await fetch(source.source_url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'youtube-intelligent-scraper/1.0' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    xml = await res.text()
  } finally {
    clearTimeout(timeout)
  }

  const items = parseRssXml(xml)
  let inserted = 0

  for (const item of items) {
    const publishedAt = new Date(item.pubDate)
    if (isNaN(publishedAt.getTime())) continue

    const { error } = await supabase
      .from('ai_pulse_updates')
      .upsert({
        source_id: source.id,
        tool_name: source.tool_name,
        title: `${source.tool_name}: ${item.title}`,
        summary: item.summary,
        url: item.link,
        published_at: publishedAt.toISOString(),
        source_type: 'rss',
        raw_content: null,
      }, { onConflict: 'url', ignoreDuplicates: true })

    if (!error) inserted++
  }

  return inserted
}

/**
 * Run RSS fetcher for all enabled RSS sources
 * @returns {{ fetched: number, errors: string[] }}
 */
export async function fetchAllRssFeeds() {
  const { data: sources, error } = await supabase
    .from('ai_pulse_sources')
    .select('*')
    .eq('source_type', 'rss')
    .eq('enabled', true)

  if (error) throw new Error(`Failed to load sources: ${error.message}`)

  let totalFetched = 0
  const errors = []

  for (const source of sources || []) {
    try {
      const count = await fetchRssSource(source)
      totalFetched += count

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
