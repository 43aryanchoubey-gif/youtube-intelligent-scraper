/**
 * Learning Path Generator
 * Uses Claude to build a dependency-ordered weekly watch plan
 * from all high-value videos in the library.
 */

import { spawnSync } from 'child_process'

/**
 * Generate a structured weekly learning plan from scored videos.
 * Returns { weeks: [{week, theme, totalMinutes, videos: [{...}]}], generatedAt }
 */
export function generateLearningPath(db, interests, workContext = '') {
  // Fetch all relevant videos (score >= 60) with their metadata
  const videos = db.prepare(`
    SELECT
      v.id, v.title, v.url, v.duration,
      c.name as channel,
      r.score, r.key_topics, r.estimated_learning_value,
      r.prerequisites, r.key_takeaways, r.watch_priority,
      r.key_timestamps,
      CASE WHEN t.id IS NOT NULL THEN 1 ELSE 0 END as has_transcript
    FROM videos v
    JOIN channels c ON v.channel_id = c.id
    JOIN relevance_scores r ON v.id = r.video_id
    LEFT JOIN transcripts t ON v.id = t.video_id
    LEFT JOIN watch_history wh ON v.id = wh.video_id
    WHERE r.score >= 60
      AND wh.id IS NULL
    ORDER BY r.score DESC, r.watch_priority ASC
    LIMIT 60
  `).all()

  if (videos.length === 0) return null

  const totalMinutes = videos.reduce((sum, v) => sum + Math.round((v.duration || 0) / 60), 0)

  const videoList = videos.map((v, i) => {
    const topics = v.key_topics ? JSON.parse(v.key_topics).slice(0, 3).join(', ') : 'general'
    const prereqs = v.prerequisites ? JSON.parse(v.prerequisites).slice(0, 2).join(', ') : ''
    const mins = Math.round((v.duration || 0) / 60)
    return `${i + 1}. [${v.score}/100] "${v.title}" — ${v.channel} (${mins}min, ${v.estimated_learning_value || 'intermediate'})
   Topics: ${topics}${prereqs ? `\n   Prerequisites: ${prereqs}` : ''}`
  }).join('\n\n')

  const workSection = workContext
    ? `\nCurrent projects: ${workContext.substring(0, 600)}\n`
    : ''

  const prompt = `You are building a weekly learning path for a senior developer who builds AI-powered SaaS products with Claude API, Next.js, Supabase, MCP servers, and n8n.
${workSection}
Their learning priorities: ${interests.slice(0, 8).join(', ')}

Here are ${videos.length} relevant videos from their library (${totalMinutes} minutes total):

${videoList}

Create a 4-week learning plan. Rules:
- Max 5 videos per week, max 3 hours per week
- Order by dependencies: fundamentals before advanced, auth before RLS, basics before optimisation
- Group each week by a clear theme matching their actual work (e.g. "Week 1: Supabase Auth + RLS for SaaS", not generic)
- For each video explain in ONE sentence why to watch it NOW and what they'll implement from it
- Prioritise score 85+ videos in week 1-2
- Remaining videos go into a "backlog" section

Return ONLY valid JSON, no other text:
{
  "weeks": [
    {
      "week": 1,
      "theme": "Claude API + MCP Server Foundations",
      "total_minutes": 85,
      "videos": [
        {
          "id": "videoId",
          "title": "...",
          "channel": "...",
          "score": 92,
          "duration_mins": 18,
          "why_now": "Shows the exact MCP tool registration pattern needed for your current project",
          "order_reason": "Watch before the advanced MCP video — covers the base SDK"
        }
      ]
    }
  ],
  "backlog": [
    {"id": "videoId", "title": "...", "score": 65, "defer_reason": "Covers concepts not immediately relevant to current sprint"}
  ]
}`

  const result = spawnSync('claude', ['-p', prompt], {
    encoding: 'utf-8',
    timeout: 120000,
    maxBuffer: 2 * 1024 * 1024,
  })

  if (result.status !== 0 || !result.stdout?.trim()) {
    console.error('Learning path generation failed:', result.stderr?.substring(0, 200))
    return null
  }

  try {
    const text = result.stdout.trim()
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    const plan = JSON.parse(jsonMatch[0])
    return {
      ...plan,
      totalVideos: videos.length,
      totalMinutes,
      generatedAt: new Date().toISOString(),
    }
  } catch (e) {
    console.error('Failed to parse learning path JSON:', e.message)
    return null
  }
}

/**
 * Save learning path to settings table and return it.
 */
export function saveLearningPath(db, plan) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES ('learning_path', ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(JSON.stringify(plan))
}

/**
 * Get the stored learning path from DB.
 */
export function getLearningPath(db) {
  const row = db.prepare("SELECT value, updated_at FROM settings WHERE key = 'learning_path'").get()
  if (!row) return null
  try {
    return { ...JSON.parse(row.value), storedAt: row.updated_at }
  } catch {
    return null
  }
}
