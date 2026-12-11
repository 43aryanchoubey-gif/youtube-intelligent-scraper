/**
 * Developer Context Auto-Reader
 * Scans ~/Documents/MasterClaude/projects/ to derive active project context
 * without any human input. Used to build scoring prompts automatically.
 */

import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { spawnSync } from 'child_process';

const PROJECTS_ROOT = join(homedir(), 'Documents', 'MasterClaude', 'projects');

/**
 * Get the 2 most recent commit subjects from a git repo.
 */
function getRecentCommits(projectPath, count = 2) {
  const result = spawnSync('git', ['log', `--pretty=format:%s`, `-${count}`], {
    cwd: projectPath,
    encoding: 'utf8',
    timeout: 5000,
  });
  if (result.status !== 0 || !result.stdout?.trim()) return [];
  return result.stdout.trim().split('\n').filter(Boolean);
}

/**
 * Extract key metadata lines from a project's CLAUDE.md.
 * Returns stack info and project description when present.
 */
function extractClaudeMdSummary(projectPath) {
  const claudePath = join(projectPath, 'CLAUDE.md');
  if (!existsSync(claudePath)) return '';

  let content;
  try {
    content = readFileSync(claudePath, 'utf8');
  } catch {
    return '';
  }

  const lines = [];

  // Stack line
  const stackMatch = content.match(/Stack:\s*([^\n]+)/);
  if (stackMatch) lines.push(`Stack: ${stackMatch[1].trim()}`);

  // Project purpose line
  const purposeMatch = content.match(/\*\*Project:\*\*\s*([^\n]+)/);
  if (purposeMatch) lines.push(purposeMatch[1].trim());

  // First non-empty heading after the title (often a one-liner description)
  if (lines.length === 0) {
    const headingMatch = content.match(/^##\s+(.+)/m);
    if (headingMatch) lines.push(headingMatch[1].trim());
  }

  return lines.join(' | ');
}

/**
 * Scan all projects in the MasterClaude projects folder.
 * Returns an array of { name, summary, recentCommits } objects.
 * Only includes dirs that are git repos with at least one commit.
 */
export function buildDeveloperContext() {
  const projects = [];

  let entries;
  try {
    entries = readdirSync(PROJECTS_ROOT, { withFileTypes: true });
  } catch {
    return projects; // Projects root doesn't exist yet
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const projectPath = join(PROJECTS_ROOT, entry.name);
    const commits = getRecentCommits(projectPath);
    if (commits.length === 0) continue; // Not a git repo or no commits

    const summary = extractClaudeMdSummary(projectPath);

    projects.push({
      name: entry.name,
      summary,
      recentCommits: commits,
    });
  }

  return projects;
}

/**
 * Format the active projects list for embedding in the scoring prompt.
 */
export function formatActiveProjects(projects) {
  if (!projects.length) return '(No active projects detected)';

  return projects.map(p => {
    let line = `[${p.name}]`;
    if (p.summary) line += ` ## ${p.summary}`;
    if (p.recentCommits.length > 0) {
      line += `\n  Recent: ${p.recentCommits.join(' | ')}`;
    }
    return line;
  }).join('\n\n');
}

/**
 * The fixed developer focus areas.
 * These define what scores high vs low — they do not change per-run.
 */
export const DEVELOPER_FOCUS_AREAS = [
  'Claude Code agents hooks skills CLAUDE.md workflow optimisation',
  'MCP Model Context Protocol server development and configuration',
  'AI agent orchestration multi-agent systems Claude autonomous development',
  'Agentic development patterns autonomous code generation workflows',
  'Prompting techniques context management token efficiency LLM',
  'n8n workflow automation connecting AI agents external systems APIs',
  'AI-assisted development productivity developer tools AI pair programming',
  'RAG systems vector databases knowledge retrieval for AI applications',
  'AI code review automated testing agentic CI CD pipelines',
  'LLM application architecture production AI systems deployment',
];
