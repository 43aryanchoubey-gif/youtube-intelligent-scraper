/**
 * Netlify HTTP function — manually trigger a pulse fetch
 * Call via POST /.netlify/functions/pulse-trigger
 * Used by the /ai-pulse page "Refresh Now" button to verify data is flowing
 */

import { runPulseFetch } from '../../src/scraper/pulse-fetcher.js'

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' }
  }

  try {
    const result = await runPulseFetch()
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
