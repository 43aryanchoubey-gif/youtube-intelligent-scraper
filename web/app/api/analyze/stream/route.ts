import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getSupabase } from '@/lib/supabase'
import { getInterests, getWorkContext } from '@/lib/interests'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // 5 minutes

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatDuration(seconds: number | null): string {
  if (!seconds) return 'unknown'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function summarizeTranscript(text: string, maxWords = 4000): string {
  if (!text) return ''
  const words = text.split(/\s+/)
  if (words.length <= maxWords) return text
  return words.slice(0, maxWords).join(' ') + '...'
}

function buildBatchPrompt(videos: Array<{
  id: string; title: string; channel: string; duration: string
  views: number | null; description: string; transcript: string; hasTranscript: boolean
}>, userInterests: string[], workContext: string): string {
  const interestsList = userInterests.join('\n- ')
  const workContextSection = workContext
    ? `\n## What this developer is currently building:\n${workContext}\n`
    : ''

  const videoBlocks = videos.map((v, idx) => {
    const wordCount = v.hasTranscript ? v.transcript.split(/\s+/).length : 0
    const transcriptLine = v.hasTranscript
      ? `  Transcript (${wordCount} words — ground your analysis in this): ${v.transcript}`
      : `  Transcript: NOT AVAILABLE — cap score at 65 unless title unambiguously matches 85–100 criteria`
    return `
VIDEO ${idx + 1} (id: ${v.id}):
  Title: ${v.title}
  Channel: ${v.channel}
  Duration: ${v.duration} | Views: ${v.views != null ? v.views.toLocaleString() : 'unknown'}
  Description: ${v.description.substring(0, 600)}
  ${transcriptLine}`
  }).join('\n')

  return `You are scoring YouTube videos for a senior developer who builds production SaaS apps using Claude Code autonomously. Score each video on how much it will DIRECTLY IMPROVE their Claude Code workflow, AI agent design, MCP server usage, and AI-assisted development. Apply strict scoring — most videos should score below 60.

CRITICAL: For videos WITH transcripts — your analysis MUST be grounded in what was actually said and demonstrated. Key takeaways must quote or directly paraphrase specific techniques from the transcript. Do NOT score based on the title alone.
For videos WITHOUT transcripts — score conservatively, cap at 65.

## Developer focus areas:
- ${interestsList}
${workContextSection}## Scoring rubric:

**85–100 (Must watch — direct workflow improvement):**
- Claude Code features: hooks (PreToolUse/PostToolUse/UserPromptSubmit/SubagentStart/SubagentStop), agents, skills, CLAUDE.md patterns, subagents, permission automation
- MCP (Model Context Protocol) server development, configuration, building new MCP tools, MCP orchestration
- AI agent architecture, multi-agent orchestration patterns, agentic loops
- Prompting techniques for code generation, context management, token efficiency, system prompt design
- Claude API advanced usage: streaming, tool use, RAG pipelines, caching, batch processing
- n8n + AI integration, automating AI workflows with external APIs and agents
- Agentic development patterns, autonomous code execution, self-healing workflows
- Context engineering, long-context strategies, knowledge retrieval for AI systems

**60–84 (Worth watching — improves AI development approach):**
- AI-assisted development workflows, pair programming with AI, developer productivity with AI tools
- Cursor/Copilot/AI IDE patterns that are applicable to Claude Code workflows
- LLM application architecture that improves how you build AI-powered products
- Testing and CI/CD patterns designed for agentic code generation
- Web scraping and data extraction using AI (Firecrawl, Playwright + AI, browser automation)
- Vector databases and embedding strategies for AI applications
- Prompt engineering for production systems
- Building AI tools, CLI utilities, and developer tooling with LLMs

**30–59 (Low priority — useful tech but not workflow focused):**
- General web dev tutorials (React, Next.js, Tailwind, Supabase) without AI workflow angle
- Backend/API development without AI component
- DevOps and deployment without connection to AI workflow improvement
- General TypeScript/JavaScript patterns not specific to AI development

**0–29 (Filter out — no workflow relevance):**
- Generic tutorials without any AI or automation angle
- Business, marketing, or personal development content
- Mobile development, gaming, music, cooking, finance/trading
- YouTube growth and content creation tutorials

## Videos to analyse:
${videoBlocks}

Respond with ONLY valid JSON — no markdown, no extra text.

IMPORTANT for key_topics: first element MUST be one of: "claude-code", "agents", "mcp", "automation", "prompting", "ai-dev", "testing", "general". Then 2–3 specific topic strings.
IMPORTANT for key_takeaways: extract SPECIFIC techniques, commands, configurations, or code patterns actually demonstrated in the video. If transcript is available, paraphrase directly from what was said — not generic advice. Minimum 3 takeaways.
IMPORTANT for reasoning: cite specific content from the transcript that drove the score.

{
  "analyses": [
    {
      "video_id": "<id from above>",
      "score": <0-100>,
      "key_topics": ["<workflow-category>", "specific topic 2", "specific topic 3"],
      "estimated_learning_value": "<beginner|intermediate|advanced>",
      "watch_priority": <1-5>,
      "prerequisites": ["prereq1"],
      "key_takeaways": ["specific technique 1", "specific technique 2", "specific technique 3"],
      "reasoning": "<2-3 sentences grounded in what was actually covered — specific tools, patterns, or code demonstrated>",
      "analysed_with": "<transcript|title_description>"
    }
  ]
}`
}

function parseAnalysisResponse(output: string): Array<Record<string, unknown>> {
  const stripped = output.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
  const match = stripped.match(/\{[\s\S]*"analyses"[\s\S]*\}/)
  if (!match) throw new Error(`No valid JSON with "analyses" key found. Raw: ${output.substring(0, 300)}`)
  const parsed = JSON.parse(match[0])
  return parsed.analyses || []
}

// ─── Route ───────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) {
    return new Response(
      `data: ${JSON.stringify({ type: 'error', message: 'Unauthorised' })}\n\ndata: ${JSON.stringify({ type: 'done', code: 1, success: false })}\n\n`,
      { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } }
    )
  }
  const userId = user.id

  const body = await req.json() as { interests?: string[]; batchSize?: number; limit?: number; workContext?: string }

  const interests = body.interests?.length ? body.interests : await getInterests(userId)
  // Reduced from 15 to 5 — each video now carries ~4000 words of transcript
  const batchSize = Math.min(body.batchSize || 5, 8)
  const limit = body.limit
  const workContext = body.workContext || (await getWorkContext(userId))

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    return new Response(
      `data: ${JSON.stringify({ type: 'error', message: 'ANTHROPIC_API_KEY not configured in environment' })}\n\ndata: ${JSON.stringify({ type: 'done', code: 1, success: false })}\n\n`,
      { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } }
    )
  }

  const client = new Anthropic({ apiKey })
  const supabase = getSupabase()
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      try {
        send({ type: 'start', message: 'Starting AI analysis...', interests })

        // ── Fetch unanalysed video IDs ──────────────────────────────────────
        const [allVideosResult, analyzedResult] = await Promise.all([
          supabase.from('videos').select('id').order('created_at', { ascending: false }),
          supabase.from('relevance_scores').select('video_id').eq('user_id', userId),
        ])

        if (allVideosResult.error) throw new Error(`Failed to fetch videos: ${allVideosResult.error.message}`)

        const analyzedSet = new Set(
          (analyzedResult.data || []).map((r: { video_id: string }) => r.video_id)
        )

        let videoIds: string[] = (allVideosResult.data || [])
          .map((r: { id: string }) => r.id)
          .filter((id: string) => !analyzedSet.has(id))

        if (limit) videoIds = videoIds.slice(0, limit)

        if (videoIds.length === 0) {
          send({ type: 'log', message: 'No unanalysed videos found — all videos already have scores.' })
          send({ type: 'done', code: 0, success: true, scored: 0 })
          controller.close()
          return
        }

        send({ type: 'log', message: `Found ${videoIds.length} unanalysed videos` })

        const totalBatches = Math.ceil(videoIds.length / batchSize)
        let totalSaved = 0

        for (let i = 0; i < videoIds.length; i += batchSize) {
          const batch = videoIds.slice(i, i + batchSize)
          const batchNum = Math.floor(i / batchSize) + 1

          send({ type: 'batch', message: `Batch ${batchNum}/${totalBatches} — videos ${i + 1}–${Math.min(i + batchSize, videoIds.length)}` })

          // ── Fetch video data for this batch ───────────────────────────────
          const { data: videoData, error: fetchErr } = await supabase
            .from('videos')
            .select('id, title, description, duration, views, channels(name)')
            .in('id', batch)

          if (fetchErr) {
            send({ type: 'error', message: `Failed to fetch video data: ${fetchErr.message}` })
            continue
          }

          const { data: transcriptData } = await supabase
            .from('transcripts')
            .select('video_id, full_text')
            .in('video_id', batch)

          const transcriptMap = new Map<string, string>()
          for (const t of transcriptData || []) {
            transcriptMap.set(t.video_id, t.full_text)
          }

          const videos = (videoData || []).map((v: any) => {
            const rawTranscript = transcriptMap.get(v.id) || ''
            const hasTranscript = rawTranscript.length > 0
            return {
              id: v.id,
              title: v.title,
              channel: (Array.isArray(v.channels) ? v.channels[0]?.name : v.channels?.name) ?? 'Unknown',
              duration: formatDuration(v.duration),
              views: v.views,
              description: v.description || 'No description',
              transcript: hasTranscript ? summarizeTranscript(rawTranscript, 4000) : '',
              hasTranscript,
            }
          })

          if (videos.length === 0) {
            send({ type: 'log', message: `Batch ${batchNum}: no video data found, skipping` })
            continue
          }

          const transcriptCount = videos.filter(v => v.hasTranscript).length
          send({ type: 'log', message: `Batch ${batchNum}: calling Claude API for ${videos.length} videos (${transcriptCount} with transcripts)...` })

          // ── Call Anthropic API ────────────────────────────────────────────
          let responseText: string
          try {
            const message = await client.messages.create({
              model: 'claude-opus-4-6',
              max_tokens: 6144,
              messages: [{ role: 'user', content: buildBatchPrompt(videos, interests, workContext) }],
            })
            responseText = message.content[0].type === 'text' ? message.content[0].text : ''
          } catch (err: any) {
            send({ type: 'error', message: `Claude API error: ${err.message}` })
            send({ type: 'log', message: `Skipping batch ${batchNum}` })
            continue
          }

          // ── Parse response ────────────────────────────────────────────────
          let analyses: Array<Record<string, unknown>>
          try {
            analyses = parseAnalysisResponse(responseText)
          } catch (err: any) {
            send({ type: 'error', message: `Failed to parse response: ${err.message}` })
            continue
          }

          // ── Save to Supabase ──────────────────────────────────────────────
          let batchSaved = 0
          for (const analysis of analyses) {
            try {
              const { error: upsertErr } = await supabase
                .from('relevance_scores')
                .upsert({
                  video_id: analysis.video_id,
                  user_id: userId,
                  score: analysis.score,
                  user_interests: JSON.stringify(interests),
                  key_topics: JSON.stringify(analysis.key_topics || []),
                  reasoning: analysis.reasoning || '',
                  watch_priority: analysis.watch_priority || 3,
                  estimated_learning_value: analysis.estimated_learning_value || 'intermediate',
                  prerequisites: JSON.stringify(analysis.prerequisites || []),
                  key_takeaways: JSON.stringify(analysis.key_takeaways || []),
                }, { onConflict: 'video_id,user_id' })

              if (upsertErr) throw new Error(upsertErr.message)

              send({ type: 'scored', videoId: analysis.video_id, score: analysis.score, message: `✅ ${analysis.video_id} — score: ${analysis.score}` })
              batchSaved++
              totalSaved++
            } catch (err: any) {
              send({ type: 'error', message: `Failed to save ${analysis.video_id}: ${err.message}` })
            }
          }

          send({ type: 'log', message: `Batch ${batchNum} complete — saved ${batchSaved}/${videos.length}` })
        }

        send({ type: 'done', code: 0, success: true, scored: totalSaved, total: videoIds.length })
      } catch (err: any) {
        send({ type: 'error', message: err.message })
        send({ type: 'done', code: 1, success: false })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
