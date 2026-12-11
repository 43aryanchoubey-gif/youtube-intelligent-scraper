# Quick Start Guide - YouTube Intelligent Scraper

**Get up and running in 5 minutes!**

---

## ⚡ 5-Minute Setup

### 1️⃣ Get Your API Keys

#### YouTube Data API Key (Free - 2 minutes):
1. Visit: https://console.cloud.google.com/
2. Create project → Enable "YouTube Data API v3" → Create API Key
3. Copy your key

#### Claude API Key (1 minute):
1. Visit: https://console.anthropic.com/
2. Sign up / Login → Generate API Key
3. Copy your key

### 2️⃣ Configure Environment

```bash
# Copy example env file
cp .env.example .env

# Edit .env (use nano, vim, or any text editor)
nano .env
```

Add your keys:
```bash
YOUTUBE_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
ANTHROPIC_API_KEY=sk-ant-XXXXXXXXXXXXXXXXXXXXXXXX

# Customise your interests
USER_INTERESTS="WordPress,React,JavaScript,Web Development"
```

### 3️⃣ Install & Initialise

```bash
# Install dependencies (already done if you just set up)
npm install

# Initialise database
npm run init-db
```

---

## 🎯 First Run - 3 Simple Commands

### Command 1: Scrape a Channel

```bash
# Try Fireship (great short tech videos)
npm run scrape channel "https://www.youtube.com/@Fireship"
```

**What happens:**
- ✅ Fetches channel details
- ✅ Gets 50 most recent videos
- ✅ Downloads all metadata (title, views, duration, etc.)
- ✅ Grabs transcripts (if available)
- ✅ Saves to database

**Time:** ~2-3 minutes

### Command 2: Analyze with AI

```bash
# Analyze all scraped videos
npm run analyze all
```

**What happens:**
- ✅ Reads your interests from .env
- ✅ Sends each video to Claude AI
- ✅ AI scores relevance (0-100)
- ✅ Identifies topics, learning level, prerequisites
- ✅ Saves analysis to database

**Time:** ~3-5 minutes (for 50 videos)

### Command 3: View Results

```bash
# Show top 10 recommendations
npm run analyze top 10
```

**Output:**
```
🏆 Top 10 Videos (Score ≥ 0)

┌────────┬──────────────────────────────────────┬────────────┬──────────┬────────┬──────────────┐
│ Score  │ Title                                │ Channel    │ Duration │ Views  │ Level        │
├────────┼──────────────────────────────────────┼────────────┼──────────┼────────┼──────────────┤
│ 95     │ 100+ Docker Concepts you Need        │ Fireship   │ 8:52     │ 1.2M   │ intermediate │
│ 92     │ JavaScript in 100 Seconds            │ Fireship   │ 2:44     │ 890K   │ beginner     │
```

---

## 📚 Common Workflows

### Workflow 1: Research a Topic

```bash
# 1. Define interests
# Edit .env: USER_INTERESTS="React,Next.js,TypeScript"

# 2. Scrape relevant channels
npm run scrape channels "@NetNinja" "@TraversyMedia" "@Fireship"

# 3. Analyze everything
npm run analyze all

# 4. Export top videos
npm run export markdown --output react-learning-path.md --min-score 80
```

### Workflow 2: Compare Channels

```bash
# Scrape 3 WordPress channels
npm run scrape channels "@WordPress" "@WPBeginner" "@WPCrafter"

# Analyze with WordPress interests
npm run analyze all --interests "WordPress,PHP,Plugin Development"

# View statistics
npm run analyze stats

# Export comparison
npm run export json --output wordpress-comparison.json
```

### Workflow 3: Quick Video Review

```bash
# Scrape just 20 recent videos
npm run scrape channel "@ChannelName" --max-videos 20

# Fast analysis (parallel processing)
npm run analyze all --concurrency 10

# Show only high-value videos
npm run analyze top 10 --min-score 90
```

---

## 🔧 All Available Commands

### Scraping

```bash
# Single channel
npm run scrape channel "<url-or-id>"

# Options
npm run scrape channel "@Fireship" --max-videos 100  # More videos
npm run scrape channel "@Fireship" --no-transcripts  # Skip transcripts

# Multiple channels
npm run scrape channels "@Channel1" "@Channel2" "@Channel3"

# View scraping stats
npm run scrape stats

# Reinitialise database
npm run scrape init
```

### Analysis

```bash
# Analyze all unanalyzed videos
npm run analyze all

# With custom interests
npm run analyze all --interests "Python,AI,Machine Learning"

# Specific video
npm run analyze video "dQw4w9WgXcQ"

# Show top results
npm run analyze top          # Top 20
npm run analyze top 50       # Top 50
npm run analyze top 10 --min-score 80  # Top 10 with score ≥ 80

# Statistics
npm run analyze stats
```

### Export

```bash
# JSON format
npm run export json
npm run export json --output ./my-file.json --min-score 70

# CSV format
npm run export csv --output ./results.csv

# Markdown format
npm run export markdown --output ./learning-path.md --min-score 80
```

---

## 💡 Pro Tips

### 1. Start Small
- Begin with 1 channel and 20-50 videos
- Test the workflow before scaling up

### 2. Optimise Costs
- YouTube API: Free tier = 500 videos/day
- Transcripts: Always free (no quota!)
- Claude AI: ~£0.30 per 100 videos

### 3. Custom Interests
- Be specific: "React Server Components" > "React"
- Use 3-5 interests for best results
- Update `.env` file to change interests

### 4. Batch Processing
```bash
# Scrape multiple channels at once
npm run scrape channels \
  "@WordPress" \
  "@Fireship" \
  "UCW5YeuERMmlnqo4oq8vwUpg" \
  --max-videos 30
```

### 5. Export Regularly
```bash
# Create dated exports
npm run export markdown --output "./exports/recommendations-$(date +%Y%m%d).md"
```

---

## 🐛 Common Issues

### "API key not found"
**Solution:** Make sure `.env` file exists with valid keys
```bash
cp .env.example .env
nano .env  # Add your keys
```

### "No videos found"
**Solution:** Channel might be empty or URL is incorrect
- Try using channel ID instead: `UCxxxxxxxxxxxxxxxxxxxxx`
- Or use handle: `@ChannelName`

### "Transcript not available"
**Solution:** This is normal - not all videos have transcripts
- AI can still analyze title + description
- About 70% of videos have transcripts

### "Quota exceeded"
**Solution:** YouTube API daily limit reached
- Wait 24 hours
- Or reduce `--max-videos` to scrape less

---

## 📊 Expected Results

### After Scraping 50 Videos:
- ✅ Database: ~10MB
- ✅ Time taken: ~3 minutes
- ✅ Transcripts: ~35-40 (70-80% success rate)
- ✅ API quota used: ~200 units (out of 10,000 daily)

### After AI Analysis:
- ✅ Time taken: ~5 minutes
- ✅ Cost: ~£0.15
- ✅ High-quality scores: 10-15 videos (score ≥ 80)
- ✅ Medium relevance: 20-25 videos (score 60-79)
- ✅ Low relevance: 10-15 videos (score < 60)

---

## 🎓 Next Steps

1. ✅ **You've completed setup!**
2. 📺 **Scrape your favourite channels**
3. 🤖 **Let AI find the best videos**
4. 📝 **Export your learning path**
5. 🚀 **Start learning smarter, not harder!**

---

## 🆘 Need Help?

**Check full documentation:** `README.md`

**View project structure:**
```bash
tree -L 3 -I 'node_modules'
```

**Check database:**
```bash
sqlite3 data/youtube.db "SELECT COUNT(*) FROM videos;"
```

---

**Happy Learning! 🎓**
