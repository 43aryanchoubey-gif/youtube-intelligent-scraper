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
import { getDatabase } from '../database/migrations.js';
import { videoQueries, relevanceQueries } from '../database/queries.js';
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
      const db = getDatabase();

      // Get all videos without analysis
      const videos = db.prepare(`
        SELECT v.id
        FROM videos v
        LEFT JOIN relevance_scores r ON v.id = r.video_id
        WHERE r.id IS NULL
      `).all();

      if (videos.length === 0) {
        spinner.info('No unanalyzed videos found');
        console.log(chalk.yellow('\n💡 Tip: Run scraping first or use "analyze reanalyze" to re-analyze existing videos'));
        process.exit(0);
      }

      spinner.succeed(`Found ${videos.length} unanalyzed videos`);

      // Parse interests
      const interests = options.interests.split(',').map(i => i.trim()).filter(Boolean);

      // Analyze videos
      const results = await analyzeMultipleVideos(
        videos.map(v => v.id),
        interests,
        {
          concurrency: parseInt(options.concurrency),
          db
        }
      );

      db.close();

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
      const db = getDatabase();
      const interests = options.interests.split(',').map(i => i.trim()).filter(Boolean);

      const { analyzeVideoRelevance } = await import('../ai/relevance.js');
      const result = await analyzeVideoRelevance(videoId, interests, db);

      console.log(chalk.green('\n✅ Analysis complete!\n'));
      console.log(chalk.cyan('Results:'));
      console.log(`   Score: ${result.score}/100`);
      console.log(`   Level: ${result.estimated_learning_value}`);
      console.log(`   Priority: ${result.watch_priority}`);
      console.log(`   Topics: ${result.key_topics.join(', ')}`);
      console.log(`\n   Reasoning: ${result.reasoning}`);

      db.close();

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('top [limit]')
  .description('Show top-rated videos')
  .option('-m, --min-score <number>', 'Minimum relevance score', '0')
  .action((limit = '20', options) => {
    try {
      const db = getDatabase();
      const minScore = parseInt(options.minScore);

      const videos = db.prepare(`
        SELECT
          r.score,
          v.title,
          v.duration,
          v.views,
          v.url,
          c.name as channel_name,
          r.estimated_learning_value as level,
          r.key_topics
        FROM relevance_scores r
        JOIN videos v ON r.video_id = v.id
        JOIN channels c ON v.channel_id = c.id
        WHERE r.score >= ?
        ORDER BY r.score DESC
        LIMIT ?
      `).all(minScore, parseInt(limit));

      if (videos.length === 0) {
        console.log(chalk.yellow('\n⚠️  No analyzed videos found'));
        process.exit(0);
      }

      console.log(chalk.bold.blue(`\n🏆 Top ${videos.length} Videos (Score ≥ ${minScore})\n`));

      const table = new Table({
        head: ['Score', 'Title', 'Channel', 'Duration', 'Views', 'Level'],
        colWidths: [8, 40, 20, 10, 12, 15],
        style: { head: ['cyan'] }
      });

      videos.forEach(v => {
        const scoreColor = v.score >= 80 ? 'green' : v.score >= 60 ? 'yellow' : 'white';
        table.push([
          chalk[scoreColor](v.score),
          v.title.substring(0, 37) + (v.title.length > 37 ? '...' : ''),
          v.channel_name.substring(0, 17) + (v.channel_name.length > 17 ? '...' : ''),
          formatDuration(v.duration),
          formatViews(v.views),
          v.level
        ]);
      });

      console.log(table.toString());

      console.log(chalk.gray(`\n💡 Use "node src/cli/export.js" to export detailed results\n`));

      db.close();

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('stats')
  .description('Show analysis statistics')
  .action(() => {
    try {
      const db = getDatabase();

      const stats = db.prepare(`
        SELECT
          COUNT(*) as total_analyzed,
          AVG(score) as avg_score,
          MAX(score) as max_score,
          MIN(score) as min_score,
          SUM(CASE WHEN score >= 80 THEN 1 ELSE 0 END) as high_relevance,
          SUM(CASE WHEN score >= 60 AND score < 80 THEN 1 ELSE 0 END) as medium_relevance,
          SUM(CASE WHEN score < 60 THEN 1 ELSE 0 END) as low_relevance
        FROM relevance_scores
      `).get();

      console.log(chalk.bold.blue('\n📊 Analysis Statistics\n'));
      console.log(chalk.cyan('Scores:'));
      console.log(`   Total analyzed: ${stats.total_analyzed}`);
      console.log(`   Average score: ${stats.avg_score?.toFixed(1) || 'N/A'}/100`);
      console.log(`   Range: ${stats.min_score}-${stats.max_score}`);
      console.log(chalk.green(`   High relevance (≥80): ${stats.high_relevance}`));
      console.log(chalk.yellow(`   Medium relevance (60-79): ${stats.medium_relevance}`));
      console.log(chalk.gray(`   Low relevance (<60): ${stats.low_relevance}`));

      db.close();

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

if (process.argv.length === 2) {
  program.help();
}

program.parse();
