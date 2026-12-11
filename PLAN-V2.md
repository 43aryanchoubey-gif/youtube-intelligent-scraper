# YouTube Intelligent Scraper — v2.0 Feature Plan

**Date:** 19 March 2026
**Status:** Planning

---

## Full System Architecture — One Page

```mermaid
mindmap
  root((YT Intelligent<br/>Scraper v2.0))
    SEARCH TAB
      Live YouTube Search
        Real-time every 3-5h
        New AI and agent content
        Trending in focus areas
      Search Interface
        Replaces Dashboard tab
        Remove basic box layout
        Live results as you type
        Filter by recency and score

    VECTORISATION + KNOWLEDGE GRAPH
      Embeddings Engine
        Video and transcript vectors
        pgvector or SQLite-vec store
        Semantic similarity search
      Knowledge Graph
        Topic clusters
        Related video mapping
        Interest network graph
        Cross-channel connections

    USER SYSTEM + TEAMS
      Auth and Profiles
        Multi-user accounts
        User preferences and interests
        Project file loader
      Teams and Members
        Team creation and invites
        Shared team workspace
        Group favourites
        Team admin roles
      Sharing
        Share videos with members
        Share collections and folders
        Team email notifications
        New content mail digest

    VIDEO ORGANISATION
      Collections
        Custom folders
        Favourites
        Watch Later
        Team shared lists
      Notes System
        Per-video notes
        Timestamped annotations
        Shared team notes
      Transcript System
        Per-video on-demand fetch
        Auto-fetch toggle per video
        Full transcript viewer

    NOTIFICATIONS
      Dashboard Alerts
        In-screen popup overlay
        Inline video preview player
        New content badge counter
        Unread notification list
      Email Alerts
        Team email on new content
        Configurable digest schedule
        High-score video alerts

    CHANNEL DISCOVERY
      Auto-Discovery Pipeline
        1K plus subscribers filter
        AI relevance pre-scoring
        Topic matching to interests
        New channel suggestions
      Automated Analysis
        Continuous channel scanning
        Score and store on discovery
        Alert on high-relevance find

    INTEREST INTELLIGENCE
      Tag System
        Existing interest tags
        Auto-suggest related tags
        Claude Code research context
        Tag relationship network
      Recommendation Engine
        Tag-based video fetch
        Related interest suggestions
        Usage pattern learning
        Show why tag is relevant

    AUTOMATION PIPELINE
      Cron Jobs
        Every 3-5 hours fetch cycle
        New video detection
        Channel monitoring
        Auto-score new arrivals
      Pipeline Flow
        Fetch then Score then Notify
        Auto-analyse on ingest
        Purge low-score backlog

    PROJECT CONTEXT
      Project Scanner
        Auto-reads CLAUDE.md files
        Git log for active detection
        Stack identification
      Project Selection UI
        User selects active projects
        Context-aware AI scoring
        Sync from MasterClaude folder
```

---

## Build Phases

### Phase 1 — Database + Auth Foundation
- Postgres migration (from SQLite) with pgvector extension
- User accounts, sessions, JWT auth
- Teams and membership tables
- Project scanner module

### Phase 2 — Search Tab
- Rename Dashboard → Search
- Live YouTube API search wired to interest tags
- Real-time results with relevance pre-scoring
- Cron job: refresh every 3-5 hours

### Phase 3 — Vectorisation + Knowledge Graph
- Embed all existing transcripts and titles
- Semantic search endpoint
- Knowledge graph builder (topic → video edges)
- Related interest tag suggester

### Phase 4 — Video Organisation + Notes
- Folders, Favourites, Watch Later per user
- Notes system (per video, timestamped)
- On-demand transcript fetcher button
- Team shared collections

### Phase 5 — Teams + Sharing + Notifications
- Team creation, invite, roles
- Share videos and collections
- In-app notification system (popups, badge)
- Email digest (team new-content alerts)

### Phase 6 — Channel Discovery + Interest Intelligence
- Auto-discover channels (1K+ subs, AI-scored)
- Related tag suggestion engine
- Interest network visualisation

---

## New Database Tables Required

```sql
-- Users
users (id, email, name, password_hash, created_at)

-- Teams
teams (id, name, owner_id, created_at)
team_members (team_id, user_id, role, joined_at)

-- Collections
collections (id, user_id, team_id, name, type, created_at)
collection_videos (collection_id, video_id, added_by, added_at)

-- Notes
video_notes (id, video_id, user_id, content, timestamp_sec, created_at)

-- Notifications
notifications (id, user_id, type, payload, read, created_at)

-- Interest Tags
interest_tags (id, user_id, tag, source, created_at)
tag_relationships (tag_id, related_tag_id, strength)

-- Vectors
video_vectors (video_id, embedding BLOB, model, created_at)
```

---

## Environment Variables to Add

```bash
# Auth
JWT_SECRET=
SESSION_SECRET=

# Email (for team notifications)
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
FROM_EMAIL=

# Vector store
VECTOR_MODEL=text-embedding-3-small
```
