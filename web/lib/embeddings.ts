import 'server-only'

export async function embedText(text: string): Promise<number[]> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured')

  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      input: text.slice(0, 8000),
      model: 'text-embedding-3-small',
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`OpenAI embeddings error: ${err}`)
  }

  const data = await res.json() as { data: [{ embedding: number[] }] }
  return data.data[0].embedding
}

export function hasEmbeddingSupport(): boolean {
  return Boolean(process.env.OPENAI_API_KEY)
}
