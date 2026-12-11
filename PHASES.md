# YouTube Intelligent Scraper — Web Dashboard UltraPlan

## Overview

Build a production-quality Next.js 14 web dashboard in `/web` that wraps the existing Node.js CLI tooling, reads directly from the SQLite database, and exposes a beautiful dark-themed UI for managing channels, browsing videos, triggering AI analysis, viewing transcripts, and exporting data.

The backend already exists. This is a **UI + REST API wrapper** build — we are not touching the existing CLI code, only wrapping it.

## Architecture Decisions

- **Framework**: Next.js 14 App Router (no Pages Router — no legacy)
- **Styling**: Tailwind CSS v3 + custom design tokens (dark theme, slate palette)
- **Components**: shadcn/ui as base, extended with custom styling — no generic defaults
- **Data**: Direct SQLite reads via `better-sqlite3` in Next.js API routes (not spawning CLI for reads)
- **Process spawning**: Node.js `child_process.spawn` with streaming stdout → SSE for live progress
- **Real-time progress**: Server-Sent Events (SSE) — no polling, no WebSockets complexity
- **State management**: React Query (TanStack Query v5) for server state, no Zustand/Redux needed
- **Database path**: `../data/youtube.db` relative to `/web` (one directory up from web subfolder)
- **No separate API server**: Everything runs as Next.js API routes — one process, one port
- **Export format**: API routes generate CSV/JSON/Markdown server-side, returned as file downloads

## Critical Technical Constraints

1. The root `package.json` uses `"type": "module"` (ESM). The `/web` folder is a **separate Next.js project** with its own `package.json` — this avoids ESM/CJS conflicts with better-sqlite3 and Next.js.
2. `better-sqlite3` is a native Node.js module — it works in Next.js API routes (server-side only), never in client components.
3. The database path must be resolved from the `web` folder: `path.join(process.cwd(), '..', 'data', 'youtube.db')`.
4. Child process spawning for scrape/analyze must use absolute paths and pass the correct `cwd` (project root, not `/web`).
5. SSE endpoints must set `Content-Type: text/event-stream` and disable caching.
6. shadcn/ui requires `components.json` config — initialise properly with `npx shadcn@latest init`.

## Phase Breakdown

---

### Phase 1: Foundation — Next.js Setup + Database Layer
**Goal**: Working Next.js app in `/web` that can read from SQLite and display real data

**Delivers**:
- `/web` directory with complete Next.js 14 App Router setup
- Tailwind CSS configured with dark theme design system
- shadcn/ui initialised and configured
- Database utility module (`/web/lib/db.ts`) with all query functions
- Stats API route returning live database counts
- Basic layout shell: sidebar nav + header + content area
- Dashboard home page showing live stats (channels, videos, transcripts, analysed, watched)

**Tasks**:
- [ ] Create `/web/package.json` with all dependencies (Next.js 14, Tailwind, shadcn, better-sqlite3, @tanstack/react-query)
- [ ] Create `next.config.js` (transpile better-sqlite3 correctly, add path alias `@/`)
- [ ] Create `tailwind.config.ts` with dark theme colour palette (slate/zinc base, accent colours)
- [ ] Create `globals.css` with CSS variables for the design system
- [ ] Run `npx shadcn@latest init` config and add core components (button, card, badge, dialog, table, input, select, tabs, progress, separator, tooltip, scroll-area)
- [ ] Create `/web/lib/db.ts` — database connection + all query functions (channels, videos, transcripts, relevance, watch_history, stats)
- [ ] Create `/web/app/layout.tsx` — root layout with sidebar navigation
- [ ] Create `/web/components/layout/Sidebar.tsx` — nav links to all 6 sections
- [ ] Create `/web/components/layout/Header.tsx` — page title + global actions
- [ ] Create `/web/app/api/stats/route.ts` — GET stats from SQLite
- [ ] Create `/web/app/page.tsx` — dashboard with stat cards + recent activity

**Verification**: `npm run dev` in `/web` starts, `/` shows real stats from database

---

### Phase 2: Channel Management
**Goal**: Full channel CRUD + scrape trigger with live progress streaming

**Delivers**:
- Channels list page with channel cards (thumbnail, name, video count, last scraped, avg score)
- Add channel modal (input URL/handle/ID, set max videos, toggle transcripts)
- Per-channel scrape trigger with live SSE progress stream
- Channel detail page with video list scoped to that channel
- Delete channel functionality (with cascade confirmation)

**Tasks**:
- [ ] Create `/web/app/api/channels/route.ts` — GET all channels
- [ ] Create `/web/app/api/channels/[id]/route.ts` — GET single channel + DELETE
- [ ] Create `/web/app/api/scrape/route.ts` — POST to trigger scrape (returns job ID)
- [ ] Create `/web/app/api/scrape/stream/route.ts` — SSE endpoint streaming child process stdout
- [ ] Create `/web/app/channels/page.tsx` — channel grid with add button
- [ ] Create `/web/components/channels/ChannelCard.tsx` — channel display card
- [ ] Create `/web/components/channels/AddChannelModal.tsx` — form with URL input + options
- [ ] Create `/web/components/channels/ScrapeProgress.tsx` — SSE-connected progress display
- [ ] Create `/web/app/channels/[id]/page.tsx` — channel detail with video list
- [ ] Wire up job management: spawn `node src/cli/scrape.js channel <url>` from project root cwd

**Verification**: Can add a channel, trigger scrape, watch live progress, see videos appear

---

### Phase 3: Video Library
**Goal**: Full video browser with filtering, sorting, pagination, and score badges

**Delivers**:
- Videos grid/list view (toggle) with thumbnails
- Filters: channel, score range, duration range, learning level, has transcript
- Sort: by relevance score, upload date, views, duration
- Pagination (50 per page)
- Video card: thumbnail, title, channel name, duration, views, score badge, level badge
- Quick-action: mark watched / open on YouTube
- Empty states for unanalysed videos

**Tasks**:
- [ ] Create `/web/app/api/videos/route.ts` — GET with query params: channel_id, min_score, max_score, min_duration, max_duration, level, has_transcript, sort, page, limit
- [ ] Create `/web/app/api/videos/[id]/route.ts` — GET single video with full details
- [ ] Create `/web/app/videos/page.tsx` — video library with filter bar + grid
- [ ] Create `/web/components/videos/VideoCard.tsx` — card with thumbnail, metadata, score badge
- [ ] Create `/web/components/videos/VideoGrid.tsx` — responsive grid with list toggle
- [ ] Create `/web/components/videos/VideoFilters.tsx` — filter sidebar/bar component
- [ ] Create `/web/components/videos/ScoreBadge.tsx` — colour-coded score (red/amber/green)
- [ ] Create `/web/components/videos/LevelBadge.tsx` — beginner/intermediate/advanced
- [ ] Add pagination component

**Verification**: Videos library shows all videos, filters work, score badges display correctly

---

### Phase 4: AI Analysis Dashboard
**Goal**: Trigger terminal-analyze from UI with real-time per-batch progress

**Delivers**:
- Analysis overview: X videos unanalysed, X analysed, avg score
- Start analysis button with interests configuration
- Per-batch live progress stream (SSE): batch N/M, each video scored in real-time
- Analysis history: when last run, how many scored
- Interest management: edit the topics list used for scoring
- Re-analyse button for specific videos

**Tasks**:
- [ ] Create `/web/app/api/analyze/status/route.ts` — GET counts of analysed vs unanalysed
- [ ] Create `/web/app/api/analyze/run/route.ts` — POST to spawn terminal-analyze process
- [ ] Create `/web/app/api/analyze/stream/route.ts` — SSE streaming child process stdout
- [ ] Create `/web/app/api/analyze/interests/route.ts` — GET/PUT user interests (stored in JSON file)
- [ ] Create `/web/lib/interests.ts` — read/write interests to `../data/interests.json`
- [ ] Create `/web/app/analysis/page.tsx` — analysis dashboard
- [ ] Create `/web/components/analysis/AnalysisStatus.tsx` — analysed/unanalysed counts ring chart
- [ ] Create `/web/components/analysis/RunAnalysisPanel.tsx` — start button + interests editor
- [ ] Create `/web/components/analysis/ProgressStream.tsx` — live batch progress with per-video results
- [ ] Create `/web/components/analysis/InterestTags.tsx` — tag input for editing interests

**Verification**: Can trigger analysis from UI, see per-batch progress live, results appear in videos

---

### Phase 5: Transcript Viewer + Recommendations
**Goal**: Full transcript viewer with search, plus top recommendations with smart filtering

**Delivers**:
- Transcript viewer: click any video to open full transcript in a panel/modal
- Transcript search: highlight matching text, jump to matches
- Transcript metadata: word count, language, auto-generated flag
- Recommendations page: top videos by score with full filter suite
- Learning path view: group by level (beginner → intermediate → advanced)
- Topics breakdown: most common topics across analysed videos

**Tasks**:
- [ ] Create `/web/app/api/transcripts/[videoId]/route.ts` — GET transcript for video
- [ ] Create `/web/app/api/recommendations/route.ts` — GET top videos with full joins
- [ ] Create `/web/app/api/topics/route.ts` — GET aggregated topic counts
- [ ] Create `/web/components/transcripts/TranscriptViewer.tsx` — full text display with search/highlight
- [ ] Create `/web/components/transcripts/TranscriptSearch.tsx` — search input with match navigation
- [ ] Create `/web/app/recommendations/page.tsx` — ranked video list
- [ ] Create `/web/components/recommendations/VideoRecommendation.tsx` — rich card with score, topics, reasoning
- [ ] Create `/web/components/recommendations/LearningPath.tsx` — grouped by level view
- [ ] Create `/web/components/recommendations/TopicsCloud.tsx` — topic frequency display
- [ ] Wire VideoCard to open TranscriptViewer on click

**Verification**: Click a video → transcript appears with search. Recommendations page shows top videos with filters.

---

### Phase 6: Watch History + Export
**Goal**: Watch tracking + data export in multiple formats

**Delivers**:
- Mark video as watched (with completion status)
- Watch history page: list of watched videos, rating, notes
- Add/edit rating (1-5 stars) and notes per video
- Watched badge on video cards
- Export page: export all videos / watched / top-scored to CSV, JSON, or Markdown
- Export preview before download

**Tasks**:
- [ ] Create `/web/app/api/watch-history/route.ts` — GET all watch history
- [ ] Create `/web/app/api/watch-history/[videoId]/route.ts` — POST mark watched, PATCH update rating/notes, DELETE unwatch
- [ ] Create `/web/app/api/export/route.ts` — GET with format param (csv/json/markdown), returns file download
- [ ] Create `/web/app/watch-history/page.tsx` — watched videos list
- [ ] Create `/web/components/watch/WatchedBadge.tsx` — overlay on video cards
- [ ] Create `/web/components/watch/RatingStars.tsx` — interactive star rating
- [ ] Create `/web/components/watch/WatchNotes.tsx` — notes editor
- [ ] Create `/web/app/export/page.tsx` — export configuration UI
- [ ] Create `/web/components/export/ExportPanel.tsx` — format selection + filter options
- [ ] Implement server-side CSV/JSON/Markdown generation in export route

**Verification**: Can mark videos watched, rate them, add notes, export to all three formats

---

## Process Spawning Architecture

All CLI operations are spawned from within Next.js API routes:

```typescript
// cwd must be the project ROOT (one level up from /web)
const projectRoot = path.join(process.cwd(), '..')  // from /web
const child = spawn('node', ['src/cli/scrape.js', 'channel', channelUrl, '--max-videos', '50'], {
  cwd: projectRoot,
  env: { ...process.env }
})
```

SSE streaming pattern:
```typescript
// route.ts
const encoder = new TextEncoder()
const stream = new ReadableStream({
  start(controller) {
    child.stdout.on('data', (data) => {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ line: data.toString() })}\n\n`))
    })
    child.on('close', (code) => {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, code })}\n\n`))
      controller.close()
    })
  }
})
return new Response(stream, {
  headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' }
})
```

## Dependencies Map

```json
{
  "dependencies": {
    "next": "14.2.0",
    "react": "^18",
    "react-dom": "^18",
    "@tanstack/react-query": "^5.0.0",
    "better-sqlite3": "^9.4.3",
    "tailwindcss": "^3.4.0",
    "class-variance-authority": "^0.7.0",
    "clsx": "^2.0.0",
    "tailwind-merge": "^2.0.0",
    "lucide-react": "^0.400.0",
    "date-fns": "^3.0.0"
  },
  "devDependencies": {
    "@types/node": "^20",
    "@types/react": "^18",
    "@types/better-sqlite3": "^7.6.9",
    "typescript": "^5"
  }
}
```

## Risks & Mitigations

- **better-sqlite3 in Next.js**: Must be server-only, never imported in client components. Use `import 'server-only'` guard in `lib/db.ts`.
- **ESM conflict**: `/web` has its own `package.json` without `"type": "module"` — Next.js uses CJS by default, better-sqlite3 is CJS-compatible.
- **Process cwd**: When Next.js runs from `/web`, all relative paths must account for this. Use `path.join(process.cwd(), '..')` for project root.
- **SSE connection limits**: Each browser tab uses one SSE connection per operation. Operations are short-lived, so this is not an issue.
- **Child process env**: Must pass `.env` variables to spawned processes via `{ env: { ...process.env } }`.
- **Database WAL mode**: Already set in migrations.js. Multiple concurrent readers (web + CLI) are safe with WAL.

## Success Criteria

- [ ] Dashboard launches with `cd web && npm run dev`
- [ ] All 6 sections work with real data from existing database
- [ ] Scrape and analyse operations can be triggered and show live progress
- [ ] UI is dark, professional, not default shadcn grey
- [ ] No TypeScript errors
- [ ] No ESM/CJS conflicts

## File Count Estimate

~65 files across 6 phases:
- 20 API routes
- 25 React components
- 10 page files
- 5 utility/lib files
- 5 config files
