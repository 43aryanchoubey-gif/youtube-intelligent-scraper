# YouTube Intelligent Scraper & Recommendation System

**AI-powered YouTube channel scraper with intelligent video analysis and relevance scoring.**

Automatically scrape YouTube channels, download transcripts, analyze content with AI, and get personalised video recommendations based on your learning interests.

---

## 🚀 Features

- ✅ **Scrape YouTube Channels** - Pull all videos from any channel (handles pagination)
- ✅ **Extract Metadata** - Title, description, duration, views, likes, upload date
- ✅ **Download Transcripts** - Get video captions/subtitles (free, no API quota!)
- ✅ **AI Relevance Analysis** - Claude AI scores videos based on your interests (0-100)
- ✅ **Smart Recommendations** - Suggests watch order, learning level, prerequisites
- ✅ **Supabase (PostgreSQL)** - Cloud database with full-text search
- ✅ **Export Options** - JSON, CSV, Markdown formats
- ✅ **CLI Interface** - Easy-to-use command-line tools

---

## 📋 Prerequisites

- **Node.js** 18+ (https://nodejs.org/)
- **Python 3** with `youtube-transcript-api` — required for fetching transcripts:
  ```bash
  pip3 install youtube-transcript-api
  ```
- **YouTube Data API Key** (free, instructions below)
- **Anthropic Claude API Key** (for AI analysis)

---

## 🔧 Installation

### 1. Clone the repo

```bash
git clone https://github.com/43aryanchoubey-gif/youtube-intelligent-scraper.git
cd youtube-intelligent-scraper
```

### 2. Install Dependencies

```bash
npm install                              # Node packages
pip3 install youtube-transcript-api      # Python transcript fetcher
```

### 3. Get API Keys

#### YouTube Data API Key (Free):
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project
3. Enable "YouTube Data API v3"
4. Create credentials → API Key
5. Copy your API key

#### Anthropic Claude API Key:
1. Go to [Anthropic Console](https://console.anthropic.com/)
2. Create account / Sign in
3. Generate API key
4. Copy your API key

### 4. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` and add your keys:

```bash
YOUTUBE_API_KEY=YOUR_YOUTUBE_API_KEY_HERE
ANTHROPIC_API_KEY=YOUR_ANTHROPIC_API_KEY_HERE

# Customise your interests (comma-separated)
USER_INTERESTS="WordPress plugin development,React and Next.js,WooCommerce,JavaScript tutorials"
```

### 5. Initialise Database

```bash
npm run init-db
```

---

## 🎯 Quick Start

### Step 1: Scrape a Channel

```bash
# Scrape a single channel (50 videos with transcripts)
npm run scrape channel "https://www.youtube.com/@Fireship"

# Scrape with options
npm run scrape channel "UCW5YeuERMmlnqo4oq8vwUpg" --max-videos 100 --no-transcripts

# Scrape multiple channels
npm run scrape channels "@WordPress" "@Fireship" "UCW5YeuERMmlnqo4oq8vwUpg"
```

### Step 2: Analyze with AI

```bash
# Analyze all unanalyzed videos
npm run analyze all

# Analyze with custom interests
npm run analyze all --interests "Python,Machine Learning,Data Science"

# Analyze a specific video
npm run analyze video "dQw4w9WgXcQ"
```

### Step 3: View Results

```bash
# Show top 20 videos
npm run analyze top

# Show top 50 with minimum score of 70
npm run analyze top 50 --min-score 70

# View statistics
npm run analyze stats
```

### Step 4: Export Results

```bash
# Export to JSON
npm run export json --output ./my-recommendations.json --min-score 70

# Export to CSV
npm run export csv --output ./my-recommendations.csv

# Export to Markdown
npm run export markdown --output ./my-recommendations.md --min-score 80
```

---

## 📖 Usage Examples

### Example 1: Learning Path Creation

```bash
# 1. Define interests in .env
USER_INTERESTS="WordPress plugin development,PHP,JavaScript"

# 2. Scrape WordPress-related channels
npm run scrape channels "@WordPress" "@WPBeginner" "@WPCrafter"

# 3. Analyze videos
npm run analyze all

# 4. View top recommendations
npm run analyze top 20 --min-score 80

# 5. Export learning path
npm run export markdown --output ./wordpress-learning-path.md
```

### Example 2: Channel Comparison

```bash
# Scrape 3 similar channels
npm run scrape channels "@NetNinja" "@TraversyMedia" "@Fireship"

# Analyze all
npm run analyze all --interests "React,Next.js,Web Development"

# Export comparison
npm run export json --output ./channel-comparison.json
```

### Example 3: Quick Research

```bash
# Scrape recent videos only
npm run scrape channel "@ChannelName" --max-videos 20

# Fast analysis (higher concurrency)
npm run analyze all --concurrency 10

# Export high-value videos only
npm run export markdown --min-score 90
```

---

## 🗂️ Project Structure

```
youtube-intelligent-scraper/
├── src/
│   ├── scraper/
│   │   ├── youtube-api.js      # YouTube Data API wrapper
│   │   ├── transcript.js       # Transcript fetcher (free!)
│   │   └── channel-scraper.js  # Main scraper logic
│   ├── ai/
│   │   └── relevance.js        # Claude AI analysis
│   ├── database/
│   │   ├── schema.sql          # Database schema
│   │   ├── queries.js          # SQL queries
│   │   └── migrations.js       # DB setup
│   └── cli/
│       ├── scrape.js           # Scraping CLI
│       ├── analyze.js          # Analysis CLI
│       └── export.js           # Export CLI
├── supabase/
│   └── schema.sql              # Supabase (PostgreSQL) schema
├── exports/                    # Exported files
├── .env                        # Your API keys
├── package.json
└── README.md
```

---

## 💰 Costs & Quotas

### YouTube Data API (Free Tier):
- **Quota:** 10,000 units/day
- **List videos:** 100 units per 50 videos
- **Daily limit:** ~500 videos/day (free)

### Transcript Fetching:
- **Cost:** FREE (no API quota!)
- **Method:** Direct scraping (youtube-transcript package)
- **Limitation:** Only works if captions are enabled

### Claude AI Analysis:
- **Cost:** ~£0.002-0.003 per video
- **100 videos:** ~£0.30
- **1000 videos:** ~£3.00

**Total Cost:** ~£3 to analyze 1000 videos with full transcripts!

---

## 🔍 How It Works

### 1. Scraping Phase
- Fetches channel details via YouTube Data API
- Gets list of all video IDs from channel
- Retrieves video metadata (title, description, views, etc.)
- Downloads transcripts using free scraping method
- Stores everything in Supabase (PostgreSQL)

### 2. AI Analysis Phase
- Reads video details + transcript from database
- Sends to Claude AI with your interests
- AI returns:
  - Relevance score (0-100)
  - Key topics covered
  - Learning level (beginner/intermediate/advanced)
  - Prerequisites needed
  - Key takeaways
  - Watch priority
- Stores analysis in database

### 3. Export Phase
- Queries database for high-scoring videos
- Sorts by relevance score
- Exports to JSON/CSV/Markdown
- Creates personalised learning paths

---

## 🎓 Advanced Usage

### Custom Analysis Prompts

Edit `src/ai/relevance.js` to customise the AI analysis prompt for your specific needs.

### Database Queries

All data access goes through the async helpers in `src/database/queries.js` (Supabase). Example:

```javascript
import { getTopScores, getVideosByChannelId } from './src/database/queries.js';

// Top 10 highest-scoring videos (joins in title, channel, url, etc.)
const top = await getTopScores(10);

// Every video for a given channel id
const videos = await getVideosByChannelId(channelId);
```

For a bespoke query, add a small async function to `queries.js` using the Supabase client (see the existing helpers), rather than writing raw SQL.

### Batch Processing

```javascript
import { scrapeMultipleChannels } from './src/scraper/channel-scraper.js';

const channels = [
  '@WordPress',
  '@Fireship',
  'UCW5YeuERMmlnqo4oq8vwUpg'
];

await scrapeMultipleChannels(channels, {
  maxVideos: 100,
  includeTranscripts: true
});
```

---

## 🐛 Troubleshooting

### "API key not found"
- Check `.env` file exists and contains valid keys
- Make sure you ran `cp .env.example .env`

### "Quota exceeded"
- YouTube API has daily limits (10,000 units)
- Wait 24 hours or reduce `--max-videos`

### "Transcript not available"
- Some videos don't have captions enabled
- Auto-generated captions might not be available in English
- This is normal, the scraper will skip these videos

### Database connection errors
- Check `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in `.env`
- Confirm you have run `supabase/schema.sql` in the Supabase SQL editor
- Run `npm run init-db` for the setup steps

---

## 📊 Sample Output

```
🏆 Top 10 Videos (Score ≥ 70)

┌────────┬──────────────────────────────────────────┬──────────────────────┬──────────┬────────────┬─────────────────┐
│ Score  │ Title                                    │ Channel              │ Duration │ Views      │ Level           │
├────────┼──────────────────────────────────────────┼──────────────────────┼──────────┼────────────┼─────────────────┤
│ 98     │ WordPress Plugin Dev from Scratch        │ WPBeginner           │ 45:23    │ 234K       │ intermediate    │
│ 95     │ Next.js 14 Full Course                   │ Net Ninja            │ 3:24:15  │ 1.2M       │ intermediate    │
│ 92     │ WooCommerce Custom Fields Tutorial       │ WooCommerce          │ 18:45    │ 89K        │ intermediate    │
│ 88     │ React Server Components Explained        │ Fireship             │ 10:23    │ 456K       │ advanced        │
└────────┴──────────────────────────────────────────┴──────────────────────┴──────────┴────────────┴─────────────────┘
```

---

## 🤝 Contributing

This is a personal project, but feel free to fork and customise for your needs!

---

## 📝 License

MIT License - Do whatever you want with this code!

---

## 🙏 Credits

**Created by:** AiDan.Systems (https://AiDan.Systems)
**Part of:** MasterClaude Framework
**Powered by:** Claude AI (Anthropic), YouTube Data API

---

## 🔗 Useful Links

- [YouTube Data API Documentation](https://developers.google.com/youtube/v3)
- [Anthropic Claude API Docs](https://docs.anthropic.com/)
- [youtube-transcript Package](https://www.npmjs.com/package/youtube-transcript)
- [Supabase](https://supabase.com/docs)

---

**Happy Learning! 🎓**
