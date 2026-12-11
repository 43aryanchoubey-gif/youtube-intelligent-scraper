export async function testWebhook(webhookUrl: string): Promise<void> {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'test',
      message: 'YouTube Intelligent Scraper webhook is connected ✅',
      timestamp: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`Webhook returned ${res.status}`)
}
