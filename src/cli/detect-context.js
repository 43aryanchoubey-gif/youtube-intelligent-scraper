/**
 * detect-context.js
 * Tiny CLI wrapper — detects work context from local projects and prints JSON to stdout.
 * Called by the web API route /api/analyze/detect-context.
 */

import { detectWorkContext } from '../ai/work-context-detector.js'

const context = await detectWorkContext()

// Count projects by counting "[dirName]" markers at start of lines
const projectCount = (context.match(/^\[[\w-]+\]/gm) || []).length

const projects = (context.match(/^\[[\w-]+\]/gm) || [])
  .map(m => m.slice(1, -1))

process.stdout.write(JSON.stringify({ context, projectCount, projects }))
