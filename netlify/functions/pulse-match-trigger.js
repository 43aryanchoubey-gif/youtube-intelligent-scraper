/**
 * Netlify HTTP function — manually trigger the pulse YouTube matcher
 * Call via POST /.netlify/functions/pulse-match-trigger
 * Used by the /ai-pulse page "Refresh" button to find videos on demand
 */

import { runPulseMatcher } from '../../src/scraper/pulse-matcher.js'

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' }
  }

  try {
    const result = await runPulseMatcher()
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
