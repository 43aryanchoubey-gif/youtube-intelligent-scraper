# AI Pulse — Plan v2

## Changes from v1

- **Reddit removed** (Jordan + Priya + Tom: unreliable, adds complexity before core loop is proven — v2 feature)
- **Leaderboard removed from v1** (Tom: unclear user value; Priya: not a v1 priority)
- **Phase order flipped** (Jordan: build cron before API route; Priya: ship visible UI sooner)
- **YouTube search query defined** (Jordan: query construction was completely missing from v1)
- **Quota budget split documented** (Jordan: videos.list calls unaccounted for)
- **User definition added** (Priya: no user sentence existed anywhere in v1)
- **Success metric defined** (Priya: no way to know if v1 worked)
- **Auto-add channels decision made** (Tom: external links only, no silent library pollution)
- **Lag time documented honestly** (Tom: ~4h to update visible, ~28h max for video coverage)

---

## What It Does

A senior developer building with AI tools needs to know what dropped today and find the best YouTube coverage of it — without manually checking 6 different blogs, 3 GitHub repos, and 2 subreddits.

AI Pulse monitors official sources every 4 hours and surfaces a clean timeline of real announcements. Once daily it finds YouTube videos that covered each update, showing which creators published first.

---

## Data Sources (v1 — GitHub + RSS Only)

| Source | Covers | Endpoint |
|--------|--------|----------|
| GitHub Releases API | Claude Code, OpenAI SDK, Gemini SDK, LangChain, Continue | api.github.com/repos/{owner}/{repo}/releases — no auth |
| RSS feeds | Anthropic blog, OpenAI blog, Google DeepMind blog, Cursor changelog | Standard XML — free |
| YouTube Data API | Video matching | Already integrated, quota-budgeted |

Reddit → v2 (after core loop proven)

---

## Repos & Feeds to Track

GitHub: anthropics/claude-code, anthropics/anthropic-sdk-python, openai/openai-python, google-gemini/generative-ai-js, langchain-ai/langchain, continuedev/continue

RSS: anthropic.com/rss.xml, openai.com/blog/rss.xml, blog.google/technology/ai/rss/, cursor.com/changelog

---

## YouTube Quota Budget

Total daily quota: 10,000 units
Existing scraper usage: ~4,000 units/day
Pulse allocation: 3,000 units/day
Per run: 10 × search (100u) + 10 × videos.list (1u each) = ~1,010 units
Buffer: ~1,990 units remaining

Search query construction:
  "{tool_name} {first 5 words of update title}"
  Example: "claude code hooks agents subagents"
  publishedAfter: update.published_at
  publishedBefore: update.published_at + 7 days

Prioritisation when budget runs out: GitHub releases > RSS blog posts. Highest-signal sources first.

---

## Database Schema — 3 New Tables

```sql
CREATE TABLE ai_pulse_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_name TEXT NOT NULL,
  source_type TEXT NOT NULL,       -- 'github', 'rss'
  source_url TEXT NOT NULL,
  enabled BOOLEAN DEFAULT TRUE,
  last_fetched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ai_pulse_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID REFERENCES ai_pulse_sources(id),
  tool_name TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  url TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL,
  source_type TEXT NOT NULL,
  raw_content TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (url)
);

CREATE TABLE ai_pulse_video_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  update_id UUID REFERENCES ai_pulse_updates(id) ON DELETE CASCADE,
  video_id TEXT,                    -- NULL if channel not in platform DB
  external_video_url TEXT,          -- set when video_id is NULL
  external_channel_name TEXT,       -- set when video_id is NULL
  hours_after_update REAL,          -- from video publishedAt vs update published_at
  match_score INTEGER,              -- 0-100 title similarity
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (update_id, COALESCE(video_id, external_video_url))
);
```

---

## Architecture

```
Every 4 hours (cron):
  pulse-fetcher.js
    ├── github-releases.js  → GitHub Releases API → ai_pulse_updates
    └── rss-fetcher.js      → Blog RSS feeds      → ai_pulse_updates
  Writes: pulse_last_run, pulse_updates_fetched, pulse_last_error to settings

Once daily (midnight cron):
  pulse-matcher.js
    → For each update in last 48h with no matches yet
    → YouTube search: "{tool_name} {title keywords}" + date filter
    → videos.list to get publishedAt for each result
    → Calculate hours_after_update
    → If video_id exists in platform DB → store with foreign key
    → If not in DB → store as external link (video_id NULL, external fields set)
    → Hard cap: 10 updates processed per run, prioritised by source_type
```

Expected lag:
- Update appears on /ai-pulse: within 4 hours of official announcement
- YouTube coverage appears: within 28 hours (next daily matcher run)

---

## Build Phases (Reordered — visible output earlier)

| Phase | Scope | First visible output? |
|-------|-------|----------------------|
| 1 | DB migration — 3 new tables | — |
| 2 | Seed default sources (GitHub + RSS) | — |
| 3 | src/scraper/github-releases.js | — |
| 4 | src/scraper/rss-fetcher.js | — |
| 5 | src/scraper/pulse-fetcher.js (orchestrator + lock + logging) | — |
| 6 | Cron integration in Netlify background function | ✅ Data flowing into DB |
| 7 | GET /api/pulse route (built against real data) | ✅ API testable |
| 8 | /ai-pulse page + AIPulseClient.tsx (feed only, no matches yet) | ✅ **User sees working page** |
| 9 | src/scraper/pulse-matcher.js (YouTube matching, quota-safe) | ✅ Videos appear under updates |
| 10 | src/cli/pulse.js CLI (manual trigger) | — |
| 11 | Nav sidebar link | ✅ Feature is live |

**User sees something real at Phase 8, not Phase 11.**

---

## /ai-pulse UI (v1 — No Leaderboard)

```
┌──────────────────────────────────────────────────────┐
│  AI Pulse                                            │
│  What dropped today in AI                           │
│  [Filter: All Tools ▾]  [Last 7 days ▾]            │
├──────────────────────────────────────────────────────┤
│                                                      │
│ 🔵 GITHUB  Claude Code  •  2 hours ago              │
│ v2.1.81 — StopFailure hook, faster startup, ...     │
│ github.com/anthropics/claude-code/releases/tag/...  │
│                                                      │
│   📺 YouTube coverage (3 videos)                    │
│   ├ 4h after  "Claude Code 2.1.81 Breakdown"        │
│   │            Fireship • 234K views  [Watch]       │
│   ├ 7h after  "New Claude Code Hooks Explained"     │
│   │            Matt Williams • 89K views  [Watch]   │
│   └ 12h after "Claude Code Update — What's New"    │
│               Web Dev Simplified • 1.2M views [Watch]│
│                                                      │
│ 🟠 RSS  Anthropic  •  6 hours ago                   │
│ Claude's new context window improvements...         │
│   📺 No coverage found yet                         │
│                                                      │
└──────────────────────────────────────────────────────┘
```

Empty state: "No coverage found yet — check back after the daily scan runs."

---

## What's in v2

- Reddit fetcher (r/ClaudeAI, r/ChatGPT, r/LocalLLaMA)
- "Who covered it first" leaderboard (channels ranked by avg hours_after_update)
- Auto-add matched channels to platform library (with user confirmation)
- User notification: "New update in your tracked tools"
- Match quality improvements (semantic search instead of keyword)

---

## Success Metric (v1)

≥5 YouTube videos matched to updates within 2 weeks of launch.
If this number is 0, the YouTube search query logic needs fixing before v2.

---

## Open Questions — Answered

1. **Reddit in v1 or v2?** → v2
2. **/ai-pulse in main sidebar nav?** → Yes, between Recommendations and Collections
3. **Auto-add matched channels?** → External links only in v1. User manually adds channels they want in their library.
