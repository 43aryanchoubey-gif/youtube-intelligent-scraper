# YouTube Intelligent Scraper - Complete Demo & Workflow

## 📋 What You Need to Provide

### 1. API Keys (One-time Setup)

**YouTube Data API Key:**
```
Where: Google Cloud Console (https://console.cloud.google.com/)
Cost: FREE
Quota: 10,000 units/day (~500 videos)
```

**Claude API Key:**
```
Where: Anthropic Console (https://console.anthropic.com/)
Cost: ~£0.30 per 100 videos
```

**Your Learning Interests:**
```
Examples:
- "WordPress plugin development"
- "React and Next.js"
- "JavaScript tutorials"
- "Python for beginners"
- "Web development"
```

### 2. YouTube Channel URLs (What to Scrape)

You can provide channels in multiple formats:

```bash
# Format 1: Channel URL with handle
https://www.youtube.com/@Fireship

# Format 2: Channel URL with ID
https://www.youtube.com/channel/UCW5YeuERMmlnqo4oq8vwUpg

# Format 3: Just the handle
@Fireship

# Format 4: Just the channel ID
UCW5YeuERMmlnqo4oq8vwUpg
```

---

## 🚀 Complete Workflow Example

### **STEP 1: Initial Setup (5 minutes, one-time)**

```bash
# Navigate to project
cd ~/Documents/MasterClaude/projects/youtube-intelligent-scraper

# Copy environment template
cp .env.example .env

# Edit .env file and add your keys
nano .env
```

**Your .env file should look like:**
```bash
YOUTUBE_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXX
ANTHROPIC_API_KEY=sk-ant-XXXXXXXXXXXXXXXXXXXXXXXX

# Your learning interests (what you want to learn)
USER_INTERESTS="WordPress,React,JavaScript,Web Development"

# Optional settings
MAX_VIDEOS_PER_CHANNEL=50
CONCURRENT_ANALYSIS=5
```

---

### **STEP 2: Scrape a YouTube Channel**

**Command:**
```bash
npm run scrape channel "https://www.youtube.com/@Fireship"
```

**What Happens:**

```
🚀 YouTube Intelligent Scraper

✅ Database ready

🔍 Scraping channel: https://www.youtube.com/@Fireship
   Max videos: 50
   Include transcripts: true

📺 Fetching channel details...
   ✅ Channel: Fireship
   📊 Subscribers: 3,200,000
   🎬 Total videos: 456

🎥 Fetching video list...
   Fetched 50 video IDs...
   ✅ Found 50 videos

📋 Fetching video details...
   Fetched details for 50/50 videos
   ✅ Retrieved details for 50 videos
   ✅ Videos saved to database

📝 Fetching transcripts...
   Progress: 50/50 transcripts
   ✅ Saved 37/50 transcripts
   ⚠️  13 videos had no transcripts

✅ Channel scraping complete!
   Channel: Fireship
   Videos: 50
   Transcripts: 37
```

**What Gets Saved to Database:**

```
For EACH video, we save:
✅ Video ID (e.g., "dQw4w9WgXcQ")
✅ Title (e.g., "100+ Docker Concepts you Need to Know")
✅ Description (full text)
✅ Duration (in seconds, e.g., 532 = 8:52)
✅ Views (e.g., 1,234,567)
✅ Likes (e.g., 89,432)
✅ Upload date (e.g., "2024-03-15")
✅ Thumbnail URL
✅ Video URL (e.g., "https://youtube.com/watch?v=...")
✅ Language (e.g., "en")
✅ Tags/Topics
✅ Full transcript text (if available)
✅ Word count (e.g., 1,234 words)
```

---

### **STEP 3: AI Analysis (The Magic Part!)**

**Command:**
```bash
npm run analyze all
```

**What You Provide:**
- Already set in `.env`: `USER_INTERESTS="WordPress,React,JavaScript"`

**What Happens:**

```
🤖 AI Video Analysis

✅ Found 50 unanalyzed videos

   User interests: WordPress, React, JavaScript
   Concurrency: 5

📦 Batch 1/10 (videos 1-5)
   🤖 Analyzing: 100+ Docker Concepts you Need to Know...
   ✅ Score: 72/100 | Level: intermediate

   🤖 Analyzing: JavaScript in 100 Seconds...
   ✅ Score: 95/100 | Level: beginner

   🤖 Analyzing: React vs Vue vs Svelte...
   ✅ Score: 88/100 | Level: intermediate

   🤖 Analyzing: WordPress REST API Tutorial...
   ✅ Score: 98/100 | Level: intermediate

   🤖 Analyzing: CSS Grid in 100 Seconds...
   ✅ Score: 65/100 | Level: beginner

   ⏱️  Waiting 2 seconds before next batch...

📦 Batch 2/10 (videos 6-10)
   ... (continues for all 50 videos)

✅ Analysis complete!
   Total analyzed: 50
   Successful: 50
   Failed: 0

📊 Score Statistics:
   Average: 78.5/100
   Range: 45-98
   High relevance (≥70): 32
   Medium relevance (50-69): 15
   Low relevance (<50): 3
```

**What AI Analyzes for EACH Video:**

```json
{
  "video_title": "WordPress REST API Tutorial",
  "ai_analysis": {
    "score": 98,
    "key_topics": [
      "WordPress",
      "REST API",
      "JavaScript",
      "AJAX",
      "Plugin Development"
    ],
    "estimated_learning_value": "intermediate",
    "watch_priority": 1,
    "prerequisites": [
      "Basic WordPress knowledge",
      "Understanding of HTTP requests",
      "JavaScript fundamentals"
    ],
    "key_takeaways": [
      "How to register custom REST API endpoints in WordPress",
      "Authentication and permissions for API routes",
      "Consuming WordPress REST API with JavaScript",
      "Building a headless WordPress setup"
    ],
    "reasoning": "This video directly addresses WordPress and JavaScript, two of your core interests. It covers REST API implementation which is crucial for modern WordPress development. The content is practical with real-world examples showing how to build custom endpoints and consume them with JavaScript. Highly relevant for plugin development."
  }
}
```

---

### **STEP 4: View Your Results**

**Command:**
```bash
npm run analyze top 10
```

**Output:**

```
🏆 Top 10 Videos (Score ≥ 0)

┌────────┬──────────────────────────────────────────┬──────────────┬──────────┬────────┬──────────────┐
│ Score  │ Title                                    │ Channel      │ Duration │ Views  │ Level        │
├────────┼──────────────────────────────────────────┼──────────────┼──────────┼────────┼──────────────┤
│ 98     │ WordPress REST API Tutorial              │ Fireship     │ 12:34    │ 234K   │ intermediate │
│ 95     │ JavaScript in 100 Seconds                │ Fireship     │ 2:44     │ 890K   │ beginner     │
│ 92     │ React Server Components Explained        │ Fireship     │ 10:23    │ 456K   │ advanced     │
│ 88     │ React vs Vue vs Svelte                   │ Fireship     │ 8:52     │ 1.2M   │ intermediate │
│ 85     │ Next.js 14 in 100 Seconds                │ Fireship     │ 3:12     │ 678K   │ intermediate │
│ 82     │ WordPress Gutenberg Blocks Tutorial      │ Fireship     │ 15:45    │ 123K   │ intermediate │
│ 78     │ JavaScript Promises Explained            │ Fireship     │ 7:23     │ 567K   │ beginner     │
│ 75     │ Web Components Crash Course              │ Fireship     │ 11:34    │ 345K   │ intermediate │
│ 72     │ 100+ Docker Concepts you Need            │ Fireship     │ 8:52     │ 1.2M   │ intermediate │
│ 68     │ TypeScript in 100 Seconds                │ Fireship     │ 2:56     │ 789K   │ beginner     │
└────────┴──────────────────────────────────────────┴──────────────┴──────────┴────────┴──────────────┘

💡 Use "node src/cli/export.js" to export detailed results
```

---

### **STEP 5: Export Your Learning Path**

**Command:**
```bash
npm run export markdown --output my-learning-path.md --min-score 80
```

**Output File (my-learning-path.md):**

```markdown
# YouTube Learning Recommendations

**Generated:** 13/03/2026
**Total Videos:** 8
**Minimum Score:** 80/100

---

## 1. WordPress REST API Tutorial

**Score:** 98/100 | **Level:** intermediate | **Priority:** 1
**Channel:** Fireship
**Duration:** 12:34 | **Views:** 234,567
**Upload Date:** 15/03/2024

**Topics:** WordPress, REST API, JavaScript, AJAX, Plugin Development

**Why Watch:** This video directly addresses WordPress and JavaScript, two of your core interests. It covers REST API implementation which is crucial for modern WordPress development. The content is practical with real-world examples showing how to build custom endpoints and consume them with JavaScript. Highly relevant for plugin development.

**Prerequisites:**
- Basic WordPress knowledge
- Understanding of HTTP requests
- JavaScript fundamentals

**Key Takeaways:**
- How to register custom REST API endpoints in WordPress
- Authentication and permissions for API routes
- Consuming WordPress REST API with JavaScript
- Building a headless WordPress setup

🔗 [Watch Video](https://youtube.com/watch?v=abc123)

---

## 2. JavaScript in 100 Seconds

**Score:** 95/100 | **Level:** beginner | **Priority:** 2
...
```

---

## 🎯 What Data You Get

### **For Each Video, You Get:**

```
✅ Video Information:
   - Title
   - Description
   - URL
   - Duration
   - Views
   - Likes
   - Upload date
   - Thumbnail

✅ Transcript:
   - Full text (if available)
   - Word count
   - Language

✅ AI Analysis:
   - Relevance score (0-100)
   - Key topics covered
   - Learning level (beginner/intermediate/advanced)
   - Watch priority (1-5)
   - Prerequisites needed
   - Key takeaways (3-5 points)
   - Reasoning (why this score)
```

---

## 📊 Example: Scraping Multiple Channels

**Command:**
```bash
npm run scrape channels "@WordPress" "@Fireship" "@NetNinja" --max-videos 30
```

**What Happens:**

```
🚀 YouTube Intelligent Scraper - Batch Mode

✅ Database ready

============================================================
Channel 1/3
============================================================

🔍 Scraping channel: @WordPress
   ... (scrapes 30 videos from WordPress channel)

⏱️  Waiting 2 seconds before next channel...

============================================================
Channel 2/3
============================================================

🔍 Scraping channel: @Fireship
   ... (scrapes 30 videos from Fireship channel)

⏱️  Waiting 2 seconds before next channel...

============================================================
Channel 3/3
============================================================

🔍 Scraping channel: @NetNinja
   ... (scrapes 30 videos from Net Ninja channel)

✨ Batch Scraping Complete!

Results:
   ✅ Successful: 3/3
   ❌ Failed: 0/3

Total Videos Scraped: 90
Total Transcripts: 65 (72% success rate)
```

---

## 🔍 Advanced Usage Examples

### **Example 1: Find Short Tutorials**

```bash
# Scrape channel
npm run scrape channel "@Fireship" --max-videos 100

# Analyze
npm run analyze all

# Query database for short, high-value videos
sqlite3 data/youtube.db "
  SELECT v.title, v.duration, r.score
  FROM videos v
  JOIN relevance_scores r ON v.id = r.video_id
  WHERE v.duration < 600  -- Less than 10 minutes
  AND r.score >= 80
  ORDER BY r.score DESC
  LIMIT 10
"
```

### **Example 2: Compare Channel Quality**

```bash
# Scrape multiple channels
npm run scrape channels "@WordPress" "@WPBeginner" "@WPCrafter"

# Analyze all
npm run analyze all --interests "WordPress,PHP,Plugin Development"

# See channel statistics
npm run analyze stats
```

### **Example 3: Build Learning Path by Topic**

```bash
# Scrape React-focused channels
npm run scrape channels "@Fireship" "@NetNinja" "@TraversyMedia"

# Analyze with React interests
npm run analyze all --interests "React,Next.js,JavaScript,TypeScript"

# Export high-value React videos
npm run export markdown --output react-learning-path.md --min-score 85
```

---

## 💡 Key Features

### **Smart Features:**

1. **Auto-Detection:**
   - Handles any YouTube URL format
   - Auto-extracts channel ID
   - Supports channel handles (@username)

2. **Free Transcripts:**
   - No API quota used
   - Downloads captions directly
   - ~70-80% success rate

3. **Batch Processing:**
   - Scrape multiple channels
   - Analyze in parallel (5 concurrent)
   - Automatic rate limiting

4. **Intelligent Analysis:**
   - AI reads title + description + transcript
   - Scores based on YOUR interests
   - Identifies topics and prerequisites
   - Suggests watch order

5. **Flexible Export:**
   - JSON (for developers)
   - CSV (for spreadsheets)
   - Markdown (for reading)

---

## ⚡ Performance & Costs

### **Speed:**
```
Scraping 100 videos:     ~5 minutes
AI analysis (100 vids):  ~3-5 minutes (5 concurrent)
Total:                   ~10 minutes for complete workflow
```

### **Costs:**
```
YouTube API:    FREE (10,000 units/day)
Transcripts:    FREE (unlimited)
AI Analysis:    ~£0.30 per 100 videos

Example:
- Scrape 500 videos: FREE
- Analyze 500 videos: ~£1.50
- Total: £1.50 for complete analysis
```

---

## 🎓 Summary

**What You Provide:**
1. YouTube API key (free)
2. Claude API key (~£0.003 per video)
3. Your learning interests
4. Channel URLs to scrape

**What You Get:**
1. Complete video metadata
2. Full transcripts (when available)
3. AI relevance scores (0-100)
4. Learning recommendations
5. Personalised learning paths
6. Export in multiple formats

**How Long:**
- Setup: 5 minutes (one-time)
- Per 100 videos: ~10 minutes
- Cost: ~£0.30 per 100 videos

---

**Ready to try it? Start with QUICKSTART.md!** 🚀
