import { NextRequest, NextResponse } from 'next/server'
import { getAllVideosForExport } from '@/lib/db'
import { formatDuration } from '@/lib/utils'
import { getSessionUser } from '@/lib/auth'
import type { Video } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { searchParams } = req.nextUrl
  const format = searchParams.get('format') || 'json'
  const minScore = searchParams.has('min_score') ? Number(searchParams.get('min_score')) : 0

  try {
    let videos = await getAllVideosForExport(user.id)
    if (minScore > 0) {
      videos = videos.filter(v => (v.score ?? 0) >= minScore)
    }

    switch (format) {
      case 'csv': {
        const csv = generateCsv(videos)
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition': 'attachment; filename="youtube-videos.csv"',
          },
        })
      }
      case 'markdown': {
        const md = generateMarkdown(videos)
        return new Response(md, {
          headers: {
            'Content-Type': 'text/markdown',
            'Content-Disposition': 'attachment; filename="youtube-videos.md"',
          },
        })
      }
      default: {
        const json = JSON.stringify(videos, null, 2)
        return new Response(json, {
          headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': 'attachment; filename="youtube-videos.json"',
          },
        })
      }
    }
  } catch (error) {
    return NextResponse.json({ error: 'Export failed' }, { status: 500 })
  }
}

function generateCsv(videos: Video[]): string {
  const headers = ['Title', 'Channel', 'Description', 'Score', 'Level', 'Duration', 'Views', 'Upload Date', 'URL']
  const rows = videos.map(v => [
    `"${(v.title || '').replace(/"/g, '""')}"`,
    `"${(v.channel_name || '').replace(/"/g, '""')}"`,
    `"${(v.description || '').replace(/"/g, '""').replace(/\n/g, ' ').slice(0, 500)}"`,
    v.score ?? '',
    v.estimated_learning_value ?? '',
    formatDuration(v.duration),
    v.views ?? '',
    v.upload_date ? new Date(v.upload_date).toISOString().split('T')[0] : '',
    v.url,
  ])
  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
}

function generateMarkdown(videos: Video[]): string {
  const lines = ['# YouTube Video List\n']

  const byLevel: Record<string, Video[]> = { beginner: [], intermediate: [], advanced: [], '': [] }
  for (const v of videos) {
    const level = v.estimated_learning_value || ''
    if (!byLevel[level]) byLevel[level] = []
    byLevel[level].push(v)
  }

  for (const [level, vids] of Object.entries(byLevel)) {
    if (!vids.length) continue
    lines.push(`## ${level ? level.charAt(0).toUpperCase() + level.slice(1) : 'Unanalysed'}\n`)
    for (const v of vids) {
      const score = v.score !== null && v.score !== undefined ? ` (${v.score}/100)` : ''
      lines.push(`- [${v.title}](${v.url})${score} — ${v.channel_name} — ${formatDuration(v.duration)}`)
    }
    lines.push('')
  }

  return lines.join('\n')
}
