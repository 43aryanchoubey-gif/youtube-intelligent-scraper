/**
 * Work Context Detector
 * Scans local project directories to automatically build a rich work context
 * string for AI relevance scoring — zero human input required.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import { spawnSync } from 'child_process'

const PROJECTS_ROOT = join(homedir(), 'Documents', 'MasterClaude', 'projects')
const MAX_CONTEXT_CHARS = 2000

/**
 * Read a file safely, returning an empty string on any error.
 */
function readFileSafe(filePath, maxChars = 600) {
  try {
    const content = readFileSync(filePath, 'utf-8')
    return content.slice(0, maxChars).trim()
  } catch {
    return ''
  }
}

/**
 * Get the last N git commit messages for a directory.
 */
function getRecentGitActivity(projectDir, n = 3) {
  const result = spawnSync('git', ['log', '--oneline', `-${n}`], {
    cwd: projectDir,
    encoding: 'utf-8',
    timeout: 3000,
  })
  if (result.status !== 0 || !result.stdout?.trim()) return []
  return result.stdout
    .trim()
    .split('\n')
    .map(l => l.replace(/^[a-f0-9]+\s+/, '').trim())
    .filter(Boolean)
}

/**
 * Extract key stack keywords from package.json dependencies.
 */
function extractStack(pkgPath) {
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'))
    const allDeps = {
      ...pkg.dependencies,
      ...pkg.devDependencies,
    }
    const keywords = []

    // Known framework/platform signals
    const signals = {
      next: 'Next.js',
      react: 'React',
      'react-dom': 'React',
      vue: 'Vue',
      nuxt: 'Nuxt',
      svelte: 'Svelte',
      express: 'Express',
      fastify: 'Fastify',
      wordpress: 'WordPress',
      woocommerce: 'WooCommerce',
      'better-sqlite3': 'SQLite',
      prisma: 'Prisma',
      mongoose: 'MongoDB',
      tailwindcss: 'Tailwind',
      typescript: 'TypeScript',
      '@anthropic-ai/sdk': 'Claude AI',
      openai: 'OpenAI',
      supabase: 'Supabase',
      stripe: 'Stripe',
      playwright: 'Playwright',
    }

    for (const [dep, label] of Object.entries(signals)) {
      if (allDeps[dep]) keywords.push(label)
    }

    // Add project name/description
    const name = pkg.name ? pkg.name.replace(/-/g, ' ') : ''
    const desc = pkg.description ? pkg.description.slice(0, 80) : ''

    return { keywords: [...new Set(keywords)], name, desc }
  } catch {
    return { keywords: [], name: '', desc: '' }
  }
}

/**
 * Scan one project directory and return a summary object.
 */
function scanProject(projectDir) {
  const dirName = projectDir.split('/').pop()

  // Get description: prefer CLAUDE.md, then README.md, then package.json description
  let description = ''
  const claudeMd = readFileSafe(join(projectDir, 'CLAUDE.md'), 400)
  if (claudeMd) {
    // Extract first meaningful line (skip headings, get first paragraph)
    const lines = claudeMd.split('\n').map(l => l.trim()).filter(Boolean)
    const firstContent = lines.find(l => !l.startsWith('#') && !l.startsWith('**') && l.length > 20)
    description = firstContent?.slice(0, 120) || lines[1]?.slice(0, 120) || ''
  }

  const pkg = extractStack(join(projectDir, 'package.json'))
  if (!description && pkg.desc) description = pkg.desc
  if (!description) {
    const readme = readFileSafe(join(projectDir, 'README.md'), 300)
    const lines = readme.split('\n').map(l => l.trim()).filter(Boolean)
    description = lines.find(l => !l.startsWith('#') && l.length > 15)?.slice(0, 120) || ''
  }

  const recentActivity = getRecentGitActivity(projectDir)

  return {
    name: pkg.name || dirName,
    dirName,
    description: description.slice(0, 120),
    stack: pkg.keywords,
    recentActivity,
  }
}

/**
 * Scan all project directories and build a structured work context string.
 * This is the main export — called by pipeline.js and detect-context.js.
 */
export async function detectWorkContext(projectsRoot = PROJECTS_ROOT) {
  if (!existsSync(projectsRoot)) {
    return ''
  }

  let entries
  try {
    entries = readdirSync(projectsRoot)
  } catch {
    return ''
  }

  const projectDirs = entries
    .map(name => join(projectsRoot, name))
    .filter(p => {
      try {
        return statSync(p).isDirectory()
      } catch {
        return false
      }
    })

  if (projectDirs.length === 0) return ''

  const projects = projectDirs
    .map(scanProject)
    .filter(p => p.description || p.stack.length > 0 || p.recentActivity.length > 0)

  if (projects.length === 0) return ''

  const lines = ['Active projects being built:\n']

  for (const p of projects) {
    const header = `[${p.dirName}]${p.description ? ` ${p.description}` : ''}`
    lines.push(header)
    if (p.stack.length > 0) {
      lines.push(`  Stack: ${p.stack.join(', ')}`)
    }
    if (p.recentActivity.length > 0) {
      lines.push(`  Recent: ${p.recentActivity.slice(0, 2).join(' | ')}`)
    }
    lines.push('')
  }

  const result = lines.join('\n').trim()
  return result.slice(0, MAX_CONTEXT_CHARS)
}
