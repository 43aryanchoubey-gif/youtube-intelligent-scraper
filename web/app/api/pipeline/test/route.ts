import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// Quick diagnostic — checks which env vars are visible at runtime
// GET /api/pipeline/test  (requires auth)
export async function GET() {
  const vars = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ? 'SET' : 'MISSING',
    SUPABASE_URL: process.env.SUPABASE_URL ? 'SET' : 'MISSING',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ? 'SET' : 'MISSING',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? 'SET' : 'MISSING',
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY ? 'SET' : 'MISSING',
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY ? 'SET' : 'MISSING',
    URL: process.env.URL ? 'SET' : 'MISSING',
    DEPLOY_URL: process.env.DEPLOY_URL ? 'SET' : 'MISSING',
  }
  return NextResponse.json({ env: vars })
}
