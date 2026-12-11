#!/usr/bin/env node
/**
 * AI Pulse CLI
 * Usage:
 *   node src/cli/pulse.js fetch       — run all source fetchers
 *   node src/cli/pulse.js match       — run YouTube matcher
 *   node src/cli/pulse.js run         — fetch + match
 */

import dotenv from 'dotenv'
import { fileURLToPath } from 'url'
import path from 'path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.join(__dirname, '../../.env') })

const command = process.argv[2] || 'run'

async function main() {
  if (command === 'fetch' || command === 'run') {
    const { runPulseFetch } = await import('../scraper/pulse-fetcher.js')
    console.log('[pulse] Running source fetchers...')
    const result = await runPulseFetch()
    console.log(`[pulse] Fetched ${result.fetched} new updates`)
    if (result.errors.length) {
      console.warn(`[pulse] Errors: ${result.errors.join(' | ')}`)
    }
  }

  if (command === 'match' || command === 'run') {
    const { runPulseMatcher } = await import('../scraper/pulse-matcher.js')
    console.log('[pulse] Running YouTube matcher...')
    const result = await runPulseMatcher()
    console.log(`[pulse] Matched ${result.matched} videos`)
    if (result.errors.length) {
      console.warn(`[pulse] Errors: ${result.errors.join(' | ')}`)
    }
  }

  if (!['fetch', 'match', 'run'].includes(command)) {
    console.error('Usage: node src/cli/pulse.js [fetch|match|run]')
    process.exit(1)
  }
}

main().catch(err => {
  console.error('[pulse] Fatal:', err.message)
  process.exit(1)
})
