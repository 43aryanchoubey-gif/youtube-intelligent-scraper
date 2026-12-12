# API Keys Setup Guide

## 🎯 YouTube Data API v3 Key (FREE)

### Step-by-Step Instructions:

1. **Go to Google Cloud Console**
   - Visit: https://console.cloud.google.com/

2. **Create or Select a Project**
   - Click "Select a project" at the top
   - Click "NEW PROJECT"
   - Name it: "YouTube Scraper" (or any name)
   - Click "CREATE"
   - Wait ~10 seconds for project to be created

3. **Enable YouTube Data API v3**
   - In the search bar at top, type: "YouTube Data API v3"
   - Click on "YouTube Data API v3"
   - Click the blue "ENABLE" button
   - Wait for it to enable (~5 seconds)

4. **Create API Credentials**
   - Click "CREATE CREDENTIALS" (top right)
   - Select "API key"
   - Your API key will appear! (looks like: AIzaSyXXXXXXXXXXXXXXXXXXXXXXXX)
   - Click "COPY" to copy it
   - **SAVE THIS KEY** - you'll need it in a moment

5. **Restrict the API Key (Optional but Recommended)**
   - Click "EDIT API KEY"
   - Under "API restrictions":
     - Select "Restrict key"
     - Check only "YouTube Data API v3"
   - Click "SAVE"

✅ **Done! You now have your YouTube API Key**

**Quota:** 10,000 units/day (FREE)
**Cost:** $0
**Limit:** ~500 videos per day

---

## 🤖 Claude API Key (Anthropic)

### Step-by-Step Instructions:

1. **Go to Anthropic Console**
   - Visit: https://console.anthropic.com/

2. **Sign Up / Log In**
   - Create account if you don't have one
   - Or log in with existing account

3. **Add Payment Method (Required)**
   - Click your profile icon (top right)
   - Go to "Billing"
   - Add a credit/debit card
   - Note: You won't be charged unless you use the API
   - Set a spending limit (e.g., £10/month) to control costs

4. **Create API Key**
   - Click "API Keys" in the left sidebar
   - Click "Create Key"
   - Name it: "YouTube Scraper"
   - Click "Create"
   - Your API key will appear! (looks like: sk-ant-XXXXXXXXXXXXXXXXXXXXXXXX)
   - **COPY AND SAVE THIS KEY IMMEDIATELY**
   - ⚠️ You can only see it once!

✅ **Done! You now have your Claude API Key**

**Cost:** ~£0.003 per video analyzed
**Example:** 100 videos = ~£0.30

---

## 🔧 Configure Your .env File

Now let's add these keys to the scraper:

### 1. Navigate to the project:
```bash
cd youtube-intelligent-scraper
```

### 2. Create .env file from template:
```bash
cp .env.example .env
```

### 3. Edit the .env file:
```bash
nano .env
```

Or open it in any text editor.

### 4. Add your keys:

```bash
# YouTube Data API v3 Key (paste your key here)
YOUTUBE_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXX

# Anthropic Claude API Key (paste your key here)
ANTHROPIC_API_KEY=sk-ant-XXXXXXXXXXXXXXXXXXXXXXXX

# Supabase Configuration (get these from Supabase project settings > API)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Environment
NODE_ENV=development

# Your Learning Interests (customize these!)
USER_INTERESTS="WordPress plugin development,React and Next.js,WooCommerce,JavaScript tutorials"

# Scraper Settings
MAX_VIDEOS_PER_CHANNEL=50
CONCURRENT_ANALYSIS=5
```

### 5. Save the file:
- If using nano: Press `Ctrl+X`, then `Y`, then `Enter`
- If using text editor: Just save and close

---

## ✅ Verify Your Setup

### Test YouTube API Key:
```bash
npm run scrape channel "@Fireship" -- --max-videos 5
```

This will scrape just 5 videos to test if your YouTube API key works.

**Expected output:**
```
🚀 YouTube Intelligent Scraper

✅ Database ready

🔍 Scraping channel: @Fireship
   Max videos: 5

📺 Fetching channel details...
   ✅ Channel: Fireship
   📊 Subscribers: 3,200,000
   ...
```

If you see this, your YouTube API key works! ✅

### Test Claude API Key:
```bash
npm run analyze all
```

This will analyze the 5 videos you just scraped.

**Expected output:**
```
🤖 AI Video Analysis

✅ Found 5 unanalyzed videos

📦 Batch 1/1 (videos 1-5)
   🤖 Analyzing: Video title...
   ✅ Score: 85/100 | Level: intermediate
   ...
```

If you see this, your Claude API key works! ✅

---

## 🚨 Troubleshooting

### "API key not found"
- Make sure `.env` file exists in the project root
- Check that you named the keys exactly: `YOUTUBE_API_KEY` and `ANTHROPIC_API_KEY`
- No spaces before or after the `=` sign
- No quotes around the API keys

### "Quota exceeded" (YouTube)
- You've hit the daily limit (10,000 units)
- Wait 24 hours for quota to reset
- Or reduce `MAX_VIDEOS_PER_CHANNEL` in .env

### "Invalid API key" (Claude)
- Make sure you copied the full key (starts with `sk-ant-`)
- Check for extra spaces or line breaks
- Verify your billing is set up in Anthropic Console

### "Insufficient funds" (Claude)
- Add payment method in Anthropic Console
- Add at least £5 credit to your account

---

## 💰 Cost Estimates

### Free Tier Usage (YouTube API):
- Daily limit: 10,000 units
- ~500 videos per day (FREE)
- Transcripts: UNLIMITED (FREE - different method)

### Claude API Costs:
- Per video: ~£0.002-0.003
- 10 videos: ~£0.03
- 100 videos: ~£0.30
- 1000 videos: ~£3.00

**Recommendation:** Start with 10-20 videos to test everything!

---

## 🎓 You're Ready!

Once both API keys work, you can:

```bash
# Scrape a full channel
npm run scrape channel "@YourFavoriteChannel"

# Analyze with AI
npm run analyze all

# View results
npm run analyze top 10

# Export
npm run export markdown --output learning-path.md
```

---

## 🔒 Security Reminder

**NEVER commit your .env file to git!**

The `.gitignore` file already excludes it, but double-check:
```bash
cat .gitignore | grep .env
```

You should see:
```
.env
.env.local
.env.production
```

✅ Your API keys are safe!

---

**Need help? Check the error messages or ask for assistance!**
