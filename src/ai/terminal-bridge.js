/**
 * Terminal Claude Bridge
 * Uses `claude -p` CLI to analyse videos automatically — no API key required
 * Supabase backend
 */

import { getVideoById, getTranscriptByVideoId, upsertRelevanceScore, getAllUsers, getUserSettingValue, getUnanalysedVideoIds } from '../database/queries.js'
import { formatDuration } from '../scraper/youtube-api.js'
import { summarizeTranscript } from '../scraper/transcript.js'
import { spawnSync } from 'child_process'

/**
 * Build the analysis prompt for a batch of videos.
 * Now includes user goals, roadblocks, and prior knowledge for personalised outcomes.
 */
function buildBatchPrompt(videos, userInterests, workContext, refinement = null) {
  const interestsList = userInterests.join('\n- ')

  const workContextSection = workContext
    ? `\n## What this developer is currently building:\n${workContext}\n`
    : ''

  // Goal-personalised sections from refinement settings
  let goalsSection = ''
  if (refinement) {
    const goals = refinement.goals || []
    const roadblocks = refinement.roadblocks || []
    const priorKnowledge = refinement.priorKnowledge || []

    if (goals.length > 0) {
      goalsSection += `\n## User's specific goals (score HIGHER for videos that help achieve these):\n- ${goals.join('\n- ')}\n`
    }
    if (roadblocks.length > 0) {
      goalsSection += `\n## User's current roadblocks (score HIGHER for videos that solve these problems):\n- ${roadblocks.join('\n- ')}\n`
    }
    if (priorKnowledge.length > 0) {
      goalsSection += `\n## User already knows (score LOWER for videos that only cover these basics):\n- ${priorKnowledge.join('\n- ')}\n`
    }
  }

  const videoBlocks = videos.map((v, idx) => `
VIDEO ${idx + 1} (id: ${v.id}):
  Title: ${v.title}
  Channel: ${v.channel}
  Duration: ${v.duration} | Views: ${v.views != null ? v.views.toLocaleString() : 'unknown'}
  Description: ${(v.description || '').substring(0, 800)}
  Transcript: ${(v.transcript || '').substring(0, 6000)}`).join('\n')

  return `You are scoring YouTube videos for a senior developer who builds production SaaS apps using Claude Code autonomously. Your job is to score each video on how much it will DIRECTLY IMPROVE their Claude Code workflow, AI agent design, MCP server usage, and AI-assisted development patterns. Apply strict scoring — most videos should score below 60.

## Developer focus areas (what will genuinely improve their workflow):
- ${interestsList}
${workContextSection}${goalsSection}## Scoring rubric — apply this precisely:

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
- Generic tutorials on technologies without any AI or automation angle
- Business, marketing, or personal development content
- Mobile development, gaming, music, cooking, finance/trading
- Content that does not improve how they build with AI tools
- YouTube growth and content creation tutorials

## Videos to analyse:
${videoBlocks}

For EACH video return a JSON object. Respond with ONLY valid JSON — no markdown, no extra text.

IMPORTANT for key_topics: The FIRST element must be one workflow category from this exact list: "claude-code", "agents", "mcp", "automation", "prompting", "ai-dev", "testing", "general". Then add 2–3 specific topic strings.

IMPORTANT for key_takeaways: These must be "How to..." statements that describe what the user will learn from this video, personalised to their goals. Start each with "How to" — e.g. "How to build a plan-create-test-deploy workflow with Claude Code", "How to break down GitHub issues into atomic tasks for Claude". Generate 3-5 per video. These should be SPECIFIC to what this video teaches, not generic.

{
  "analyses": [
    {
      "video_id": "<id from above>",
      "score": <0-100>,
      "key_topics": ["<workflow-category>", "specific topic 2", "specific topic 3"],
      "estimated_learning_value": "<beginner|intermediate|advanced>",
      "watch_priority": <1-5>,
      "prerequisites": ["prereq1"],
      "key_takeaways": ["How to ...", "How to ...", "How to ...", "How to ...", "How to ..."],
      "reasoning": "<2-3 sentence explanation of score and why it does or does not improve their Claude Code / AI workflow>"
    }
  ]
}`
}

/**
 * Call `claude -p` with a prompt and return the raw output.
 */
function callClaudeCLI(prompt) {
  const env = { ...process.env }
  delete env.CLAUDECODE
  delete env.CLAUDE_CODE_ENTRYPOINT
  delete env.CLAUDE_CODE_SESSION_ID
  delete env.CLAUDE_CODE_CONVERSATION_ID
  if (!env.ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY.includes('your_') || env.ANTHROPIC_API_KEY === '') {
    delete env.ANTHROPIC_API_KEY
  }

  const result = spawnSync('claude', ['-p', prompt], {
    encoding: 'utf-8',
    timeout: 120000,
    maxBuffer: 10 * 1024 * 1024,
    env,
  })

  if (result.error) throw new Error(`Claude CLI error: ${result.error.message}`)
  if (result.status !== 0) {
    const detail = result.stderr?.trim() || result.stdout?.trim() || '(no output)'
    throw new Error(`Claude CLI exited ${result.status}: ${detail}`)
  }
  return result.stdout
}

/**
 * Extract and parse JSON from Claude's response.
 */
function parseClaudeResponse(output) {
  const stripped = output.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim()
  const jsonMatch = stripped.match(/\{[\s\S]*"analyses"[\s\S]*\}/)
  if (!jsonMatch) {
    throw new Error(`No valid JSON with "analyses" key found.\nRaw output (first 300 chars): ${output.substring(0, 300)}`)
  }
  return JSON.parse(jsonMatch[0])
}

/**
 * Fetch video data from Supabase for analysis
 */
async function fetchVideosForAnalysis(videoIds) {
  const videos = []

  for (const videoId of videoIds) {
    const video = await getVideoById(videoId)
    if (!video) continue

    const transcriptRow = await getTranscriptByVideoId(videoId)
    const transcript = transcriptRow ? transcriptRow.full_text : null

    const channelRaw = video.channels
    const channelName = Array.isArray(channelRaw) ? channelRaw[0]?.name : channelRaw?.name ?? 'Unknown'

    videos.push({
      id: videoId,
      title: video.title,
      description: video.description?.substring(0, 800) || 'No description',
      duration: formatDuration(video.duration),
      views: video.views,
      channel: channelName,
      transcript: transcript ? summarizeTranscript(transcript, 5000) : 'No transcript available',
    })
  }

  return videos
}

/**
 * Save analyses to Supabase (per user)
 */
async function saveAnalyses(analyses, userInterests, userId) {
  let saved = 0

  for (const analysis of analyses) {
    try {
      await upsertRelevanceScore({
        video_id: analysis.video_id,
        user_id: userId,
        score: analysis.score,
        user_interests: JSON.stringify(userInterests),
        key_topics: JSON.stringify(analysis.key_topics || []),
        reasoning: analysis.reasoning || '',
        watch_priority: analysis.watch_priority || 3,
        estimated_learning_value: analysis.estimated_learning_value || 'intermediate',
        prerequisites: JSON.stringify(analysis.prerequisites || []),
        key_takeaways: JSON.stringify(analysis.key_takeaways || []),
      })
      console.log(`   ✅ ${analysis.video_id} — score: ${analysis.score}/100 (${analysis.estimated_learning_value})`)
      saved++
    } catch (error) {
      console.error(`   ❌ Failed to save ${analysis.video_id}: ${error.message}`)
    }
  }

  return saved
}

/**
 * Analyse videos for a single user using Claude CLI in batches
 */
async function analyzeForUser(videoIds, userInterests, userId, options = {}) {
  const { batchSize = 10, workContext = '', refinement = null } = options

  const totalBatches = Math.ceil(videoIds.length / batchSize)
  let totalSaved = 0

  for (let i = 0; i < videoIds.length; i += batchSize) {
    const batch = videoIds.slice(i, i + batchSize)
    const batchNum = Math.floor(i / batchSize) + 1

    console.log(`\n${'─'.repeat(60)}`)
    console.log(`Batch ${batchNum}/${totalBatches} — videos ${i + 1}–${Math.min(i + batchSize, videoIds.length)}`)
    console.log('─'.repeat(60))

    const videos = await fetchVideosForAnalysis(batch)

    if (videos.length === 0) {
      console.log('   ⚠️  No videos found in this batch, skipping')
      continue
    }

    console.log(`   📝 Building prompt for ${videos.length} videos...`)
    const prompt = buildBatchPrompt(videos, userInterests, workContext, refinement)

    console.log(`   🚀 Calling claude -p...`)
    let output
    try {
      output = callClaudeCLI(prompt)
    } catch (error) {
      console.error(`   ❌ ${error.message}`)
      console.log(`   ⏭️  Skipping batch ${batchNum}`)
      continue
    }

    let parsed
    try {
      parsed = parseClaudeResponse(output)
    } catch (error) {
      console.error(`   ❌ Failed to parse response: ${error.message}`)
      console.log(`   Raw output:\n${output.substring(0, 500)}`)
      continue
    }

    const saved = await saveAnalyses(parsed.analyses || [], userInterests, userId)
    totalSaved += saved

    console.log(`\n   ✅ Batch ${batchNum} complete — saved ${saved}/${videos.length}`)
  }

  return totalSaved
}

/**
 * Analyse all unscored videos for every registered user using Claude CLI
 */
export async function analyzeWithTerminalClaude(videoIds, userInterests, options = {}) {
  // Legacy single-user call — used by the CLI when passing explicit interests
  const { batchSize = 10, workContext = '', userId, limit } = options

  if (!userId) {
    // Multi-user mode: score for all registered users
    const users = await getAllUsers()
    if (!users.length) {
      console.log('   ⚠️  No users found in database')
      return
    }

    console.log(`\n🤖 Terminal Claude Analysis — ${users.length} user(s)`)

    for (const user of users) {
      console.log(`\n👤 User: ${user.email}`)

      const userVideoIds = await getUnanalysedVideoIds(user.id)
      if (!userVideoIds.length) {
        console.log('   ✅ All videos already scored for this user')
        continue
      }

      // Get this user's interests from user_settings
      let interests = userInterests
      try {
        const stored = await getUserSettingValue(user.id, 'interests')
        if (stored) interests = JSON.parse(stored)
      } catch {}

      let wContext = workContext
      if (!wContext) {
        try { wContext = (await getUserSettingValue(user.id, 'work_context')) || '' } catch {}
      }

      // Read refinement settings (goals, roadblocks, prior knowledge)
      let userRefinement = null
      try {
        const refinementStr = await getUserSettingValue(user.id, 'refinement')
        if (refinementStr) userRefinement = JSON.parse(refinementStr)
      } catch {}

      console.log(`   Videos to score: ${userVideoIds.length}`)
      console.log(`   Interests: ${interests.slice(0, 3).join(', ')}...`)
      if (userRefinement?.goals?.length) {
        console.log(`   Goals: ${userRefinement.goals.slice(0, 3).join(', ')}`)
      }

      const saved = await analyzeForUser(userVideoIds, interests, user.id, { batchSize, workContext: wContext, refinement: userRefinement })

      console.log(`\n${'═'.repeat(60)}`)
      console.log(`✅ User ${user.email} — ${saved}/${userVideoIds.length} videos scored`)
    }
    return
  }

  // Single-user mode (explicit userId passed)
  console.log(`\n🤖 Terminal Claude Analysis (claude -p)`)
  console.log(`   Videos: ${videoIds.length}`)
  console.log(`   Batch size: ${batchSize}`)
  console.log(`   Interests: ${userInterests.join(', ')}\n`)

  const saved = await analyzeForUser(videoIds, userInterests, userId, { batchSize, workContext })
  console.log(`\n${'═'.repeat(60)}`)
  console.log(`🎉 Analysis complete — ${saved}/${videoIds.length} videos scored`)
}
