#!/usr/bin/env node

/**
 * CLI: Scrape YouTube Channels
 * Usage: node src/cli/scrape.js <channel-url-or-id> [options]
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import dotenv from 'dotenv';
import { scrapeChannel, scrapeMultipleChannels, getScrapingStats } from '../scraper/channel-scraper.js';
import { initializeDatabase, getDatabase } from '../database/migrations.js';

dotenv.config();

const program = new Command();

program
  .name('scrape')
  .description('Scrape YouTube channels and store video data')
  .version('1.0.0');

program
  .command('channel <url-or-id>')
  .description('Scrape a single YouTube channel')
  .option('-m, --max-videos <number>', 'Maximum number of videos to scrape', '50')
  .option('-t, --no-transcripts', 'Skip downloading transcripts')
  .action(async (urlOrId, options) => {
    console.log(chalk.bold.blue('\n🚀 YouTube Intelligent Scraper\n'));

    // Check API key
    if (!process.env.YOUTUBE_API_KEY) {
      console.error(chalk.red('❌ Error: YOUTUBE_API_KEY not set in .env file'));
      process.exit(1);
    }

    const spinner = ora('Initializing database...').start();

    try {
      // Initialize database
      await initializeDatabase();
      spinner.succeed('Database ready');

      // Scrape channel
      const result = await scrapeChannel(urlOrId, {
        maxVideos: parseInt(options.maxVideos),
        includeTranscripts: options.transcripts
      });

      console.log(chalk.green.bold('\n✨ Scraping Complete!\n'));
      console.log(chalk.cyan('Summary:'));
      console.log(`   Channel: ${result.channel.name}`);
      console.log(`   Videos scraped: ${result.videos.length}`);
      console.log(`   Transcripts: ${result.transcripts.filter(t => t.transcript).length}`);
      console.log(`   Database: ./data/youtube.db`);

    } catch (error) {
      spinner.fail('Scraping failed');
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('channels <urls...>')
  .description('Scrape multiple YouTube channels')
  .option('-m, --max-videos <number>', 'Maximum videos per channel', '50')
  .option('-t, --no-transcripts', 'Skip downloading transcripts')
  .action(async (urls, options) => {
    console.log(chalk.bold.blue('\n🚀 YouTube Intelligent Scraper - Batch Mode\n'));

    if (!process.env.YOUTUBE_API_KEY) {
      console.error(chalk.red('❌ Error: YOUTUBE_API_KEY not set in .env file'));
      process.exit(1);
    }

    const spinner = ora('Initializing database...').start();

    try {
      await initializeDatabase();
      spinner.succeed('Database ready');

      const results = await scrapeMultipleChannels(urls, {
        maxVideos: parseInt(options.maxVideos),
        includeTranscripts: options.transcripts
      });

      console.log(chalk.green.bold('\n✨ Batch Scraping Complete!\n'));
      console.log(chalk.cyan('Results:'));

      const successful = results.filter(r => r.success);
      const failed = results.filter(r => !r.success);

      console.log(`   ✅ Successful: ${successful.length}/${results.length}`);
      console.log(`   ❌ Failed: ${failed.length}/${results.length}`);

      if (failed.length > 0) {
        console.log(chalk.yellow('\n⚠️  Failed channels:'));
        failed.forEach(r => {
          console.log(`   - ${r.channel}: ${r.error}`);
        });
      }

    } catch (error) {
      spinner.fail('Batch scraping failed');
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('transcripts [limit]')
  .description('Fetch missing transcripts for videos already in the database')
  .option('-b, --batch-size <number>', 'Concurrent fetches per batch', '3')
  .action(async (limit, options) => {
    console.log(chalk.bold.blue('\n📝 Fetching Missing Transcripts\n'));

    try {
      const db = getDatabase();
      const query = limit
        ? db.prepare(`
            SELECT v.id FROM videos v
            LEFT JOIN transcripts t ON v.id = t.video_id
            WHERE t.id IS NULL LIMIT ?
          `).all(parseInt(limit))
        : db.prepare(`
            SELECT v.id FROM videos v
            LEFT JOIN transcripts t ON v.id = t.video_id
            WHERE t.id IS NULL
          `).all();

      if (query.length === 0) {
        console.log(chalk.green('✅ All videos already have transcripts.'));
        db.close();
        process.exit(0);
      }

      console.log(chalk.cyan(`Found ${query.length} videos without transcripts\n`));

      const { batchGetTranscripts } = await import('../scraper/transcript.js');
      const { transcriptQueries } = await import('../database/queries.js');

      let saved = 0;
      let missing = 0;

      const results = await batchGetTranscripts(
        query.map(v => v.id),
        (current, total) => {
          process.stdout.write(`\r   Progress: ${current}/${total}`);
        }
      );
      console.log(); // newline after progress

      const insertTranscript = transcriptQueries.insert(db);
      const saveStmt = db.transaction((rows) => {
        for (const { videoId, transcript } of rows) {
          if (transcript) {
            insertTranscript.run(
              videoId,
              transcript.fullText,
              transcript.language,
              transcript.wordCount,
              transcript.isAutoGenerated ? 1 : 0
            );
            saved++;
            console.log(`   ✅ ${videoId} — ${transcript.wordCount} words (${transcript.isAutoGenerated ? 'auto' : 'manual'})`);
          } else {
            missing++;
          }
        }
      });
      saveStmt(results);

      console.log(chalk.green.bold(`\n✨ Done — ${saved} transcripts fetched, ${missing} unavailable`));
      db.close();
    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('stats')
  .description('Show scraping statistics')
  .action(() => {
    try {
      const db = getDatabase();
      const stats = getScrapingStats(db);

      console.log(chalk.bold.blue('\n📊 Scraping Statistics\n'));
      console.log(chalk.cyan('Database Contents:'));
      console.log(`   Channels: ${stats.total_channels}`);
      console.log(`   Videos: ${stats.total_videos}`);
      console.log(`   Transcripts: ${stats.total_transcripts} (${stats.transcript_coverage} coverage)`);
      console.log(`   Total duration: ${stats.total_duration_formatted}`);

      if (stats.last_scrape_time) {
        const lastScrape = new Date(stats.last_scrape_time);
        console.log(`   Last scraped: ${lastScrape.toLocaleString()}`);
      }

      db.close();
    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('init')
  .description('Initialize database (create tables)')
  .action(async () => {
    console.log(chalk.bold.blue('\n🗄️  Initializing Database\n'));

    try {
      await initializeDatabase();
      console.log(chalk.green('\n✅ Database initialized successfully!'));
      console.log('   Location: ./data/youtube.db\n');
    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

// Show help if no command provided
if (process.argv.length === 2) {
  program.help();
}

program.parse();
