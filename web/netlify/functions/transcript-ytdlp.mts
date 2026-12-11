import type { Config } from '@netlify/functions'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { readFile, writeFile, unlink } from 'fs/promises'
import { existsSync } from 'fs'
import { glob } from 'glob'
import path from 'path'

const execFileAsync = promisify(execFile)

function getBinaryPath(): string {
  const candidates = [
    path.join(__dirname, 'yt-dlp_linux'),
    path.join(process.cwd(), 'yt-dlp_linux'),
    '/var/task/yt-dlp_linux',
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  throw new Error(`yt-dlp_linux binary not found. Tried: ${candidates.join(', ')}`)
}

// Write cookies to /tmp if YOUTUBE_COOKIES_B64 env var is set.
// The env var should contain a base64-encoded Netscape cookies file.
async function writeCookiesFile(): Promise<string | null> {
  const b64 = process.env.YOUTUBE_COOKIES_B64
  if (!b64) return null
  try {
    const content = Buffer.from(b64, 'base64').toString('utf-8')
    const cookiePath = '/tmp/yt-cookies.txt'
    await writeFile(cookiePath, content, 'utf-8')
    return cookiePath
  } catch { return null }
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const videoId = url.searchParams.get('videoId')

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return Response.json({ error: 'Invalid videoId' }, { status: 400 })
  }

  const tmpPrefix = `/tmp/${videoId}`

  try {
    const ytdlp = getBinaryPath()
    const cookiesFile = await writeCookiesFile()

    const args = [
      '--skip-download',
      '--write-auto-subs',
      '--write-subs',
      '--sub-lang', 'en.*,en',
      '--sub-format', 'json3',
      '--no-playlist',
      '--no-warnings',
      '--extractor-args', 'youtube:player_client=web,mweb',
    ]

    if (cookiesFile) {
      args.push('--cookies', cookiesFile)
    }

    args.push('-o', tmpPrefix)
    args.push(`https://www.youtube.com/watch?v=${videoId}`)

    const { stderr } = await execFileAsync(ytdlp, args, { timeout: 50_000 })

    const files = await glob(`${tmpPrefix}*.json3`)
    if (files.length === 0) {
      return Response.json(
        { error: `yt-dlp produced no subtitle file. stderr: ${stderr.slice(-500)}` },
        { status: 404 }
      )
    }

    const raw = await readFile(files[0], 'utf-8')
    const data = JSON.parse(raw) as {
      events?: Array<{ segs?: Array<{ utf8?: string }> }>
    }

    await Promise.all(files.map(f => unlink(f).catch(() => {})))

    const segments: string[] = []
    for (const event of data.events ?? []) {
      for (const seg of event.segs ?? []) {
        const chunk = (seg.utf8 ?? '').replace(/\n/g, ' ').trim()
        if (chunk) segments.push(chunk)
      }
    }

    const text = segments.join(' ').replace(/\s+/g, ' ').trim()
    if (!text) {
      return Response.json({ error: 'Subtitle file was empty after parsing' }, { status: 404 })
    }

    return Response.json({
      text,
      wordCount: text.split(/\s+/).length,
      language: 'en',
    })
  } catch (err: any) {
    const leftover = await glob(`${tmpPrefix}*`).catch(() => [])
    await Promise.all(leftover.map((f: string) => unlink(f).catch(() => {})))

    return Response.json(
      { error: err?.message ?? 'yt-dlp execution failed' },
      { status: 500 }
    )
  }
}

export const config: Config = {
  path: '/.netlify/functions/transcript-ytdlp',
}
