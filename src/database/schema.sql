-- YouTube Intelligent Scraper Database Schema
-- SQLite database for storing channels, videos, transcripts, and AI analysis

-- Channels table
CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  thumbnail_url TEXT,
  subscriber_count INTEGER,
  video_count INTEGER,
  description TEXT,
  last_scraped DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Videos table
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  duration INTEGER, -- seconds
  views INTEGER,
  likes INTEGER,
  upload_date DATETIME,
  thumbnail_url TEXT,
  url TEXT NOT NULL,
  language TEXT,
  tags TEXT, -- JSON array
  category_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
);

-- Transcripts table
CREATE TABLE IF NOT EXISTS transcripts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL UNIQUE,
  full_text TEXT NOT NULL,
  language TEXT,
  word_count INTEGER,
  is_auto_generated BOOLEAN DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

-- Relevance scores table
CREATE TABLE IF NOT EXISTS relevance_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  score INTEGER NOT NULL CHECK(score >= 0 AND score <= 100),
  user_interests TEXT, -- JSON array
  key_topics TEXT, -- JSON array
  reasoning TEXT,
  watch_priority INTEGER,
  estimated_learning_value TEXT, -- beginner/intermediate/advanced
  prerequisites TEXT, -- JSON array
  key_takeaways TEXT, -- JSON array
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

-- Watch history table
CREATE TABLE IF NOT EXISTS watch_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  watched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed BOOLEAN DEFAULT 0,
  rating INTEGER CHECK(rating >= 1 AND rating <= 5),
  notes TEXT,
  FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_videos_channel_id ON videos(channel_id);
CREATE INDEX IF NOT EXISTS idx_videos_upload_date ON videos(upload_date DESC);
CREATE INDEX IF NOT EXISTS idx_transcripts_video_id ON transcripts(video_id);
CREATE INDEX IF NOT EXISTS idx_relevance_scores_video_id ON relevance_scores(video_id);
CREATE INDEX IF NOT EXISTS idx_relevance_scores_score ON relevance_scores(score DESC);
CREATE INDEX IF NOT EXISTS idx_watch_history_video_id ON watch_history(video_id);
