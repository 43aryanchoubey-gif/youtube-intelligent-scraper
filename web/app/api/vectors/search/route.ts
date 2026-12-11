import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { embedText, hasEmbeddingSupport } from '@/lib/embeddings'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export interface SemanticResult {
  video_id: string
  title: string
  channel_name: string
  thumbnail_url: string | null
  url: string
  score: number | null
  similarity: number
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const q = new URL(req.url).searchParams.get('q')?.trim()

  if (!q) return NextResponse.json({ error: 'q is required' }, { status: 400 })

  if (!hasEmbeddingSupport()) {
    return NextResponse.json({ error: 'OPENAI_API_KEY not configured', enabled: false }, { status: 503 })
  }

  const embedding = await embedText(q)

  const { data, error } = await supabase.rpc('semantic_search', {
    query_embedding: JSON.stringify(embedding),
    match_count: 12,
    min_similarity: 0.3,
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ results: data as SemanticResult[], enabled: true })
}
