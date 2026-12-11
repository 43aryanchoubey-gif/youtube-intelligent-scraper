import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { embedText, hasEmbeddingSupport } from '@/lib/embeddings'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BATCH_SIZE = 10

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const [totalResult, embeddedResult] = await Promise.all([
    supabase.from('videos').select('id', { count: 'exact', head: true }),
    supabase.from('video_vectors').select('video_id', { count: 'exact', head: true }),
  ])

  return NextResponse.json({
    enabled: hasEmbeddingSupport(),
    total: totalResult.count ?? 0,
    embedded: embeddedResult.count ?? 0,
    pending: (totalResult.count ?? 0) - (embeddedResult.count ?? 0),
  })
}

export async function POST() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  if (!hasEmbeddingSupport()) {
    return NextResponse.json({ error: 'OPENAI_API_KEY not configured' }, { status: 503 })
  }

  // Fetch videos that have no vector yet, preferring ones with transcripts
  const { data: videos } = await supabase
    .from('videos')
    .select(`
      id, title, description,
      transcripts (full_text)
    `)
    .not('id', 'in',
      supabase.from('video_vectors').select('video_id')
    )
    .limit(BATCH_SIZE)

  if (!videos || videos.length === 0) {
    return NextResponse.json({ embedded: 0, message: 'All videos already embedded' })
  }

  let embedded = 0
  for (const video of videos) {
    try {
      const transcript = (video as { transcripts?: { full_text: string }[] }).transcripts?.[0]?.full_text || ''
      const text = [video.title, video.description, transcript.slice(0, 3000)]
        .filter(Boolean)
        .join(' ')
        .trim()

      const embedding = await embedText(text)

      await supabase.from('video_vectors').upsert(
        { video_id: video.id, embedding: JSON.stringify(embedding), model: 'text-embedding-3-small' },
        { onConflict: 'video_id' }
      )
      embedded++
    } catch {
      // skip this video, continue batch
    }
  }

  return NextResponse.json({ embedded, batch: BATCH_SIZE })
}
