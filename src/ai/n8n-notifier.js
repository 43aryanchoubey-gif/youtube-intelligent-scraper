/**
 * n8n Webhook Notifier
 * Posts high-value videos (85+) to n8n which forwards to Google Chat.
 * Only fires once per video (n8n_notified flag in DB).
 */

/**
 * Post a single video notification to n8n webhook.
 * n8n handles Google Chat formatting and routing.
 */
async function postToN8n(webhookUrl, payload) {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`n8n webhook returned ${res.status}`)
}

/**
 * Notify team about all un-notified high-score videos.
 * Skips silently if N8N_WEBHOOK_URL is not configured.
 */
export async function notifyNewHighScoreVideos(db) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL
  if (!webhookUrl) return 0

  const videos = db.prepare(`
    SELECT
      v.id, v.title, v.url, v.duration,
      c.name as channel_name,
      r.score, r.key_topics, r.reasoning, r.key_timestamps,
      r.estimated_learning_value
    FROM videos v
    JOIN channels c ON v.channel_id = c.id
    JOIN relevance_scores r ON v.id = r.video_id
    WHERE r.score >= 85
      AND r.n8n_notified = 0
    ORDER BY r.score DESC
  `).all()

  if (videos.length === 0) return 0

  console.log(`\n📡 Notifying team about ${videos.length} high-value video(s) via n8n...`)

  const markNotified = db.prepare(
    'UPDATE relevance_scores SET n8n_notified = 1 WHERE video_id = ?'
  )

  let sent = 0
  for (const video of videos) {
    try {
      const topics = video.key_topics ? JSON.parse(video.key_topics) : []
      const timestamps = video.key_timestamps ? JSON.parse(video.key_timestamps) : []

      const payload = {
        type: 'high_value_video',
        video: {
          id: video.id,
          title: video.title,
          url: video.url,
          channel: video.channel_name,
          score: video.score,
          level: video.estimated_learning_value,
          topics: topics.slice(0, 5),
          reasoning: video.reasoning,
          timestamps: timestamps.slice(0, 4),
        },
        // Pre-formatted for Google Chat card
        google_chat: {
          title: `🔥 Score ${video.score}/100 — ${video.title}`,
          subtitle: `${video.channel_name} · ${video.estimated_learning_value || 'intermediate'}`,
          topics_line: topics.slice(0, 4).join(' · '),
          key_moments: timestamps.map(t => `${t.time} — ${t.topic}`).join('\n'),
          url: video.url,
        },
      }

      await postToN8n(webhookUrl, payload)
      markNotified.run(video.id)
      sent++
      console.log(`   ✅ Sent: ${video.title.substring(0, 60)} (${video.score}/100)`)

      // Rate-limit to avoid spamming
      if (sent < videos.length) {
        await new Promise(resolve => setTimeout(resolve, 500))
      }
    } catch (e) {
      console.error(`   ❌ Failed to notify for ${video.id}: ${e.message}`)
    }
  }

  console.log(`   📡 ${sent}/${videos.length} notifications sent`)
  return sent
}

/**
 * Notify team about a new Claude Code release with matched videos.
 */
export async function notifyClaudeCodeUpdate(release, matches) {
  const webhookUrl = process.env.N8N_WEBHOOK_URL
  if (!webhookUrl) return

  // Build Google Chat formatted message
  const matchLines = matches.slice(0, 4).map(m => {
    const video = m.videos[0]
    const timestamp = video.timestamps[0] ? ` (watch at ${video.timestamps[0].time})` : ''
    return `• *${m.feature.substring(0, 80)}*\n  📺 ${video.title}${timestamp}`
  }).join('\n')

  const payload = {
    type: 'claude_code_update',
    release: {
      version: release.tag,
      date: release.date,
      features: release.features.slice(0, 8),
      url: `https://github.com/anthropics/claude-code/releases/tag/${release.tag}`,
    },
    matches: matches.map(m => ({
      feature: m.feature,
      explanation: m.explanation,
      videos: m.videos.slice(0, 2),
    })),
    // Pre-formatted for Google Chat
    google_chat: {
      title: `🆕 Claude Code ${release.tag} released`,
      subtitle: `${release.features.length} changes · ${matches.length} relevant video(s) matched`,
      body: matchLines || 'No matching videos in library for this release.',
      release_url: `https://github.com/anthropics/claude-code/releases/tag/${release.tag}`,
    },
  }

  try {
    await postToN8n(webhookUrl, payload)
    console.log(`   📡 Claude Code ${release.tag} update sent to team`)
  } catch (e) {
    console.error(`   ❌ Failed to notify Claude Code update: ${e.message}`)
  }
}

/**
 * Test the webhook with a dummy payload.
 */
export async function testWebhook(webhookUrl) {
  await postToN8n(webhookUrl, {
    type: 'test',
    message: 'YouTube Intelligent Scraper webhook is connected ✅',
    timestamp: new Date().toISOString(),
  })
}
