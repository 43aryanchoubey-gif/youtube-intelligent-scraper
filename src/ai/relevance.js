/**
 * AI Relevance Analyzer
 * Uses Claude API to score YouTube videos for a senior developer's workflow.
 * Developer context (active projects, focus areas) is auto-derived — no human input required.
 */

import Anthropic from '@anthropic-ai/sdk';
import dotenv from 'dotenv';
import { getVideoById, getTranscriptByVideoId, upsertRelevanceScore } from '../database/queries.js';
import { formatDuration } from '../scraper/youtube-api.js';
import { summarizeTranscript } from '../scraper/transcript.js';
import {
  buildDeveloperContext,
  formatActiveProjects,
  DEVELOPER_FOCUS_AREAS,
} from './developer-context.js';

dotenv.config();

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Build context once per process — avoids re-scanning on every video
let _cachedContext = null;
function getDeveloperContext() {
  if (!_cachedContext) {
    const projects = buildDeveloperContext();
    _cachedContext = {
      activeProjects: formatActiveProjects(projects),
      focusAreas: DEVELOPER_FOCUS_AREAS.join('\n- '),
    };
  }
  return _cachedContext;
}

/**
 * Build the domain-specific scoring prompt.
 * Strict rubric, workflow-category key_topics, actionable key_takeaways.
 */
function buildAnalysisPrompt(video, transcriptSummary) {
  const { activeProjects, focusAreas } = getDeveloperContext();

  return `You are scoring YouTube videos for a senior developer who builds production SaaS apps using Claude Code autonomously. Your job is to score each video on how much it will DIRECTLY IMPROVE their Claude Code workflow, AI agent design, MCP server usage, and AI-assisted development patterns. Apply strict scoring — most videos should score below 60.

## Developer focus areas (what will genuinely improve their workflow):
- ${focusAreas}

## What this developer is currently building:
Active projects being built:

${activeProjects}

## Scoring rubric — apply this precisely:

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

---

## Video to analyse:

**Title:** ${video.title}
**Channel:** ${video.channel_name || 'Unknown'}
**Duration:** ${formatDuration(video.duration)}
**Views:** ${video.views.toLocaleString()}
**Upload Date:** ${new Date(video.upload_date).toLocaleDateString('en-GB')}
**Description:** ${video.description || 'No description'}

**Transcript:**
${transcriptSummary}

---

## Response format (JSON only — no markdown, no extra text):

IMPORTANT for key_topics: The FIRST element MUST be one workflow category from this exact list: "claude-code", "agents", "mcp", "automation", "prompting", "ai-dev", "testing", "general". Then add 2–3 specific topic strings.

IMPORTANT for key_takeaways: These must be "How to..." statements that describe what the user will learn from this video. Start each with "How to" — e.g. "How to build a plan-create-test-deploy workflow with Claude Code", "How to break down GitHub issues into atomic tasks for Claude". Generate 3-5 per video. Be SPECIFIC to what this video teaches, not generic.

{
  "score": <0-100>,
  "key_topics": ["<workflow-category>", "specific topic 2", "specific topic 3"],
  "estimated_learning_value": "<beginner|intermediate|advanced>",
  "watch_priority": <1-5>,
  "prerequisites": ["prereq1"],
  "key_takeaways": ["How to ...", "How to ...", "How to ...", "How to ...", "How to ..."],
  "reasoning": "<2-3 sentence explanation of score and why it does or does not improve their Claude Code / AI workflow>"
}`;
}

/**
 * Parse Claude's JSON response with validation.
 */
function parseAnalysisResponse(responseText) {
  const VALID_CATEGORIES = ['claude-code', 'agents', 'mcp', 'automation', 'prompting', 'ai-dev', 'testing', 'general'];

  try {
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found in response');

    const analysis = JSON.parse(jsonMatch[0]);

    // Ensure key_topics[0] is a valid workflow category
    const topics = Array.isArray(analysis.key_topics) ? analysis.key_topics : [];
    if (topics.length === 0 || !VALID_CATEGORIES.includes(topics[0])) {
      topics.unshift('general');
    }

    return {
      score: Math.min(100, Math.max(0, analysis.score || 0)),
      key_topics: topics,
      estimated_learning_value: analysis.estimated_learning_value || 'intermediate',
      watch_priority: Math.min(5, Math.max(1, analysis.watch_priority || 3)),
      prerequisites: Array.isArray(analysis.prerequisites) ? analysis.prerequisites : [],
      key_takeaways: Array.isArray(analysis.key_takeaways) ? analysis.key_takeaways : [],
      reasoning: analysis.reasoning || 'No reasoning provided',
    };
  } catch (error) {
    console.error('Error parsing analysis response:', error.message);
    return {
      score: 0,
      key_topics: ['general'],
      estimated_learning_value: 'unknown',
      watch_priority: 5,
      prerequisites: [],
      key_takeaways: [],
      reasoning: 'Failed to parse AI analysis',
    };
  }
}

/**
 * Analyze a single video for relevance.
 * Developer context is derived automatically — no userInterests parameter needed.
 */
export async function analyzeVideoRelevance(videoId, _userInterests) {
  try {
    const video = await getVideoById(videoId);
    if (!video) throw new Error(`Video not found: ${videoId}`);
    video.channel_name = video.channels?.name || 'Unknown';

    const transcriptRow = await getTranscriptByVideoId(videoId);
    const transcript = transcriptRow ? transcriptRow.full_text : null;
    const transcriptSummary = transcript
      ? summarizeTranscript(transcript, 800)
      : 'No transcript available';

    const prompt = buildAnalysisPrompt(video, transcriptSummary);

    console.log(`   Analysing: ${video.title.substring(0, 60)}...`);
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const analysis = parseAnalysisResponse(message.content[0].text);

    await upsertRelevanceScore({
      video_id: videoId,
      user_id: null,
      score: analysis.score,
      user_interests: JSON.stringify(DEVELOPER_FOCUS_AREAS),
      key_topics: JSON.stringify(analysis.key_topics),
      reasoning: analysis.reasoning,
      watch_priority: analysis.watch_priority,
      estimated_learning_value: analysis.estimated_learning_value,
      prerequisites: JSON.stringify(analysis.prerequisites),
      key_takeaways: JSON.stringify(analysis.key_takeaways),
    });

    console.log(`   Score: ${analysis.score}/100 | Level: ${analysis.estimated_learning_value} | Category: ${analysis.key_topics[0]}`);

    return analysis;
  } catch (error) {
    console.error(`   Error analysing video ${videoId}:`, error.message);
    throw error;
  }
}

/**
 * Analyse multiple videos in batch with concurrency control.
 * Fully automated — reads developer context automatically.
 */
export async function analyzeMultipleVideos(videoIds, _userInterests, options = {}) {
  const {
    concurrency = 5,
  } = options;

  // Log the auto-derived context so the developer can verify it
  const { activeProjects } = getDeveloperContext();
  console.log('\n Auto-derived developer context:');
  console.log(activeProjects);
  console.log(`\n Analysing ${videoIds.length} videos (concurrency: ${concurrency})\n`);

  const results = [];

  for (let i = 0; i < videoIds.length; i += concurrency) {
    const batch = videoIds.slice(i, i + concurrency);
    const batchNum = Math.floor(i / concurrency) + 1;
    const totalBatches = Math.ceil(videoIds.length / concurrency);

    console.log(`\n Batch ${batchNum}/${totalBatches} (videos ${i + 1}–${Math.min(i + concurrency, videoIds.length)})`);

    const batchResults = await Promise.all(
      batch.map(videoId =>
        analyzeVideoRelevance(videoId, null).catch(error => ({
          videoId,
          error: error.message,
          score: 0,
        }))
      )
    );
    results.push(...batchResults);

    if (i + concurrency < videoIds.length) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  const scores = results.filter(r => !r.error).map(r => r.score);
  if (scores.length > 0) {
    const avg = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1);
    console.log(`\n Analysis complete — ${results.length} videos`);
    console.log(`   Average score: ${avg}/100`);
    console.log(`   Must watch (≥85): ${scores.filter(s => s >= 85).length}`);
    console.log(`   Worth watching (60–84): ${scores.filter(s => s >= 60 && s < 85).length}`);
    console.log(`   Low priority (30–59): ${scores.filter(s => s >= 30 && s < 60).length}`);
    console.log(`   Filtered out (<30): ${scores.filter(s => s < 30).length}`);
    console.log(`   Failed: ${results.filter(r => r.error).length}`);
  }

  return results;
}

/**
 * Kept for backwards compatibility — returns the fixed developer focus areas.
 * No longer reads from env or requires human input.
 */
export function getUserInterests() {
  return DEVELOPER_FOCUS_AREAS;
}
