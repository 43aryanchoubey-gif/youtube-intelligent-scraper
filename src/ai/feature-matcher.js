/**
 * Feature Matcher
 * Given new Claude Code release features, finds relevant videos in the library
 * and returns matched pairs for team notification.
 */

import { spawnSync } from 'child_process'

/**
 * Match a list of new Claude Code features against the video library.
 * Returns array of { feature, videos: [{id, title, channel, score, url, timestamps}] }
 */
export function matchFeaturesToVideos(db, newFeatures, releases) {
  if (!newFeatures.length) return []

  // Get all high-quality videos with their topics and timestamps
  const videos = db.prepare(`
    SELECT
      v.id, v.title, v.url,
      c.name as channel,
      r.score, r.key_topics, r.key_timestamps, r.reasoning
    FROM videos v
    JOIN channels c ON v.channel_id = c.id
    JOIN relevance_scores r ON v.id = r.video_id
    WHERE r.score >= 60
    ORDER BY r.score DESC
    LIMIT 80
  `).all()

  if (!videos.length) return []

  const videoList = videos.map((v, i) => {
    const topics = v.key_topics ? JSON.parse(v.key_topics).join(', ') : ''
    const timestamps = v.key_timestamps
      ? JSON.parse(v.key_timestamps).slice(0, 3).map(t => `${t.time}: ${t.topic}`).join(' | ')
      : ''
    return `${i + 1}. [${v.id}] "${v.title}" (${v.channel}, ${v.score}/100)
   Topics: ${topics}${timestamps ? `\n   Key moments: ${timestamps}` : ''}`
  }).join('\n\n')

  const featureList = newFeatures.slice(0, 15).map((f, i) => `${i + 1}. ${f}`).join('\n')
  const releaseTag = releases[0]?.tag || 'latest'

  const prompt = `Claude Code ${releaseTag} just shipped these new features:

${featureList}

Here are videos in our library:

${videoList}

For each NEW FEATURE that has a directly relevant video in the library, return a match. Only match if the video genuinely covers that specific feature or its prerequisites. Skip features with no good match.

Return ONLY valid JSON:
[
  {
    "feature": "exact feature text from above",
    "video_ids": ["id1"],
    "explanation": "This video covers the MCP server setup pattern that this new feature extends"
  }
]

If nothing matches well, return: []`

  const result = spawnSync('claude', ['-p', prompt], {
    encoding: 'utf-8',
    timeout: 60000,
    maxBuffer: 1024 * 1024,
  })

  if (result.status !== 0 || !result.stdout?.trim()) return []

  try {
    const text = result.stdout.trim()
    const jsonMatch = text.match(/\[[\s\S]*\]/)
    if (!jsonMatch) return []
    const matches = JSON.parse(jsonMatch[0])
    if (!Array.isArray(matches)) return []

    // Enrich matches with full video data
    return matches
      .filter(m => m.video_ids?.length)
      .map(m => ({
        feature: m.feature,
        explanation: m.explanation,
        videos: m.video_ids
          .map(id => videos.find(v => v.id === id))
          .filter(Boolean)
          .map(v => ({
            id: v.id,
            title: v.title,
            channel: v.channel,
            score: v.score,
            url: v.url,
            timestamps: v.key_timestamps ? JSON.parse(v.key_timestamps).slice(0, 2) : [],
          })),
      }))
      .filter(m => m.videos.length > 0)
  } catch {
    return []
  }
}
