import 'server-only'
import path from 'path'

// Project root is one level up from /web
export const PROJECT_ROOT = path.join(process.cwd(), '..')

export function getNodeBinary(): string {
  return process.execPath || 'node'
}
