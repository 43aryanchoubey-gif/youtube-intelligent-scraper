import { NextRequest } from 'next/server'
import { spawn } from 'child_process'
import { PROJECT_ROOT, getNodeBinary } from '@/lib/process'
import { getSessionUser } from '@/lib/auth'
import path from 'path'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return Response.json({ error: 'Unauthorised' }, { status: 401 })
  return new Promise<Response>((resolve) => {
    const child = spawn(
      getNodeBinary(),
      [path.join(PROJECT_ROOT, 'src', 'cli', 'detect-context.js')],
      { cwd: PROJECT_ROOT }
    )

    let stdout = ''
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })

    const timeout = setTimeout(() => {
      child.kill('SIGTERM')
      resolve(Response.json({ context: '', projectCount: 0, projects: [] }))
    }, 15_000)

    child.on('close', () => {
      clearTimeout(timeout)
      try {
        const data = JSON.parse(stdout.trim())
        resolve(Response.json(data))
      } catch {
        resolve(Response.json({ context: '', projectCount: 0, projects: [] }))
      }
    })

    child.on('error', () => {
      clearTimeout(timeout)
      resolve(Response.json({ context: '', projectCount: 0, projects: [] }))
    })
  })
}
