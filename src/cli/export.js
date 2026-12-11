#!/usr/bin/env node

/**
 * CLI: Export Results
 * Usage: node src/cli/export.js [format] [options]
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { writeFileSync } from 'fs';
import { getDatabase } from '../database/migrations.js';
import { formatDuration } from '../scraper/youtube-api.js';

const program = new Command();

program
  .name('export')
  .description('Export video recommendations to various formats')
  .version('1.0.0');

program
  .command('json')
  .description('Export to JSON file')
  .option('-o, --output <file>', 'Output file path', './exports/recommendations.json')
  .option('-m, --min-score <number>', 'Minimum relevance score', '0')
  .action((options) => {
    try {
      const db = getDatabase();
      const minScore = parseInt(options.minScore);

      const videos = db.prepare(`
        SELECT
          v.id,
          v.title,
          v.description,
          v.url,
          v.duration,
          v.views,
          v.upload_date,
          c.name as channel_name,
          c.url as channel_url,
          r.score,
          r.key_topics,
          r.estimated_learning_value,
          r.watch_priority,
          r.prerequisites,
          r.key_takeaways,
          r.reasoning,
          t.full_text as transcript
        FROM videos v
        JOIN channels c ON v.channel_id = c.id
        LEFT JOIN relevance_scores r ON v.id = r.video_id
        LEFT JOIN transcripts t ON v.id = t.video_id
        WHERE r.score >= ?
        ORDER BY r.score DESC
      `).all(minScore);

      // Parse JSON fields
      const formattedVideos = videos.map(v => ({
        ...v,
        key_topics: JSON.parse(v.key_topics || '[]'),
        prerequisites: JSON.parse(v.prerequisites || '[]'),
        key_takeaways: JSON.parse(v.key_takeaways || '[]'),
        duration_formatted: formatDuration(v.duration)
      }));

      const output = {
        exported_at: new Date().toISOString(),
        total_videos: formattedVideos.length,
        min_score_filter: minScore,
        videos: formattedVideos
      };

      writeFileSync(options.output, JSON.stringify(output, null, 2));

      console.log(chalk.green(`\n✅ Exported ${formattedVideos.length} videos to ${options.output}\n`));
      db.close();

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('csv')
  .description('Export to CSV file')
  .option('-o, --output <file>', 'Output file path', './exports/recommendations.csv')
  .option('-m, --min-score <number>', 'Minimum relevance score', '0')
  .action((options) => {
    try {
      const db = getDatabase();
      const minScore = parseInt(options.minScore);

      const videos = db.prepare(`
        SELECT
          v.title,
          c.name as channel,
          r.score,
          v.duration,
          v.views,
          v.upload_date,
          r.estimated_learning_value as level,
          r.key_topics,
          v.url
        FROM videos v
        JOIN channels c ON v.channel_id = c.id
        LEFT JOIN relevance_scores r ON v.id = r.video_id
        WHERE r.score >= ?
        ORDER BY r.score DESC
      `).all(minScore);

      // CSV header
      const csvLines = [
        'Title,Channel,Score,Duration,Views,Upload Date,Level,Topics,URL'
      ];

      // CSV rows
      videos.forEach(v => {
        const topics = JSON.parse(v.key_topics || '[]').join('; ');
        const duration = formatDuration(v.duration);
        const uploadDate = new Date(v.upload_date).toLocaleDateString();

        // Escape commas in fields
        const title = `"${v.title.replace(/"/g, '""')}"`;
        const channel = `"${v.channel.replace(/"/g, '""')}"`;

        csvLines.push(
          `${title},${channel},${v.score},${duration},${v.views},${uploadDate},${v.level},"${topics}",${v.url}`
        );
      });

      writeFileSync(options.output, csvLines.join('\n'));

      console.log(chalk.green(`\n✅ Exported ${videos.length} videos to ${options.output}\n`));
      db.close();

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

program
  .command('markdown')
  .description('Export to Markdown file')
  .option('-o, --output <file>', 'Output file path', './exports/recommendations.md')
  .option('-m, --min-score <number>', 'Minimum relevance score', '70')
  .action((options) => {
    try {
      const db = getDatabase();
      const minScore = parseInt(options.minScore);

      const videos = db.prepare(`
        SELECT
          v.title,
          v.description,
          v.url,
          v.duration,
          v.views,
          v.upload_date,
          c.name as channel_name,
          r.score,
          r.key_topics,
          r.estimated_learning_value,
          r.watch_priority,
          r.prerequisites,
          r.key_takeaways,
          r.reasoning
        FROM videos v
        JOIN channels c ON v.channel_id = c.id
        LEFT JOIN relevance_scores r ON v.id = r.video_id
        WHERE r.score >= ?
        ORDER BY r.score DESC
      `).all(minScore);

      const lines = [
        '# YouTube Learning Recommendations',
        '',
        `**Generated:** ${new Date().toLocaleDateString()}`,
        `**Total Videos:** ${videos.length}`,
        `**Minimum Score:** ${minScore}/100`,
        '',
        '---',
        ''
      ];

      videos.forEach((v, idx) => {
        const topics = JSON.parse(v.key_topics || '[]').join(', ');
        const prerequisites = JSON.parse(v.prerequisites || '[]');
        const takeaways = JSON.parse(v.key_takeaways || '[]');

        lines.push(`## ${idx + 1}. ${v.title}`);
        lines.push('');
        lines.push(`**Score:** ${v.score}/100 | **Level:** ${v.estimated_learning_value} | **Priority:** ${v.watch_priority}`);
        lines.push(`**Channel:** ${v.channel_name}`);
        lines.push(`**Duration:** ${formatDuration(v.duration)} | **Views:** ${v.views.toLocaleString()}`);
        lines.push(`**Upload Date:** ${new Date(v.upload_date).toLocaleDateString()}`);
        lines.push('');
        lines.push(`**Topics:** ${topics}`);
        lines.push('');
        lines.push(`**Why Watch:** ${v.reasoning}`);
        lines.push('');

        if (prerequisites.length > 0) {
          lines.push('**Prerequisites:**');
          prerequisites.forEach(p => lines.push(`- ${p}`));
          lines.push('');
        }

        if (takeaways.length > 0) {
          lines.push('**Key Takeaways:**');
          takeaways.forEach(t => lines.push(`- ${t}`));
          lines.push('');
        }

        lines.push(`🔗 [Watch Video](${v.url})`);
        lines.push('');
        lines.push('---');
        lines.push('');
      });

      writeFileSync(options.output, lines.join('\n'));

      console.log(chalk.green(`\n✅ Exported ${videos.length} videos to ${options.output}\n`));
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
