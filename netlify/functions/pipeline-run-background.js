/**
 * Netlify background function — AI Pulse fetch + auto video analysis
 * Responds 202 immediately, runs async in background (up to 15 min)
 * Triggered by /api/pipeline/cron
 */

import { createClient } from '@supabase/supabase-js'
import Anthropic from '@anthropic-ai/sdk'
import { runPulseFetch } from '../../src/scraper/pulse-fetcher.js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

async function setSetting(key, value) {
  await supabase
    .from('settings')
    .upsert({ key, value: String(value), updated_at: new Date().toISOString() }, { onConflict: 'key' })
}

// ─── Auto-analysis helpers ────────────────────────────────────────────────────

function formatDuration(seconds) {
  if (!seconds) return 'unknown'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function summarizeTranscript(text, maxWords = 2000) {
  if (!text) return ''
  const words = text.split(/\s+/)
  if (words.length <= maxWords) return text
  return words.slice(0, maxWords).join(' ') + '...'
}

function buildBatchPrompt(videos, userInterests, workContext) {
  const interestsList = userInterests.join('\n- ')
  const workContextSection = workContext ? `\n## What this developer is currently building:\n${workContext}\n` : ''

  const videoBlocks = videos.map((v, idx) => `
VIDEO ${idx + 1} (id: ${v.id}):
  Title: ${v.title}
  Channel: ${v.channel}
  Duration: ${v.duration} | Views: ${v.views != null ? v.views.toLocaleString() : 'unknown'}
  Description: ${(v.description || '').substring(0, 800)}
  Transcript: ${v.transcript.substring(0, 1500)}`).join('\n')

  return `You are scoring YouTube videos for a senior developer who builds production SaaS apps using Claude Code autonomously. Your job is to score each video on how much it will DIRECTLY IMPROVE their Claude Code workflow, AI agent design, MCP server usage, and AI-assisted development patterns. Apply strict scoring — most videos should score below 60.

## Developer focus areas (what will genuinely improve their workflow):
- ${interestsList}
${workContextSection}## Scoring rubric — apply this precisely:

**85–100 (Must watch — direct workflow improvement):**
- Claude Code features: hooks, agents, skills, CLAUDE.md patterns, subagents, permission automation
- MCP (Model Context Protocol) server development, configuration, building new MCP tools
- AI agent architecture, multi-agent orchestration patterns, agentic loops
- Prompting techniques for code generation, context management, token efficiency
- Claude API advanced usage: streaming, tool use, RAG pipelines, caching, batch processing
- n8n + AI integration, automating AI workflows
- Context engineering, long-context strategies, knowledge retrieval for AI systems

**60–84 (Worth watching — improves AI development approach):**
- AI-assisted development workflows, pair programming with AI, developer productivity
- Cursor/Copilot/AI IDE patterns applicable to Claude Code workflows
- LLM application architecture improvements
- Testing and CI/CD patterns for agentic code generation
- Vector databases and embedding strategies for AI applications
- Building AI tools, CLI utilities, and developer tooling with LLMs

**30–59 (Low priority — useful tech but not workflow focused):**
- General web dev tutorials without AI workflow angle
- Backend/API development without AI component
- General TypeScript/JavaScript patterns not specific to AI development

**0–29 (Filter out — no workflow relevance):**
- Generic tutorials without AI or automation angle
- Business, marketing, or personal development content
- Mobile development, gaming, music, cooking, finance/trading

## Videos to analyse:
${videoBlocks}

For EACH video return a JSON object. Respond with ONLY valid JSON — no markdown, no extra text.

IMPORTANT for key_topics: The FIRST element must be one workflow category from this exact list: "claude-code", "agents", "mcp", "automation", "prompting", "ai-dev", "testing", "general". Then add 2–3 specific topic strings.

IMPORTANT for key_takeaways: These must be ACTIONABLE workflow improvements (e.g. "Use PostToolUse hooks to auto-validate generated code").

{
  "analyses": [
    {
      "video_id": "<id from above>",
      "score": <0-100>,
      "key_topics": ["<workflow-category>", "specific topic 2", "specific topic 3"],
      "estimated_learning_value": "<beginner|intermediate|advanced>",
      "watch_priority": <1-5>,
      "prerequisites": ["prereq1"],
      "key_takeaways": ["actionable improvement 1", "actionable improvement 2"],
      "reasoning": "<2-3 sentence explanation>"
    }
  ]
}`
}

function parseAnalysisResponse(output) {
  const stripped = output.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
  const match = stripped.match(/\{[\s\S]*"analyses"[\s\S]*\}/)
  if (!match) throw new Error(`No valid JSON found`)
  const parsed = JSON.parse(match[0])
  return parsed.analyses || []
}

async function runAutoAnalysis(anthropicKey, maxVideos = 200) {
  const client = new Anthropic({ apiKey: anthropicKey })

  // Get user interests — use the first user's interests, fall back to defaults
  let userInterests = [
    'Claude Code Claude API Anthropic SDK MCP Model Context Protocol',
    'AI agents multi-agent orchestration agentic workflows',
    'Next.js React TypeScript Supabase SaaS platform development',
    'n8n workflow automation AI integrations',
    'Prompt engineering LLM applications RAG vector databases',
    'Web scraping Playwright browser automation',
  ]
  let workContext = ''

  const { data: firstUser } = await supabase
    .from('users')
    .select('id')
    .limit(1)
    .single()

  if (firstUser) {
    const { data: interestRow } = await supabase
      .from('settings')
      .select('value')
      .eq('key', `user_interests_${firstUser.id}`)
      .single()
    if (interestRow?.value) {
      try { userInterests = JSON.parse(interestRow.value) } catch {}
    }
    const { data: ctxRow } = await supabase
      .from('settings')
      .select('value')
      .eq('key', `work_context_${firstUser.id}`)
      .single()
    if (ctxRow?.value) workContext = ctxRow.value
  }

  // Find all video IDs that have NO score at all (not even a NULL user_id score)
  const { data: allVideos } = await supabase
    .from('videos')
    .select('id')
    .order('created_at', { ascending: false })

  const { data: scoredVideos } = await supabase
    .from('relevance_scores')
    .select('video_id')

  const scoredSet = new Set((scoredVideos || []).map(r => r.video_id))
  const unanalysed = (allVideos || [])
    .map(r => r.id)
    .filter(id => !scoredSet.has(id))
    .slice(0, maxVideos)

  if (unanalysed.length === 0) {
    console.log('[auto-analysis] All videos already have scores')
    return { scored: 0, total: 0 }
  }

  console.log(`[auto-analysis] Processing ${unanalysed.length} unanalysed videos`)

  const batchSize = 10
  let totalSaved = 0

  for (let i = 0; i < unanalysed.length; i += batchSize) {
    const batch = unanalysed.slice(i, i + batchSize)

    const { data: videoData } = await supabase
      .from('videos')
      .select('id, title, description, duration, views, channels(name)')
      .in('id', batch)

    const { data: transcriptData } = await supabase
      .from('transcripts')
      .select('video_id, full_text')
      .in('video_id', batch)

    const transcriptMap = new Map()
    for (const t of (transcriptData || [])) {
      transcriptMap.set(t.video_id, t.full_text)
    }

    const videos = (videoData || []).map(v => ({
      id: v.id,
      title: v.title,
      channel: (Array.isArray(v.channels) ? v.channels[0]?.name : v.channels?.name) ?? 'Unknown',
      duration: formatDuration(v.duration),
      views: v.views,
      description: v.description || 'No description',
      transcript: summarizeTranscript(transcriptMap.get(v.id) || '', 2000) || 'No transcript available',
    }))

    if (videos.length === 0) continue

    try {
      const message = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 4096,
        messages: [{ role: 'user', content: buildBatchPrompt(videos, userInterests, workContext) }],
      })
      const responseText = message.content[0]?.type === 'text' ? message.content[0].text : ''
      const analyses = parseAnalysisResponse(responseText)

      for (const analysis of analyses) {
        const { error } = await supabase
          .from('relevance_scores')
          .insert({
            video_id: analysis.video_id,
            user_id: null,
            score: analysis.score,
            user_interests: JSON.stringify(userInterests),
            key_topics: JSON.stringify(analysis.key_topics || []),
            reasoning: analysis.reasoning || '',
            watch_priority: analysis.watch_priority || 3,
            estimated_learning_value: analysis.estimated_learning_value || 'intermediate',
            prerequisites: JSON.stringify(analysis.prerequisites || []),
            key_takeaways: JSON.stringify(analysis.key_takeaways || []),
          })

        if (!error) totalSaved++
      }

      console.log(`[auto-analysis] Batch ${Math.floor(i / batchSize) + 1}: saved ${analyses.length} scores`)
    } catch (err) {
      console.error(`[auto-analysis] Batch error: ${err.message}`)
    }
  }

  return { scored: totalSaved, total: unanalysed.length }
}

// ─── Main handler ─────────────────────────────────────────────────────────────

export const handler = async (event) => {
  // Verify cron secret if set
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const incomingSecret = event.headers?.['x-cron-secret']
    if (incomingSecret !== cronSecret) {
      return { statusCode: 401, body: 'Unauthorised' }
    }
  }

  // ── AI Pulse fetch (GitHub + RSS) ─────────────────────────────────────────
  try {
    const pulseResult = await runPulseFetch()
    console.log(`[pipeline-bg] Pulse fetch: ${pulseResult.fetched} updates, ${pulseResult.errors.length} errors`)
    if (pulseResult.errors.length) {
      console.warn('[pipeline-bg] Pulse errors:', pulseResult.errors.join(' | '))
    }
  } catch (err) {
    console.error('[pipeline-bg] Pulse fetch failed:', err.message)
    await setSetting('pulse_last_error', err.message)
  }

  // ── Auto AI analysis ──────────────────────────────────────────────────────
  const anthropicKey = process.env.ANTHROPIC_API_KEY
  if (anthropicKey) {
    try {
      const result = await runAutoAnalysis(anthropicKey, 200)
      console.log(`[pipeline-bg] Auto-analysis: ${result.scored}/${result.total} videos scored`)
      await setSetting('auto_analysis_last_run', new Date().toISOString())
      await setSetting('auto_analysis_last_count', String(result.scored))
    } catch (err) {
      console.error('[pipeline-bg] Auto-analysis failed:', err.message)
      await setSetting('auto_analysis_last_error', err.message)
    }
  } else {
    console.warn('[pipeline-bg] ANTHROPIC_API_KEY not set — skipping auto-analysis')
  }

  // ── Record pipeline run ───────────────────────────────────────────────────
  await setSetting('pipeline_last_run', new Date().toISOString())
  await setSetting('pipeline_running', 'false')

  return { statusCode: 200, body: JSON.stringify({ ok: true }) }
}
