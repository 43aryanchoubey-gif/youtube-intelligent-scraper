import { NextRequest, NextResponse } from 'next/server'
import { testWebhook } from '@/lib/n8n'
import { getSessionUser } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { webhookUrl } = await req.json() as { webhookUrl: string }
  if (!webhookUrl) return NextResponse.json({ error: 'webhookUrl required' }, { status: 400 })

  // SSRF guard: only allow HTTPS and block private/internal hosts
  try {
    const parsed = new URL(webhookUrl)
    if (parsed.protocol !== 'https:') return NextResponse.json({ error: 'webhookUrl must use HTTPS' }, { status: 400 })
    const hostname = parsed.hostname
    if (/^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1|0\.0\.0\.0)/.test(hostname)) {
      return NextResponse.json({ error: 'webhookUrl hostname not allowed' }, { status: 400 })
    }
  } catch {
    return NextResponse.json({ error: 'webhookUrl is not a valid URL' }, { status: 400 })
  }

  try {
    await testWebhook(webhookUrl)
    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
