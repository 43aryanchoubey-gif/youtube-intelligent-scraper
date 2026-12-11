/**
 * Timestamp Extractor
 * Uses Claude to find the exact moments worth watching in high-value videos.
 * Runs on videos scoring 85+ that have full transcripts.
 */

import { spawnSync } from 'child_process'

/**
 * Extract relevant timestamps from a video transcript.
 * Returns array of {time, seconds, topic, relevance} or null on failure.
 */
export function extractTimestamps(videoId, title, transcript, interests, workContext = '') {
  if (!transcript || transcript.length < 200) return null

  const workSection = workContext
    ? `\nThe developer is currently building: ${workContext.substring(0, 500)}\n`
    : ''

  const prompt = `You are extracting the most valuable timestamps from a YouTube video transcript for a senior developer who builds AI-powered SaaS apps with Claude API, Next.js, Supabase, MCP, and n8n.

Video: "${title}"
Developer interests: ${interests.slice(0, 8).join(', ')}
${workSection}
Transcript (with approximate timing):
${transcript.substring(0, 6000)}

Identify 3-8 timestamps where genuinely useful technical content appears — code patterns, architecture decisions, specific API usage, or workflow techniques. Skip intros, ads, and generic explanations.

Return ONLY a JSON array, no other text:
[
  {"time": "2:34", "seconds": 154, "topic": "Setting up Supabase RLS policies", "relevance": "Shows exact SQL for row-level security on a SaaS multi-tenant schema"},
  {"time": "11:20", "seconds": 680, "topic": "Claude API streaming with Next.js", "relevance": "Uses ReadableStream + SSE pattern matching our dashboard approach"}
]

If the transcript has no clear timestamps or is too vague to extract useful moments, return: []`

  const result = spawnSync('claude', ['-p', prompt], {
    encoding: 'utf-8',
    timeout: 60000,
    maxBuffer: 1024 * 1024,
  })

  if (result.status !== 0 || !result.stdout?.trim()) return null

  try {
    const text = result.stdout.trim()
    const jsonMatch = text.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return null
    const timestamps = JSON.parse(jsonMatch[0])
    if (!Array.isArray(timestamps)) return null
    return timestamps.filter(t => t.time && t.topic)
  } catch {
    return null
  }
}

/**
 * Process all unextracted high-score videos that have transcripts.
 * Updates relevance_scores.key_timestamps in DB.
 */
export async function extractAllTimestamps(db, interests, workContext = '') {
  const videos = db.prepare(`
    SELECT
      v.id, v.title,
      t.full_text as transcript,
      r.score
    FROM videos v
    JOIN relevance_scores r ON v.id = r.video_id
    JOIN transcripts t ON v.id = t.video_id
    WHERE r.score >= 85
      AND (r.key_timestamps IS NULL OR r.key_timestamps = '')
    ORDER BY r.score DESC
  `).all()

  if (videos.length === 0) {
    console.log('✅ All high-score videos already have timestamps')
    return 0
  }

  console.log(`\n⏱️  Extracting timestamps for ${videos.length} top-scored video(s)...`)

  const updateStmt = db.prepare(
    'UPDATE relevance_scores SET key_timestamps = ? WHERE video_id = ?'
  )

  let extracted = 0
  for (const video of videos) {
    process.stdout.write(`\r   ${extracted + 1}/${videos.length}: ${video.title.substring(0, 50)}...`)
    const timestamps = extractTimestamps(video.id, video.title, video.transcript, interests, workContext)
    if (timestamps && timestamps.length > 0) {
      updateStmt.run(JSON.stringify(timestamps), video.id)
      extracted++
    }
  }

  console.log(`\n   ✅ Extracted timestamps for ${extracted}/${videos.length} videos`)
  return extracted
}
