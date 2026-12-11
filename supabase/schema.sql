-- ============================================================
-- YouTube Intelligent Scraper — Supabase PostgreSQL Schema
-- Version: 2.0
-- Run this in your Supabase SQL editor to initialise the database.
-- ============================================================

-- Enable pgvector for embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- ─── Core Tables ─────────────────────────────────────────────────────────────

-- Channels
CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  thumbnail_url TEXT,
  subscriber_count BIGINT,
  video_count BIGINT,
  description TEXT,
  last_scraped TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Videos
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  duration BIGINT,
  views BIGINT,
  likes BIGINT,
  upload_date TIMESTAMPTZ,
  thumbnail_url TEXT,
  url TEXT NOT NULL,
  language TEXT,
  tags TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcripts
CREATE TABLE IF NOT EXISTS transcripts (
  id BIGSERIAL PRIMARY KEY,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  full_text TEXT NOT NULL,
  language TEXT,
  word_count BIGINT,
  is_auto_generated BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Relevance Scores
CREATE TABLE IF NOT EXISTS relevance_scores (
  id BIGSERIAL PRIMARY KEY,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  user_interests TEXT,
  key_topics TEXT,
  reasoning TEXT,
  watch_priority INTEGER,
  estimated_learning_value TEXT,
  prerequisites TEXT,
  key_takeaways TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (video_id, user_id)
);

-- Watch History
CREATE TABLE IF NOT EXISTS watch_history (
  id BIGSERIAL PRIMARY KEY,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  watched_at TIMESTAMPTZ DEFAULT NOW(),
  completed BOOLEAN DEFAULT FALSE,
  rating INTEGER,
  notes TEXT,
  UNIQUE (video_id, user_id)
);

-- Settings (key-value store)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- User Settings (per-user key-value store)
CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, key)
);

-- Search Cache
CREATE TABLE IF NOT EXISTS search_cache (
  id BIGSERIAL PRIMARY KEY,
  query TEXT NOT NULL,
  results JSONB NOT NULL,
  fetched_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─── v2.0 Tables ─────────────────────────────────────────────────────────────

-- Users (v2.0)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sessions (v2.0)
CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Teams (v2.0)
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Team Members (v2.0)
CREATE TABLE IF NOT EXISTS team_members (
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);

-- Collections (v2.0)
CREATE TABLE IF NOT EXISTS collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Collection Videos (v2.0)
CREATE TABLE IF NOT EXISTS collection_videos (
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  added_by UUID REFERENCES users(id),
  added_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (collection_id, video_id)
);

-- Video Notes (v2.0)
CREATE TABLE IF NOT EXISTS video_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  timestamp_sec INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Notifications (v2.0)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  payload JSONB,
  read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Interest Tags (v2.0)
CREATE TABLE IF NOT EXISTS interest_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  source TEXT DEFAULT 'manual',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tag Relationships (v2.0)
CREATE TABLE IF NOT EXISTS tag_relationships (
  tag_id UUID NOT NULL REFERENCES interest_tags(id) ON DELETE CASCADE,
  related_tag_id UUID NOT NULL REFERENCES interest_tags(id) ON DELETE CASCADE,
  strength REAL DEFAULT 1.0,
  PRIMARY KEY (tag_id, related_tag_id)
);

-- Video Vectors (v2.0 — pgvector)
CREATE TABLE IF NOT EXISTS video_vectors (
  video_id TEXT PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
  embedding vector(1536),
  model TEXT DEFAULT 'text-embedding-3-small',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_videos_channel_id ON videos(channel_id);
CREATE INDEX IF NOT EXISTS idx_videos_upload_date ON videos(upload_date DESC);
CREATE INDEX IF NOT EXISTS idx_relevance_scores_video_id ON relevance_scores(video_id);
CREATE INDEX IF NOT EXISTS idx_relevance_scores_score ON relevance_scores(score DESC);
CREATE INDEX IF NOT EXISTS idx_watch_history_video_id ON watch_history(video_id);
CREATE INDEX IF NOT EXISTS idx_transcripts_video_id ON transcripts(video_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);

-- ─── PostgreSQL Functions ─────────────────────────────────────────────────────

-- Dynamic video search function
CREATE OR REPLACE FUNCTION get_videos(
  p_channel_id TEXT DEFAULT NULL,
  p_min_score INTEGER DEFAULT NULL,
  p_max_score INTEGER DEFAULT NULL,
  p_min_duration BIGINT DEFAULT NULL,
  p_max_duration BIGINT DEFAULT NULL,
  p_level TEXT DEFAULT NULL,
  p_has_transcript BOOLEAN DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_sort TEXT DEFAULT 'date',
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id TEXT, channel_id TEXT, channel_name TEXT, title TEXT, description TEXT,
  duration BIGINT, views BIGINT, likes BIGINT, upload_date TIMESTAMPTZ,
  thumbnail_url TEXT, url TEXT, language TEXT, tags TEXT, created_at TIMESTAMPTZ,
  score INTEGER, estimated_learning_value TEXT, key_topics TEXT,
  watch_priority INTEGER, reasoning TEXT, prerequisites TEXT, key_takeaways TEXT,
  user_interests TEXT, watched BIGINT, composite_score NUMERIC
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    v.id, v.channel_id, c.name AS channel_name, v.title, v.description,
    v.duration, v.views, v.likes, v.upload_date,
    v.thumbnail_url, v.url, v.language, v.tags, v.created_at,
    r.score, r.estimated_learning_value, r.key_topics,
    r.watch_priority, r.reasoning, r.prerequisites, r.key_takeaways, r.user_interests,
    (SELECT COUNT(*) FROM watch_history wh WHERE wh.video_id = v.id AND wh.completed = TRUE AND (p_user_id IS NULL OR wh.user_id = p_user_id))::BIGINT AS watched,
    (COALESCE(r.score, 0) * 0.7 + COALESCE((6 - r.watch_priority) * 6, 0))::NUMERIC AS composite_score
  FROM videos v
  LEFT JOIN channels c ON v.channel_id = c.id
  LEFT JOIN relevance_scores r ON v.id = r.video_id AND (p_user_id IS NULL OR r.user_id = p_user_id)
  LEFT JOIN transcripts t ON v.id = t.video_id
  WHERE
    (p_channel_id IS NULL OR v.channel_id = p_channel_id)
    AND (p_min_score IS NULL OR r.score >= p_min_score)
    AND (p_max_score IS NULL OR r.score <= p_max_score)
    AND (p_min_duration IS NULL OR v.duration >= p_min_duration)
    AND (p_max_duration IS NULL OR v.duration <= p_max_duration)
    AND (p_level IS NULL OR r.estimated_learning_value = p_level)
    AND (p_has_transcript IS NULL OR (p_has_transcript = TRUE AND t.id IS NOT NULL) OR (p_has_transcript = FALSE))
    AND (p_search IS NULL OR v.title ILIKE '%' || p_search || '%')
  ORDER BY
    CASE WHEN p_sort = 'score' THEN r.score END DESC NULLS LAST,
    CASE WHEN p_sort = 'views' THEN v.views END DESC NULLS LAST,
    CASE WHEN p_sort = 'duration' THEN v.duration END DESC NULLS LAST,
    CASE WHEN p_sort = 'date' OR p_sort IS NULL THEN v.upload_date END DESC NULLS LAST
  LIMIT p_limit
  OFFSET p_offset;
END;
$$ LANGUAGE plpgsql;

-- Count function for pagination
CREATE OR REPLACE FUNCTION count_videos(
  p_channel_id TEXT DEFAULT NULL,
  p_min_score INTEGER DEFAULT NULL,
  p_max_score INTEGER DEFAULT NULL,
  p_min_duration BIGINT DEFAULT NULL,
  p_max_duration BIGINT DEFAULT NULL,
  p_level TEXT DEFAULT NULL,
  p_has_transcript BOOLEAN DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_user_id UUID DEFAULT NULL
)
RETURNS BIGINT AS $$
DECLARE
  v_count BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM videos v
  LEFT JOIN relevance_scores r ON v.id = r.video_id AND (p_user_id IS NULL OR r.user_id = p_user_id)
  LEFT JOIN transcripts t ON v.id = t.video_id
  WHERE
    (p_channel_id IS NULL OR v.channel_id = p_channel_id)
    AND (p_min_score IS NULL OR r.score >= p_min_score)
    AND (p_max_score IS NULL OR r.score <= p_max_score)
    AND (p_min_duration IS NULL OR v.duration >= p_min_duration)
    AND (p_max_duration IS NULL OR v.duration <= p_max_duration)
    AND (p_level IS NULL OR r.estimated_learning_value = p_level)
    AND (p_has_transcript IS NULL OR (p_has_transcript = TRUE AND t.id IS NOT NULL) OR (p_has_transcript = FALSE))
    AND (p_search IS NULL OR v.title ILIKE '%' || p_search || '%');
  RETURN v_count;
END;
$$ LANGUAGE plpgsql;

-- Top recommendations function (with recency boost + unscored new videos)
-- Prefers user-specific scores; falls back to global (user_id IS NULL) scores
CREATE OR REPLACE FUNCTION get_top_recommendations(
  p_limit INTEGER DEFAULT 50,
  p_exclude_watched BOOLEAN DEFAULT FALSE,
  p_min_score INTEGER DEFAULT 40,
  p_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id TEXT, channel_id TEXT, channel_name TEXT, title TEXT, description TEXT,
  duration BIGINT, views BIGINT, upload_date TIMESTAMPTZ, thumbnail_url TEXT,
  url TEXT, language TEXT, tags TEXT, created_at TIMESTAMPTZ,
  score INTEGER, estimated_learning_value TEXT, key_topics TEXT,
  watch_priority INTEGER, reasoning TEXT, prerequisites TEXT, key_takeaways TEXT,
  watched BIGINT, composite_score NUMERIC
) AS $$
BEGIN
  RETURN QUERY

  -- Scored videos: prefer user-specific scores, fall back to global (user_id IS NULL)
  WITH best_score AS (
    SELECT DISTINCT ON (r.video_id)
      r.video_id,
      r.score,
      r.estimated_learning_value,
      r.key_topics,
      r.watch_priority,
      r.reasoning,
      r.prerequisites,
      r.key_takeaways
    FROM relevance_scores r
    WHERE r.score >= p_min_score
      AND (
        r.user_id = p_user_id
        OR r.user_id IS NULL
      )
    ORDER BY
      r.video_id,
      (r.user_id IS NOT DISTINCT FROM p_user_id) DESC
  )
  SELECT
    v.id, v.channel_id, c.name AS channel_name, v.title, v.description,
    v.duration, v.views, v.upload_date, v.thumbnail_url, v.url,
    v.language, v.tags, v.created_at,
    bs.score, bs.estimated_learning_value, bs.key_topics,
    bs.watch_priority, bs.reasoning, bs.prerequisites, bs.key_takeaways,
    (SELECT COUNT(*) FROM watch_history wh
      WHERE wh.video_id = v.id AND wh.completed = TRUE
      AND (p_user_id IS NULL OR wh.user_id = p_user_id))::BIGINT AS watched,
    (
      COALESCE(bs.score, 0) * 0.45
      + COALESCE((6 - bs.watch_priority) * 4, 0)
      -- Recency boost: new videos bubble up so they don't stay buried
      + CASE
          WHEN v.upload_date > NOW() - INTERVAL '2 days'  THEN 30
          WHEN v.upload_date > NOW() - INTERVAL '7 days'  THEN 22
          WHEN v.upload_date > NOW() - INTERVAL '14 days' THEN 15
          WHEN v.upload_date > NOW() - INTERVAL '30 days' THEN 9
          WHEN v.upload_date > NOW() - INTERVAL '60 days' THEN 4
          ELSE 0
        END
      -- Shuffle: rotate recommendations so each page load shows fresh order
      + random() * 18
    )::NUMERIC AS composite_score
  FROM best_score bs
  JOIN videos v ON bs.video_id = v.id
  JOIN channels c ON v.channel_id = c.id
  WHERE (
    p_exclude_watched = FALSE
    OR (SELECT COUNT(*) FROM watch_history wh
        WHERE wh.video_id = v.id AND wh.completed = TRUE
        AND (p_user_id IS NULL OR wh.user_id = p_user_id)) = 0
  )

  UNION ALL

  -- Recently scraped videos with NO score yet — appear at bottom (composite_score ~1.7)
  SELECT
    v.id, v.channel_id, c.name AS channel_name, v.title, v.description,
    v.duration, v.views, v.upload_date, v.thumbnail_url, v.url,
    v.language, v.tags, v.created_at,
    NULL::INTEGER AS score,
    NULL::TEXT AS estimated_learning_value,
    NULL::TEXT AS key_topics,
    NULL::INTEGER AS watch_priority,
    'Not yet analysed'::TEXT AS reasoning,
    NULL::TEXT AS prerequisites,
    NULL::TEXT AS key_takeaways,
    0::BIGINT AS watched,
    -- Divide by 1e9 so 2026 epoch (~1.743e9) yields ~1.7 — always below scored minimum
    (EXTRACT(EPOCH FROM v.upload_date) / 1000000000.0)::NUMERIC AS composite_score
  FROM videos v
  JOIN channels c ON v.channel_id = c.id
  WHERE v.created_at > NOW() - INTERVAL '7 days'
    AND NOT EXISTS (
      SELECT 1 FROM relevance_scores rs
      WHERE rs.video_id = v.id
        AND (rs.user_id = p_user_id OR rs.user_id IS NULL)
    )

  ORDER BY composite_score DESC
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql;

-- ─── AI Pulse Tables ──────────────────────────────────────────────────────────

-- Source registry (GitHub repos, RSS feeds)
CREATE TABLE IF NOT EXISTS ai_pulse_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tool_name TEXT NOT NULL,
  source_type TEXT NOT NULL,       -- 'github', 'rss'
  source_url TEXT NOT NULL,
  enabled BOOLEAN DEFAULT TRUE,
  last_fetched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Individual updates fetched from sources
CREATE TABLE IF NOT EXISTS ai_pulse_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id UUID REFERENCES ai_pulse_sources(id) ON DELETE SET NULL,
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

-- YouTube videos matched to each update
CREATE TABLE IF NOT EXISTS ai_pulse_video_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  update_id UUID NOT NULL REFERENCES ai_pulse_updates(id) ON DELETE CASCADE,
  video_id TEXT REFERENCES videos(id) ON DELETE SET NULL,
  external_video_url TEXT,
  external_channel_name TEXT,
  hours_after_update REAL,
  match_score INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_pulse_updates_published_at ON ai_pulse_updates(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_pulse_updates_tool_name ON ai_pulse_updates(tool_name);
CREATE INDEX IF NOT EXISTS idx_ai_pulse_video_matches_update_id ON ai_pulse_video_matches(update_id);

-- Job run history for scheduling dashboard
CREATE TABLE IF NOT EXISTS job_run_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  duration_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'success', 'error')),
  items_processed INTEGER DEFAULT 0,
  error_message TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_run_history_job_id ON job_run_history (job_id);
CREATE INDEX IF NOT EXISTS idx_job_run_history_started_at ON job_run_history (started_at DESC);
