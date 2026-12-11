# AI Pulse — Plan v1

## What It Does

Monitors official sources for AI tool updates (Claude Code, Gemini, Codex, Grok, Cursor, etc.), then finds which YouTube creators covered each update first. Surfaces as a live feed on the platform.

---

## Data Sources (All Free, No New Platforms)

| Source | Covers | How |
|--------|--------|-----|
| GitHub Releases API | Claude Code, OpenAI SDK, Gemini SDK, LangChain, Continue | api.github.com/repos/{owner}/{repo}/releases — no auth |
| RSS feeds | Anthropic blog, OpenAI blog, Google DeepMind blog, Cursor changelog | Standard XML RSS |
| Reddit JSON API | r/ClaudeAI, r/ChatGPT, r/LocalLLaMA, r/artificial, r/cursor, r/Gemini | reddit.com/r/{sub}/new.json — no auth |
| YouTube Data API | Video matching | Already integrated |

X/Twitter excluded (paid API). Reddit + GitHub + RSS covers 95% of real announcements.

---

## Repos & Feeds to Track

GitHub: anthropics/claude-code, anthropics/anthropic-sdk-python, openai/openai-python, google-gemini/generative-ai-js, langchain-ai/langchain, continuedev/continue

RSS: anthropic.com/rss.xml, openai.com/blog/rss.xml, blog.google/technology/ai/rss/, cursor.com/changelog

Reddit (score > 50): r/ClaudeAI, r/ChatGPT, r/LocalLLaMA, r/artificial, r/cursor, r/Gemini

---

## Database Schema — 3 New Tables

ai_pulse_sources (id, tool_name, source_type, source_url, enabled, last_fetched_at)
ai_pulse_updates (id, source_id, tool_name, title, summary, url UNIQUE, published_at, source_type, raw_content)
ai_pulse_video_matches (id, update_id, video_id, hours_after_update, match_score, UNIQUE update_id+video_id)

---

## Architecture

Every 4 hours cron:
  pulse-fetcher.js runs github-releases.js + rss-fetcher.js + reddit-fetcher.js
  -> writes to ai_pulse_updates (deduped by URL)

Once daily:
  pulse-matcher.js searches YouTube for last-48h updates only
  -> max 10 searches per run (quota guard)
  -> stores matches in ai_pulse_video_matches

---

## Challenge Responses (Pre-mortem answers)

- YouTube quota risk: matcher runs once daily, capped at 10 searches/run, last-48h updates only
- Reddit flakiness: 2s delay, User-Agent header, isolated try/catch per source
- N+1 loop: hard cap of 10 YouTube searches per execution
- Pipeline lock: reuse existing pipeline_running pattern from settings table
- Monitoring: write pulse_last_run, pulse_updates_fetched, pulse_last_error to settings table
- API downtime: per-source try/catch — one failure does not break the run

---

## Build Phases (12 commits, each pushed immediately)

Phase 1: DB migration — 3 new tables
Phase 2: Seed default sources
Phase 3: src/scraper/github-releases.js
Phase 4: src/scraper/rss-fetcher.js
Phase 5: src/scraper/reddit-fetcher.js
Phase 6: src/scraper/pulse-fetcher.js (orchestrator + lock + logging)
Phase 7: src/scraper/pulse-matcher.js (YouTube matching, quota-safe)
Phase 8: src/cli/pulse.js
Phase 9: GET /api/pulse route
Phase 10: Cron integration in Netlify background function
Phase 11: /ai-pulse page + AIPulseClient.tsx
Phase 12: Nav sidebar link

---

## Open Questions

1. Reddit in v1 or v2?
2. /ai-pulse in main sidebar nav?
3. Auto-add matched YouTube channels or display as external links only?

---

## Tech Stack

Next.js 14, Supabase (YOUR_SUPABASE_PROJECT_ID), Node.js, YouTube Data API v3, existing auth (getSessionUser)
