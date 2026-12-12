#!/usr/bin/env node

/**
 * CLI: Export Results
 * Usage: node src/cli/export.js [format] [options]
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { getScoredVideos } from '../database/queries.js';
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
  .action(async (options) => {
    try {
      const minScore = parseInt(options.minScore);
      const rows = await getScoredVideos(minScore);

      const formattedVideos = rows.map(r => {
        const v = r.videos || {};
        return {
          id: v.id,
          title: v.title,
          description: v.description,
          url: v.url,
          duration: v.duration,
          views: v.views,
          upload_date: v.upload_date,
          channel_name: v.channels?.name || null,
          channel_url: v.channels?.url || null,
          score: r.score,
          key_topics: JSON.parse(r.key_topics || '[]'),
          estimated_learning_value: r.estimated_learning_value,
          watch_priority: r.watch_priority,
          prerequisites: JSON.parse(r.prerequisites || '[]'),
          key_takeaways: JSON.parse(r.key_takeaways || '[]'),
          reasoning: r.reasoning,
          transcript: v.transcripts?.[0]?.full_text || null,
          duration_formatted: formatDuration(v.duration),
        };
      });

      const output = {
        exported_at: new Date().toISOString(),
        total_videos: formattedVideos.length,
        min_score_filter: minScore,
        videos: formattedVideos
      };

      mkdirSync(dirname(options.output), { recursive: true });
      writeFileSync(options.output, JSON.stringify(output, null, 2));

      console.log(chalk.green(`\n✅ Exported ${formattedVideos.length} videos to ${options.output}\n`));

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
  .action(async (options) => {
    try {
      const minScore = parseInt(options.minScore);
      const rows = await getScoredVideos(minScore);

      // CSV header
      const csvLines = [
        'Title,Channel,Score,Duration,Views,Upload Date,Level,Topics,URL'
      ];

      // CSV rows
      rows.forEach(r => {
        const v = r.videos || {};
        const topics = JSON.parse(r.key_topics || '[]').join('; ');
        const duration = formatDuration(v.duration);
        const uploadDate = v.upload_date ? new Date(v.upload_date).toLocaleDateString() : '';

        // Escape commas in fields
        const title = `"${(v.title || '').replace(/"/g, '""')}"`;
        const channel = `"${(v.channels?.name || '').replace(/"/g, '""')}"`;

        csvLines.push(
          `${title},${channel},${r.score},${duration},${v.views},${uploadDate},${r.estimated_learning_value},"${topics}",${v.url}`
        );
      });

      mkdirSync(dirname(options.output), { recursive: true });
      writeFileSync(options.output, csvLines.join('\n'));

      console.log(chalk.green(`\n✅ Exported ${rows.length} videos to ${options.output}\n`));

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
  .action(async (options) => {
    try {
      const minScore = parseInt(options.minScore);
      const rows = await getScoredVideos(minScore);

      const lines = [
        '# YouTube Learning Recommendations',
        '',
        `**Generated:** ${new Date().toLocaleDateString()}`,
        `**Total Videos:** ${rows.length}`,
        `**Minimum Score:** ${minScore}/100`,
        '',
        '---',
        ''
      ];

      rows.forEach((r, idx) => {
        const v = r.videos || {};
        const topics = JSON.parse(r.key_topics || '[]').join(', ');
        const prerequisites = JSON.parse(r.prerequisites || '[]');
        const takeaways = JSON.parse(r.key_takeaways || '[]');

        lines.push(`## ${idx + 1}. ${v.title}`);
        lines.push('');
        lines.push(`**Score:** ${r.score}/100 | **Level:** ${r.estimated_learning_value} | **Priority:** ${r.watch_priority}`);
        lines.push(`**Channel:** ${v.channels?.name || 'Unknown'}`);
        lines.push(`**Duration:** ${formatDuration(v.duration)} | **Views:** ${(v.views || 0).toLocaleString()}`);
        lines.push(`**Upload Date:** ${v.upload_date ? new Date(v.upload_date).toLocaleDateString() : 'Unknown'}`);
        lines.push('');
        lines.push(`**Topics:** ${topics}`);
        lines.push('');
        lines.push(`**Why Watch:** ${r.reasoning}`);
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

      mkdirSync(dirname(options.output), { recursive: true });
      writeFileSync(options.output, lines.join('\n'));

      console.log(chalk.green(`\n✅ Exported ${rows.length} videos to ${options.output}\n`));

    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`));
      process.exit(1);
    }
  });

if (process.argv.length === 2) {
  program.help();
}

program.parse();
