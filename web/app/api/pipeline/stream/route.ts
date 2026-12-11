import { NextRequest } from 'next/server'
import { spawn } from 'child_process'
import { PROJECT_ROOT, getNodeBinary } from '@/lib/process'
import { getSessionUser } from '@/lib/auth'
import path from 'path'
import fs from 'fs'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return new Response(JSON.stringify({ error: 'Unauthorised' }), { status: 401 })

  const body = await req.json() as {
    maxVideos?: number
    batchSize?: number
    skipScrape?: boolean
    skipTranscripts?: boolean
    skipAnalyze?: boolean
    forceReanalyze?: boolean
    newOnly?: boolean
    workContextOverride?: string
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }

      const args = [
        path.join(PROJECT_ROOT, 'src', 'cli', 'pipeline.js'),
        'run',
        '--max-videos', String(body.maxVideos || 50),
        '--batch-size', String(body.batchSize || 10),
      ]

      if (body.skipScrape) args.push('--skip-scrape')
      if (body.skipTranscripts) args.push('--skip-transcripts')
      if (body.skipAnalyze) args.push('--skip-analyze')
      if (body.forceReanalyze) args.push('--force-reanalyze')
      if (body.newOnly) args.push('--new-only')
      if (body.workContextOverride) args.push('--work-context', body.workContextOverride)

      // Load .env from project root
      const envPath = path.join(PROJECT_ROOT, '.env')
      const envVars: NodeJS.ProcessEnv = { ...process.env }
      if (fs.existsSync(envPath)) {
        const envContent = fs.readFileSync(envPath, 'utf-8')
        for (const line of envContent.split('\n')) {
          const match = line.match(/^([^#=]+)=(.*)$/)
          if (match) {
            envVars[match[1].trim() as string] = match[2].trim().replace(/^['"]|['"]$/g, '')
          }
        }
      }

      send({ type: 'start', message: 'Starting automated pipeline...' })

      const child = spawn(getNodeBinary(), args, {
        cwd: PROJECT_ROOT,
        env: envVars,
      })

      // 30-minute timeout — pipelines covering multiple channels can take time
      const processTimeout = setTimeout(() => {
        child.kill('SIGTERM')
        send({ type: 'error', message: 'Pipeline timed out after 30 minutes' })
        send({ type: 'done', code: 1, success: false })
        controller.close()
      }, 30 * 60 * 1000)

      child.stdout.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n').filter(Boolean)
        for (const line of lines) {
          // Structured pipeline stage events
          if (line.startsWith('PIPELINE:context:')) {
            const count = parseInt(line.split(':')[2]) || 0
            send({ type: 'pipeline:context', projectCount: count, message: `Work context detected — ${count} project(s) scanned` })

          } else if (line.startsWith('PIPELINE:stage:')) {
            const stage = line.split(':')[2]?.trim()
            const stageLabels: Record<string, string> = {
              scrape: 'Scraping channels...',
              transcripts: 'Fetching missing transcripts...',
              analyze: 'Running AI analysis...',
            }
            send({ type: 'pipeline:stage', stage, message: stageLabels[stage] || stage } as object)

          } else if (line.startsWith('PIPELINE:channel:')) {
            const channelName = line.substring('PIPELINE:channel:'.length).trim()
            send({ type: 'pipeline:channel', channelName, message: `Scraping: ${channelName}` })

          } else if (line.startsWith('PIPELINE:purged:')) {
            const count = parseInt(line.split(':')[2]) || 0
            send({ type: 'pipeline:purged', count, message: `Purged ${count} irrelevant videos from library` })

          } else if (line.startsWith('PIPELINE:cc_update:')) {
            const version = line.split(':')[2]?.trim()
            const isNew = version && version !== 'none'
            send({ type: 'pipeline:cc_update', version: isNew ? version : null, isNew, message: isNew ? `Claude Code ${version} detected — matching videos...` : 'Claude Code up to date' })

          } else if (line.startsWith('PIPELINE:learning_path:')) {
            const weeks = parseInt(line.split(':')[2]) || 0
            send({ type: 'pipeline:learning_path', weeks, message: `Learning path updated — ${weeks} weeks planned` })

          } else if (line.startsWith('PIPELINE:summary:')) {
            const parts = line.split(':')[2]?.split(',') || []
            const scraped = parseInt(parts[0]) || 0
            const transcripts = parseInt(parts[1]) || 0
            const analysed = parseInt(parts[2]) || 0
            send({ type: 'pipeline:summary', scraped, transcripts, analysed, message: `Done — ${scraped} scraped · ${transcripts} transcripts · ${analysed} analysed` })

          } else {
            // Pass through scored events from terminal-bridge.js
            const scoreMatch = line.match(/✅\s+(\S+)\s+—\s+score:\s+(\d+)/)
            if (scoreMatch) {
              send({ type: 'scored', videoId: scoreMatch[1], score: parseInt(scoreMatch[2]), message: line })
            } else if (line.includes('Batch') && line.includes('/')) {
              send({ type: 'batch', message: line })
            } else if (line.match(/✅\s+\S+\s+—\s+\d+ words/)) {
              // Transcript saved line
              const savedMatch = line.match(/✅\s+(\S+)\s+—\s+(\d+) words/)
              if (savedMatch) {
                send({ type: 'saved', videoId: savedMatch[1], words: parseInt(savedMatch[2]), message: line })
              } else {
                send({ type: 'log', message: line })
              }
            } else {
              send({ type: 'log', message: line })
            }
          }
        }
      })

      child.stderr.on('data', (data: Buffer) => {
        const lines = data.toString().split('\n').filter(Boolean)
        for (const line of lines) {
          // Suppress Node.js experimental warnings and minor noise
          if (line.includes('ExperimentalWarning') || line.includes('DeprecationWarning')) continue
          send({ type: 'error', message: line })
        }
      })

      child.on('close', (code) => {
        clearTimeout(processTimeout)
        send({ type: 'done', code, success: code === 0 })
        controller.close()
      })

      child.on('error', (err) => {
        clearTimeout(processTimeout)
        send({ type: 'error', message: err.message })
        send({ type: 'done', code: 1, success: false })
        controller.close()
      })
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
