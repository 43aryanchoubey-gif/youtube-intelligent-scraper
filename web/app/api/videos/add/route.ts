import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

/**
 * POST /api/videos/add
 * Add a discovered YouTube video to the library.
 * Creates a placeholder channel if needed.
 */
export async function POST(request: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const body = await request.json()
  const { id, title, channel_name, description, upload_date, thumbnail_url, url, views, duration } = body

  if (!id || !title) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }

  try {
    // Check if video already exists
    const { data: existing } = await supabase
      .from('videos')
      .select('id')
      .eq('id', id)
      .single()

    if (existing) {
      return NextResponse.json({ ok: true, message: 'Already in library' })
    }

    // Create or find a placeholder channel for discovered videos
    const channelId = `discovered-${(channel_name || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

    const { error: channelErr } = await supabase
      .from('channels')
      .upsert({
        id: channelId,
        name: channel_name || 'Unknown Channel',
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(channel_name || '')}`,
      }, { onConflict: 'id' })

    if (channelErr) {
      console.error('[/api/videos/add] Channel upsert error:', channelErr)
    }

    // Insert video
    const { error: videoErr } = await supabase
      .from('videos')
      .insert({
        id,
        channel_id: channelId,
        title,
        description: description || null,
        upload_date: upload_date || null,
        thumbnail_url: thumbnail_url || null,
        url: url || `https://www.youtube.com/watch?v=${id}`,
        views: views || null,
        duration: duration || null,
      })

    if (videoErr) {
      return NextResponse.json({ error: videoErr.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[/api/videos/add] Error:', error)
    return NextResponse.json({ error: 'Failed to add video' }, { status: 500 })
  }
}
