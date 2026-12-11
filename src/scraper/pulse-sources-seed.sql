-- AI Pulse default sources seed
-- Run this if the ai_pulse_sources table is empty

-- GitHub release sources
INSERT INTO ai_pulse_sources (tool_name, source_type, source_url) VALUES
  ('claude-code',    'github', 'https://api.github.com/repos/anthropics/claude-code/releases'),
  ('claude-api',     'github', 'https://api.github.com/repos/anthropics/anthropic-sdk-python/releases'),
  ('claude-api',     'github', 'https://api.github.com/repos/anthropics/anthropic-sdk-typescript/releases'),
  ('openai',         'github', 'https://api.github.com/repos/openai/openai-python/releases'),
  ('gemini',         'github', 'https://api.github.com/repos/google-gemini/generative-ai-js/releases'),
  ('gemini',         'github', 'https://api.github.com/repos/googleapis/python-genai/releases'),
  ('gemma',          'github', 'https://api.github.com/repos/google-deepmind/gemma/releases'),
  ('langchain',      'github', 'https://api.github.com/repos/langchain-ai/langchain/releases'),
  ('continue',       'github', 'https://api.github.com/repos/continuedev/continue/releases'),
  ('wordpress',      'github', 'https://api.github.com/repos/WordPress/wordpress-develop/releases'),
  ('vercel',         'github', 'https://api.github.com/repos/vercel/next.js/releases'),
  ('vercel-ai',      'github', 'https://api.github.com/repos/vercel/ai/releases'),
  ('n8n',            'github', 'https://api.github.com/repos/n8n-io/n8n/releases'),
  ('ollama',         'github', 'https://api.github.com/repos/ollama/ollama/releases'),
  ('supabase',       'github', 'https://api.github.com/repos/supabase/supabase/releases'),
  ('huggingface',    'github', 'https://api.github.com/repos/huggingface/transformers/releases'),
  ('meta-ai',        'github', 'https://api.github.com/repos/meta-llama/llama-models/releases'),
  ('mistral',        'github', 'https://api.github.com/repos/mistralai/mistral-common/releases'),
  ('autogen',        'github', 'https://api.github.com/repos/microsoft/autogen/releases'),
  ('crewai',         'github', 'https://api.github.com/repos/crewAIInc/crewAI/releases'),
  ('cloudflare',     'github', 'https://api.github.com/repos/cloudflare/workers-sdk/releases'),

  -- RSS blog sources (official, high-quality)
  ('anthropic',      'rss',    'https://www.anthropic.com/rss.xml'),
  ('claude-code',    'rss',    'https://platform.claude.com/docs/en/changelog/rss'),
  ('chatgpt',        'rss',    'https://openai.com/blog/rss.xml'),
  ('openai',         'rss',    'https://openai.com/news/rss.xml'),
  ('google-ai',      'rss',    'https://blog.google/technology/ai/rss/'),
  ('cursor',         'rss',    'https://cursor.com/changelog/rss.xml'),
  ('wordpress',      'rss',    'https://wordpress.org/news/feed/'),
  ('wordpress',      'rss',    'https://make.wordpress.org/core/feed/'),
  ('github-changelog', 'rss',  'https://github.blog/changelog/feed/'),
  ('vercel',         'rss',    'https://vercel.com/atom'),
  ('supabase',       'rss',    'https://supabase.com/blog/rss.xml'),
  ('huggingface',    'rss',    'https://huggingface.co/blog/feed.xml'),
  ('meta-ai',        'rss',    'https://about.fb.com/news/feed/'),
  ('deepmind',       'rss',    'https://deepmind.google/blog/rss.xml'),
  -- netlify and mistral RSS feeds don't exist — disabled

  -- Reddit sources (filtered — signal keywords required)
  ('reddit-claudeai', 'reddit', 'https://www.reddit.com/r/ClaudeAI/hot.rss'),
  ('reddit-chatgpt',  'reddit', 'https://www.reddit.com/r/ChatGPT/hot.rss'),
  ('reddit-cursor',   'reddit', 'https://www.reddit.com/r/cursor/hot.rss')
ON CONFLICT DO NOTHING;
