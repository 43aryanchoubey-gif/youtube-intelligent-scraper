/**
 * GitHub Changelog Scraper
 * Tracks Claude Code releases and extracts actionable new features.
 * Uses the GitHub API (authenticated via GITHUB_TOKEN or gh CLI token).
 */

import { spawnSync } from 'child_process'

const REPO = 'anthropics/claude-code'
const RELEASES_TO_FETCH = 5

/**
 * Fetch latest releases from GitHub API using gh CLI (already authenticated).
 * Returns array of { tag, date, body, features[] }
 */
export async function fetchLatestReleases() {
  const result = spawnSync('gh', [
    'api',
    `repos/${REPO}/releases`,
    '--jq',
    `.[0:${RELEASES_TO_FETCH}] | .[] | {tag: .tag_name, date: .published_at, body: .body}`,
  ], { encoding: 'utf-8', timeout: 15000 })

  if (result.status !== 0) throw new Error(`gh API failed: ${result.stderr}`)

  // gh outputs one JSON object per line (not an array)
  return result.stdout.trim().split('\n').filter(Boolean).map(line => {
    const r = JSON.parse(line)
    return {
      tag: r.tag,
      date: r.date,
      body: r.body,
      features: parseFeatures(r.body),
    }
  })
}

/**
 * Parse bullet points from release body into a clean feature list.
 */
function parseFeatures(body) {
  if (!body) return []
  return body
    .split('\n')
    .filter(line => line.trim().startsWith('-'))
    .map(line => line.replace(/^-\s*/, '').trim())
    .filter(line => line.length > 10)
}

/**
 * Get the stored latest version from DB.
 */
export function getStoredVersion(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'claude_code_version'").get()
  return row?.value || null
}

/**
 * Save latest version and full changelog to DB.
 */
export function saveVersion(db, tag, releasesJson) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES ('claude_code_version', ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(tag)

  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES ('claude_code_changelog', ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(JSON.stringify(releasesJson))
}

/**
 * Check for new Claude Code releases.
 * Returns { isNew, releases, newVersions } or null on failure.
 */
export async function checkForUpdates(db) {
  try {
    const releases = await fetchLatestReleases()
    if (!releases.length) return null

    const latest = releases[0]
    const stored = getStoredVersion(db)

    const isNew = stored !== latest.tag

    return {
      isNew,
      latest,
      stored,
      releases,
      // Only return releases newer than what we have stored
      newReleases: stored
        ? releases.filter(r => r.tag > stored)
        : [latest],
    }
  } catch (e) {
    console.warn(`   ⚠️  Claude Code changelog check failed: ${e.message}`)
    return null
  }
}
