/**
 * Automated Pipeline CLI
 * Zero-interaction pipeline: auto-detect work context → scrape channels →
 * fetch missing transcripts → AI analyse — all in one command.
 *
 * Usage: node src/cli/pipeline.js run [options]
 * Or:    npm run pipeline
 */

import { program } from 'commander'
import { detectWorkContext } from '../ai/work-context-detector.js'
import { scrapeChannel } from '../scraper/channel-scraper.js'
import { batchGetTranscripts } from '../scraper/transcript.js'
import { analyzeWithTerminalClaude } from '../ai/terminal-bridge.js'
import {
  getAllChannels,
  getSettingValue,
  setSettingValue,
  getUnanalysedVideoIds,
  upsertTranscript,
} from '../database/queries.js'
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
dotenv.config()

function getSupabaseDirect() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } }
  )
}

const YT_API = 'https://www.googleapis.com/youtube/v3'

/**
 * Curated list of AI-focused YouTube channels to always track.
 * These are seeded directly — no keyword search needed.
 * Channel handles are resolved via the YouTube API on first run.
 */
const AI_CHANNEL_SEEDS = [
  // Claude Code / Anthropic
  '@anthropic-ai',
  '@IndyDevDan',           // Claude Code, MCP, AI agents
  '@ColeMedin',            // AI agents, Claude, LangGraph
  '@DavidOndrej',          // Claude Code, AI coding
  'UCoy6cTJ7Tg0dqS-DI-_REsA', // Chase AI — Claude Code, AI coding tutorials
  'UC2ojq-nuP8ceeHqiroeKhBA', // Nate Herk | AI Automation
  'UCfQNB91qRP_5ILeu_S_bSkg', // Alex Finn — AI tools and automation
  'UC6-EGajbNF0DPD9AJ8oQC1A', // Matt Maher — AI content
  'UCiHVTkJtWSdc9N3h0nUGWLg', // n8n — official workflow automation channel
  'UCuE6iwZKgGz8s6kznBRI9LQ', // Developers Digest
  'UC_RovKmk0OCbuZjA8f08opw', // Futurepedia — AI tools directory & news
  // AI Agents & LLM Apps
  '@LiamOttley',           // AI agents, AI SaaS
  '@aiJasonZ',             // AI tools, agents
  '@redhazmatt',           // Sam Witteveen — LLM, LangChain, AI agents
  '@AllAboutAI',           // AI tools and news
  '@MattVidPro',           // AI tools
  '@MervinPraison',        // AI agents, CrewAI
  // AI News & Explainers
  '@aiexplained-official', // LLM explainers
  '@MattWolfe',            // AI news and tools roundups
  '@TwoMinutePapers',      // AI research papers
  '@AndrejKarpathy',       // AI/ML deep dives, LLM internals
  // Networking & AI
  '@NetworkChuck',         // Networking + AI projects
  // Building with AI
  '@DaveEbbelaar',         // AI coding, Python
  '@TechWithTim',          // AI/ML tutorials
  '@NicholasRenotte',      // AI/ML projects
  '@Fireship',             // Web dev + AI tools (short sharp content)
]

/**
 * Ensure all seeded AI channels exist in the DB.
 * Resolves handles via YouTube API and upserts to Supabase.
 */
async function discoverChannelsFromInterests(interests, minSubscribers = 1000) {
  const apiKey = process.env.YOUTUBE_API_KEY
  if (!apiKey) { console.warn('   ⚠️  YOUTUBE_API_KEY not set — skipping discovery'); return 0 }

  const supabase = getSupabaseDirect()
  const { data: existing } = await supabase.from('channels').select('id')
  const existingIds = new Set((existing || []).map(c => c.id))

  let added = 0

  for (const handle of AI_CHANNEL_SEEDS) {
    try {
      const isChannelId = handle.startsWith('UC') && !handle.startsWith('@')
      const cleanHandle = handle.replace('@', '')
      const param = isChannelId ? `id=${cleanHandle}` : `forHandle=${cleanHandle}`
      const url = `${YT_API}/channels?part=snippet,statistics,contentDetails&${param}&key=${apiKey}`
      const res = await fetch(url)
      if (!res.ok) continue
      const data = await res.json()
      const ch = data.items?.[0]
      if (!ch) continue
      if (existingIds.has(ch.id)) continue

      const subs = parseInt(ch.statistics?.subscriberCount || '0')

      await supabase.from('channels').upsert({
        id: ch.id,
        name: ch.snippet.title,
        url: `https://www.youtube.com/channel/${ch.id}`,
        thumbnail_url: ch.snippet.thumbnails?.high?.url || ch.snippet.thumbnails?.default?.url || '',
        subscriber_count: subs,
        video_count: parseInt(ch.statistics?.videoCount || '0'),
      }, { onConflict: 'id' })

      existingIds.add(ch.id)
      added++
      console.log(`   ✅ Added: ${ch.snippet.title} (${subs.toLocaleString()} subs)`)

      await new Promise(r => setTimeout(r, 300))
    } catch (e) {
      console.warn(`   ⚠️  Seed error for "${handle}": ${e.message}`)
    }
  }

  return added
}

program
  .name('pipeline')
  .description('Fully automated pipeline: work context → scrape → transcripts → analyse')

program
  .command('run')
  .description('Run the full automated pipeline')
  .option('--max-videos <number>', 'Max videos to scrape per channel', '50')
  .option('--batch-size <number>', 'AI analysis batch size (videos per prompt)', '10')
  .option('--skip-scrape', 'Skip channel scraping (transcripts + analyse only)')
  .option('--skip-transcripts', 'Skip transcript backfill')
  .option('--skip-analyze', 'Skip AI analysis')
  .option('--work-context <text>', 'Override auto-detected work context')
  .option('--force-reanalyze', 'Delete existing AI scores and re-score all videos with current interests')
  .option('--new-only', 'Only process videos not already in DB (incremental update)')
  .action(async (options) => {
    const maxVideos = parseInt(options.maxVideos) || 50
    const batchSize = parseInt(options.batchSize) || 10
    const newOnly = !!options.newOnly

    let totalScraped = 0
    let totalTranscripts = 0
    let totalAnalysed = 0

    console.log('\n╔══════════════════════════════════════════════════════╗')
    console.log('║        YouTube Intelligent Scraper — Pipeline        ║')
    console.log('╚══════════════════════════════════════════════════════╝\n')

    // ─── Step 1: Detect work context ────────────────────────────────────────
    let workContext = options.workContext || ''

    if (!workContext) {
      console.log('🔍 Detecting work context from local projects...')
      try {
        workContext = await detectWorkContext()
        const projectCount = (workContext.match(/^\[[\w-]+\]/gm) || []).length
        console.log(`PIPELINE:context:${projectCount}`)
        console.log(`   ✅ Detected ${projectCount} project(s)`)

        // Persist to DB so web UI reflects the detected context
        await setSettingValue('work_context', workContext.slice(0, 2000))
      } catch (e) {
        console.warn(`   ⚠️  Context detection failed: ${e.message}`)
        workContext = ''
        console.log(`PIPELINE:context:0`)
      }
    } else {
      console.log(`   ℹ️  Using provided work context`)
      console.log(`PIPELINE:context:0`)
    }

    // ─── Step 0: Auto-discover channels from interests ───────────────────────
    {
      console.log(`\nPIPELINE:stage:discover`)
      console.log('─'.repeat(56))
      console.log('🔎 Auto-discovering channels from interests...')

      const stored = await getSettingValue('interests')
      const interests = stored
        ? JSON.parse(stored)
        : ['WordPress plugin development', 'React and Next.js', 'WooCommerce', 'JavaScript tutorials']

      console.log(`   Interests: ${interests.slice(0, 5).join(', ')}`)
      const discovered = await discoverChannelsFromInterests(interests)
      console.log(`   ${discovered > 0 ? `✅ ${discovered} new channel(s) added` : '✅ No new channels found'}`)
    }

    // ─── Step 2: Scrape channels ─────────────────────────────────────────────
    if (!options.skipScrape) {
      console.log(`\nPIPELINE:stage:scrape`)
      console.log('─'.repeat(56))

      const channels = await getAllChannels()

      if (channels.length === 0) {
        console.log('⚠️  No channels configured. Add channels first via:')
        console.log('   npm run scrape channel <URL>')
        console.log('   Or use the web dashboard → Channels → Add Channel')
      } else {
        console.log(`📡 Scraping ${channels.length} channel(s)...\n`)

        for (let i = 0; i < channels.length; i++) {
          const channel = channels[i]
          const displayName = channel.name || channel.url
          console.log(`PIPELINE:channel:${displayName}`)
          console.log(`\n[${i + 1}/${channels.length}] ${displayName}`)

          try {
            const result = await scrapeChannel(channel.url, {
              maxVideos,
              includeTranscripts: true,
              newOnly,
            })
            totalScraped += result.videos?.length || 0
            totalTranscripts += result.transcripts?.filter(r => r.transcript)?.length || 0
          } catch (e) {
            console.error(`   ❌ Failed: ${e.message}`)
          }

          // Rate-limit between channels
          if (i < channels.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 2000))
          }
        }
      }
    } else {
      console.log('\n⏭️  Skipping channel scraping (--skip-scrape)')
    }

    // ─── Step 3: Transcript backfill ─────────────────────────────────────────
    if (!options.skipTranscripts) {
      console.log(`\nPIPELINE:stage:transcripts`)
      console.log('─'.repeat(56))

      const supabase = getSupabaseDirect()
      const { data: allVideos } = await supabase.from('videos').select('id')
      const { data: allTranscripts } = await supabase.from('transcripts').select('video_id')
      const transcriptedSet = new Set((allTranscripts || []).map(r => r.video_id))
      const missing = (allVideos || []).map(r => r.id).filter(id => !transcriptedSet.has(id))

      if (missing.length === 0) {
        console.log('✅ All videos already have transcripts')
      } else {
        console.log(`📝 Fetching ${missing.length} missing transcript(s)...\n`)

        const results = await batchGetTranscripts(missing, (current, total) => {
          process.stdout.write(`\r   Progress: ${current}/${total}`)
        })
        console.log()

        let saved = 0
        for (const { videoId, transcript } of results) {
          if (transcript) {
            await upsertTranscript({
              video_id: videoId,
              full_text: transcript.fullText,
              language: transcript.language,
              word_count: transcript.wordCount,
              is_auto_generated: transcript.isAutoGenerated,
            })
            console.log(`   ✅ ${videoId} — ${transcript.wordCount} words (${transcript.isAutoGenerated ? 'auto' : 'manual'})`)
            saved++
          }
        }

        totalTranscripts += saved
        console.log(`\n   ✅ ${saved}/${missing.length} transcripts fetched`)
      }
    } else {
      console.log('\n⏭️  Skipping transcript backfill (--skip-transcripts)')
    }

    // ─── Step 4: AI Analysis ─────────────────────────────────────────────────
    if (options.forceReanalyze) {
      const supabase = getSupabaseDirect()
      const { count } = await supabase
        .from('relevance_scores')
        .select('id', { count: 'exact', head: true })
      if ((count || 0) > 0) {
        await supabase.from('relevance_scores').delete().neq('id', 0)
        console.log(`\n🗑️  Cleared ${count} existing scores for re-analysis with updated interests`)
      }
    }

    if (!options.skipAnalyze) {
      console.log(`\nPIPELINE:stage:analyze`)
      console.log('─'.repeat(56))

      const unanalyzed = await getUnanalysedVideoIds()

      if (unanalyzed.length === 0) {
        console.log('✅ All videos already analysed')
      } else {
        // Load interests from DB (or use defaults)
        const stored = await getSettingValue('interests')
        const interests = stored
          ? JSON.parse(stored)
          : ['WordPress', 'React', 'JavaScript', 'Node.js', 'Next.js']

        console.log(`🤖 Analysing ${unanalyzed.length} video(s) with AI...`)
        if (workContext) {
          console.log(`   Using work context (${workContext.length} chars)`)
        }

        await analyzeWithTerminalClaude(unanalyzed, interests, {
          batchSize,
          workContext,
        })

        totalAnalysed = unanalyzed.length
      }
    } else {
      console.log('\n⏭️  Skipping AI analysis (--skip-analyze)')
    }

    // Step 5: No purge — low-scoring videos are kept in DB and filtered in the UI

    // ─── Save pipeline run record ────────────────────────────────────────────
    const summary = JSON.stringify({ scraped: totalScraped, transcripts: totalTranscripts, analysed: totalAnalysed })
    await setSettingValue('pipeline_last_run', new Date().toISOString())
    await setSettingValue('pipeline_last_summary', summary)

    // ─── Final summary ───────────────────────────────────────────────────────
    console.log(`\nPIPELINE:summary:${totalScraped},${totalTranscripts},${totalAnalysed}`)
    console.log('\n╔══════════════════════════════════════════════════════╗')
    console.log(`║  ✅ Pipeline complete                                 ║`)
    console.log(`║     Scraped:     ${String(totalScraped).padEnd(36)}║`)
    console.log(`║     Transcripts: ${String(totalTranscripts).padEnd(36)}║`)
    console.log(`║     Analysed:    ${String(totalAnalysed).padEnd(36)}║`)
    console.log('╚══════════════════════════════════════════════════════╝\n')

    process.exit(0)
  })

program
  .command('watch')
  .description('Daemon mode: check for new videos on a schedule')
  .option('--interval <hours>', 'Check interval in hours', '4')
  .option('--batch-size <number>', 'AI analysis batch size', '10')
  .action(async (options) => {
    const intervalHours = parseFloat(options.interval) || 4
    const intervalMs = intervalHours * 60 * 60 * 1000
    const batchSize = parseInt(options.batchSize) || 10

    console.log('\n╔══════════════════════════════════════════════════════╗')
    console.log('║     YouTube Intelligent Scraper — Watch Mode         ║')
    console.log('╚══════════════════════════════════════════════════════╝')
    console.log(`\n⏱️  Checking every ${intervalHours}h for new videos\n`)

    const runCycle = async () => {
      const now = new Date().toISOString()
      console.log(`\n[${now}] Running incremental update...`)

      // Auto-discover new channels based on interests
      const stored = await getSettingValue('interests')
      const interests = stored
        ? JSON.parse(stored)
        : ['WordPress plugin development', 'React and Next.js', 'WooCommerce', 'JavaScript tutorials']
      const discovered = await discoverChannelsFromInterests(interests)
      if (discovered > 0) console.log(`   📡 Discovered ${discovered} new channel(s)`)

      const channels = await getAllChannels()

      if (channels.length === 0) {
        console.log('⚠️  No channels configured')
        return
      }

      let newVideos = 0
      let newTranscripts = 0

      for (const channel of channels) {
        const displayName = channel.name || channel.url
        try {
          const result = await scrapeChannel(channel.url, {
            maxVideos: 10,
            includeTranscripts: true,
            newOnly: true,
          })
          const count = result.videos?.length || 0
          if (count > 0) {
            console.log(`   📬 ${displayName}: ${count} new video(s)`)
            newVideos += count
            newTranscripts += result.transcripts?.filter(r => r.transcript)?.length || 0
          }
        } catch (e) {
          console.error(`   ❌ ${displayName}: ${e.message}`)
        }
      }

      // Transcript backfill for any newly added videos
      if (newVideos > 0) {
        const supabase = getSupabaseDirect()
        const { data: allVideos } = await supabase.from('videos').select('id')
        const { data: allTranscripts } = await supabase.from('transcripts').select('video_id')
        const transcriptedSet = new Set((allTranscripts || []).map(r => r.video_id))
        const missing = (allVideos || []).map(r => r.id).filter(id => !transcriptedSet.has(id))

        if (missing.length > 0) {
          console.log(`\n📝 Fetching ${missing.length} missing transcript(s)...`)
          const results = await batchGetTranscripts(missing, (cur, tot) => {
            process.stdout.write(`\r   Progress: ${cur}/${tot}`)
          })
          console.log()

          for (const { videoId, transcript } of results) {
            if (transcript) {
              await upsertTranscript({
                video_id: videoId,
                full_text: transcript.fullText,
                language: transcript.language,
                word_count: transcript.wordCount,
                is_auto_generated: transcript.isAutoGenerated,
              })
              newTranscripts++
            }
          }
        }

        // AI analyse new videos
        const unanalyzed = await getUnanalysedVideoIds()

        if (unanalyzed.length > 0) {
          console.log(`\n🤖 Analysing ${unanalyzed.length} new video(s)...`)
          const stored = await getSettingValue('interests')
          const interests = stored
            ? JSON.parse(stored)
            : ['Claude API', 'Next.js', 'Supabase']
          const workContext = (await getSettingValue('work_context')) || ''
          await analyzeWithTerminalClaude(unanalyzed, interests, { batchSize, workContext })
        }

        console.log(`\n✅ Cycle complete — ${newVideos} new · ${newTranscripts} transcripts`)
      } else {
        console.log('   ✅ No new videos found')
      }
    }

    // Run immediately, then on interval
    await runCycle()
    setInterval(runCycle, intervalMs)
  })

program.parse(process.argv)
