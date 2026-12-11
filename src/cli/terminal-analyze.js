#!/usr/bin/env node

/**
 * CLI: Analyse videos using Terminal Claude (claude -p) — no API key needed
 * Supabase backend. Multi-user: scores each registered user with their own interests.
 * Usage: node src/cli/terminal-analyze.js run [options]
 */

import { Command } from 'commander'
import chalk from 'chalk'
import dotenv from 'dotenv'
import { analyzeWithTerminalClaude } from '../ai/terminal-bridge.js'

dotenv.config()

const program = new Command()

program
  .name('terminal-analyze')
  .description('Analyse videos using Claude CLI (claude -p) — no API key needed')
  .version('1.0.0')

program
  .command('run [limit]')
  .description('Analyse unanalysed videos for all registered users using claude -p')
  .option('-b, --batch-size <number>', 'Videos per batch', '10')
  .action(async (limit, options) => {
    console.log(chalk.bold.blue('\n🤖 Terminal Claude Analysis\n'))

    try {
      // Multi-user mode — terminal-bridge loops through all users automatically
      await analyzeWithTerminalClaude([], [], {
        batchSize: parseInt(options.batchSize),
        limit: limit ? parseInt(limit) : undefined,
      })
    } catch (error) {
      console.error(chalk.red(`\n❌ Error: ${error.message}`))
      process.exit(1)
    }
  })

if (process.argv.length === 2) {
  program.help()
}

program.parse()
