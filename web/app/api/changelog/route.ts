import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export const dynamic = 'force-dynamic'

export async function GET() {
  const [versionResult, changelogResult] = await Promise.all([
    supabase.from('settings').select('value, updated_at').eq('key', 'claude_code_version').single(),
    supabase.from('settings').select('value').eq('key', 'claude_code_changelog').single(),
  ])

  const releases = changelogResult.data?.value ? JSON.parse(changelogResult.data.value) : []

  return NextResponse.json({
    version: versionResult.data?.value || null,
    checkedAt: versionResult.data?.updated_at || null,
    releases: releases.slice(0, 3),
  })
}
