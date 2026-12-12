#!/usr/bin/env node

/**
 * CLI: Analyze Videos with AI
 * Usage: node src/cli/analyze.js [options]
 */

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import Table from 'cli-table3';
import dotenv from 'dotenv';
import { getUnscoredVideoIds, getTopScores, getScoresByRange, getOverviewStats } from '../database/queries.js';
import { analyzeMultipleVideos, getUserInterests } from '../ai/relevance.js';
import { formatDuration, formatViews } from '../scraper/youtube-api.js';

dotenv.config();

const program = new Command();

program
  .name('analyze')
  .description('Analyze videos with AI for relevance scoring')
  .version('1.0.0');

program
  .command('all')
  .description('Analyze all unanalyzed videos')
  .option('-i, --interests <topics>', 'Comma-separated interests', getUserInterests().join(','))
  .option('-c, --concurrency <number>', 'Concurrent API calls', '5')
  .action(async (options) => {
    console.log(chalk.bold.blue('\n🤖 AI Video Analysis\n'));

    if (!process.env.ANTHROPIC_API_KEY) {
      console.error(chalk.red('❌ Error: ANTHROPIC_API_KEY not set in .env file'));
      process.exit(1);
    }

    const spinner = ora('Checking database...').start();

    try {
      const videoIds = await getUnscoredVideoIds(null);

      if (videoIds.length === 0) {
        spinner.info('No unanalyzed videos found');
        console.log(chalk.yellow('\n💡 Tip: Run scraping first (npm run scrape channel "<url>")'));
        process.exit(0);
      }

      spinner.succeed(`Found ${videoIds.length} unanalyzed videos`);

      // Parse interests
      const interests = options.interests.split(',').map(i => i.trim()).filter(Boolean);

      // Analyze videos (scores are written to Supabase)
      await analyzeMultipleVideos(
        videoIds,
        interests,
        { concurrency: parseInt(options.concurrency) }
      );

      console.log(chalk.green.bold('\n✨ Analysis Complete!\n'));

    } catch (error) {
      spinner.fail('Analysis failed');
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('video <video-id>')
  .description('Analyze a specific video')
  .option('-i, --interests <topics>', 'Comma-separated interests', getUserInterests().join(','))
  .action(async (videoId, options) => {
    console.log(chalk.bold.blue('\n🤖 Analyzing Video\n'));

    if (!process.env.ANTHROPIC_API_KEY) {
      console.error(chalk.red('❌ Error: ANTHROPIC_API_KEY not set in .env file'));
      process.exit(1);
    }

    try {
      const interests = options.interests.split(',').map(i => i.trim()).filter(Boolean);

      const { analyzeVideoRelevance } = await import('../ai/relevance.js');
      const result = await analyzeVideoRelevance(videoId, interests);

      console.log(chalk.green('\n✅ Analysis complete!\n'));
      console.log(chalk.cyan('Results:'));
      console.log(`   Score: ${result.score}/100`);
      console.log(`   Level: ${result.estimated_learning_value}`);
      console.log(`   Priority: ${result.watch_priority}`);
      console.log(`   Topics: ${result.key_topics.join(', ')}`);
      console.log(`\n   Reasoning: ${result.reasoning}`);

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('top [limit]')
  .description('Show top-rated videos')
  .option('-m, --min-score <number>', 'Minimum relevance score', '0')
  .action(async (limit = '20', options) => {
    try {
      const minScore = parseInt(options.minScore);

      const rows = (await getTopScores(parseInt(limit))).filter(r => r.score >= minScore);

      if (rows.length === 0) {
        console.log(chalk.yellow('\n⚠️  No analyzed videos found'));
        process.exit(0);
      }

      console.log(chalk.bold.blue(`\n🏆 Top ${rows.length} Videos (Score ≥ ${minScore})\n`));

      const table = new Table({
        head: ['Score', 'Title', 'Channel', 'Duration', 'Views', 'Level'],
        colWidths: [8, 40, 20, 10, 12, 15],
        style: { head: ['cyan'] }
      });

      rows.forEach(r => {
        const v = r.videos || {};
        const title = v.title || '';
        const channelName = v.channels?.name || 'Unknown';
        const scoreColor = r.score >= 80 ? 'green' : r.score >= 60 ? 'yellow' : 'white';
        table.push([
          chalk[scoreColor](r.score),
          title.substring(0, 37) + (title.length > 37 ? '...' : ''),
          channelName.substring(0, 17) + (channelName.length > 17 ? '...' : ''),
          formatDuration(v.duration),
          formatViews(v.views),
          r.estimated_learning_value
        ]);
      });

      console.log(table.toString());

      console.log(chalk.gray(`\n💡 Use "npm run export markdown" to export detailed results\n`));

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('stats')
  .description('Show analysis statistics')
  .action(async () => {
    try {
      const rows = await getScoresByRange(0, 100);
      const scores = rows.map(r => r.score);
      const total = scores.length;
      const avg = total ? scores.reduce((a, b) => a + b, 0) / total : null;
      const max = total ? Math.max(...scores) : 0;
      const min = total ? Math.min(...scores) : 0;
      const high = scores.filter(s => s >= 80).length;
      const medium = scores.filter(s => s >= 60 && s < 80).length;
      const low = scores.filter(s => s < 60).length;

      console.log(chalk.bold.blue('\n📊 Analysis Statistics\n'));
      console.log(chalk.cyan('Scores:'));
      console.log(`   Total analyzed: ${total}`);
      console.log(`   Average score: ${avg != null ? avg.toFixed(1) : 'N/A'}/100`);
      console.log(`   Range: ${min}-${max}`);
      console.log(chalk.green(`   High relevance (≥80): ${high}`));
      console.log(chalk.yellow(`   Medium relevance (60-79): ${medium}`));
      console.log(chalk.gray(`   Low relevance (<60): ${low}`));

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

if (process.argv.length === 2) {
  program.help();
}

program.parse();
