/**
 * local-processor.mjs
 *
 * Local dashboard for batch transcript fetching.
 * Runs on YOUR machine (residential IP — YouTube never blocks this).
 * Node.js makes the YouTube requests directly — no CORS, no IP blocks.
 *
 * Usage:
 *   node scripts/local-processor.mjs
 *
 * Then open: http://localhost:4000
 *
 * Optional env vars:
 *   APP_URL      — your deployed app (default: https://youtubeintelligent-scraper.netlify.app)
 *   PORT         — local server port (default: 4000)
 *   DELAY_MS     — ms between videos (default: 1200)
 */

import http from 'http'
import { URL } from 'url'
import { execFile } from 'child_process'
import { promisify } from 'util'

const execFileAsync = promisify(execFile)

const APP_URL = process.env.APP_URL ?? 'https://youtubeintelligent-scraper.netlify.app'
const PORT    = parseInt(process.env.PORT ?? '4000', 10)
const DELAY   = parseInt(process.env.DELAY_MS ?? '1200', 10)
const UA      = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

// ── State ──────────────────────────────────────────────────────────────────────
let state = { running: false, queue: [], total: 0, done: 0, saved: 0, skipped: 0, failed: 0, currentTitle: '' }
const sseClients = new Set()

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const res of sseClients) {
    try { res.write(msg) } catch { sseClients.delete(res) }
  }
}

// ── YouTube transcript fetching (Node.js = residential IP, no blocking) ────────
function decodeEntities(s) {
  return s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
    .replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&apos;/g,"'")
    .replace(/&#x([0-9a-fA-F]+);/g,(_,h)=>String.fromCodePoint(parseInt(h,16)))
    .replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(parseInt(d,10)))
}
function parseXml(xml) {
  const segs = []
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const d = decodeEntities(m[1].trim()); if (d) segs.push(d)
  }
  if (segs.length) return segs.join(' ')
  for (const m of xml.matchAll(/<p\s[^>]*>([\s\S]*?)<\/p>/g)) {
    const ss = [...m[1].matchAll(/<s[^>]*>([^<]*)<\/s>/g)]
    const t = ss.length ? ss.map(s=>s[1]).join('') : m[1].replace(/<[^>]+>/g,'')
    const d = decodeEntities(t.trim()); if (d) segs.push(d)
  }
  return segs.join(' ')
}
function parseJson3(data) {
  return (data.events??[]).flatMap(e=>e.segs??[])
    .map(s=>(s.utf8??'').replace(/\n/g,' ')).join(' ').replace(/\s+/g,' ').trim()
}

async function fetchTranscript(videoId) {
  const headers = { 'User-Agent': UA, 'Referer': 'https://www.youtube.com/' }

  // Strategy 1: two-step get_transcript (YouTube's own transcript panel API)
  try {
    const ctx = { client: { clientName:'WEB', clientVersion:'2.20240726.00.00', hl:'en', gl:'US' } }
    const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
      method:'POST', headers:{'Content-Type':'application/json','User-Agent':UA},
      body: JSON.stringify({ context:ctx, videoId })
    })
    if (nextRes.ok) {
      const str = JSON.stringify(await nextRes.json())
      const match = str.match(/"getTranscriptEndpoint":\{"params":"([^"]+)"/)
      if (match) {
        const params = match[1]
        const tRes = await fetch('https://www.youtube.com/youtubei/v1/get_transcript?prettyPrint=false', {
          method:'POST', headers:{'Content-Type':'application/json','User-Agent':UA},
          body: JSON.stringify({ context:ctx, params })
        })
        if (tRes.ok) {
          const data = await tRes.json()
          const segs = []
          for (const action of (data?.actions??[])) {
            const segments = action?.updateEngagementPanelAction?.content
              ?.transcriptRenderer?.content?.transcriptSearchPanelRenderer
              ?.body?.transcriptSegmentListRenderer?.initialSegments ?? []
            for (const seg of segments) {
              const text = seg?.transcriptSegmentRenderer?.snippet?.runs?.[0]?.text??''
              if (text.trim()) segs.push(text.trim())
            }
          }
          if (segs.length) return { text: segs.join(' ').replace(/\s+/g,' ').trim(), source:'get_transcript' }
        }
      }
    }
  } catch { /* fall through */ }

  // Strategy 2: timedtext direct (fastest)
  for (const lang of ['en','en-US','a.en']) {
    try {
      const res = await fetch(
        `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3&xorp=true&xoaf=5&hl=en`,
        { headers }
      )
      if (!res.ok) continue
      const data = await res.json()
      if (!data.events?.length) continue
      const text = parseJson3(data)
      if (text) return { text, source:'timedtext' }
    } catch { continue }
  }

  // Strategy 3: watch page HTML
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en&gl=US`, {
      headers: { ...headers, 'Accept-Language':'en-US,en;q=0.9',
        'Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Cookie':'CONSENT=YES+cb.20231001-01-p0.en+FX+999; SOCS=CAI=' }
    })
    if (!res.ok) throw new Error(`Watch page ${res.status}`)
    const html = await res.text()
    const idx = html.indexOf('ytInitialPlayerResponse')
    if (idx !== -1) {
      const start = html.indexOf('{', idx)
      if (start !== -1) {
        let depth=0, end=start
        for (let i=start; i<Math.min(start+600000,html.length); i++) {
          if (html[i]==='{') depth++; else if (html[i]==='}') { depth--; if (!depth){end=i;break} }
        }
        const pr = JSON.parse(html.slice(start,end+1))
        const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks??[]
        if (tracks.length) {
          const track = tracks.find(t=>t.languageCode==='en'&&t.kind!=='asr')
            ??tracks.find(t=>t.languageCode==='en')??tracks.find(t=>t.languageCode?.startsWith('en'))??tracks[0]
          const xmlRes = await fetch(track.baseUrl+'&fmt=json3', { headers })
          if (xmlRes.ok) {
            const text = parseJson3(await xmlRes.json())
            if (text) return { text, source:'watchpage' }
          }
          const xmlRes2 = await fetch(track.baseUrl, { headers })
          if (xmlRes2.ok) {
            const text = parseXml(await xmlRes2.text()).replace(/\s+/g,' ').trim()
            if (text) return { text, source:'watchpage-xml' }
          }
        }
      }
    }
  } catch { /* fall through */ }

  return null
}

async function saveTranscript(videoId, text) {
  const res = await fetch(`${APP_URL}/api/transcripts/bookmarklet`, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ videoId, text })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? `Save failed ${res.status}`)
  return data.wordCount
}

// ── Queue processor ────────────────────────────────────────────────────────────
async function sleep(ms) { return new Promise(r => setTimeout(r, ms)) }

async function processQueue() {
  while (state.running && state.queue.length > 0) {
    const video = state.queue[0]
    state.currentTitle = video.title ?? video.id
    broadcast('progress', { ...state, remaining: state.queue.length })

    try {
      const result = await fetchTranscript(video.id)
      if (!result) {
        state.skipped++
        broadcast('log', { id: video.id, title: video.title, status: 'skipped', msg: 'No captions available' })
      } else {
        const wordCount = await saveTranscript(video.id, result.text)
        state.saved++
        broadcast('log', { id: video.id, title: video.title, status: 'saved', msg: `${wordCount} words via ${result.source}` })
      }
    } catch (e) {
      state.failed++
      broadcast('log', { id: video.id, title: video.title, status: 'error', msg: e.message })
    }

    state.done++
    state.queue.shift()
    broadcast('progress', { ...state, remaining: state.queue.length })
    if (state.queue.length > 0) await sleep(DELAY)
  }

  state.running = false
  state.currentTitle = ''
  broadcast('progress', { ...state, remaining: 0 })
  broadcast('done', { saved: state.saved, skipped: state.skipped, failed: state.failed })
}

// ── HTTP server ────────────────────────────────────────────────────────────────
const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>YT Transcript Processor</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,sans-serif;background:#0a0a0a;color:#e5e5e5;min-height:100vh;padding:32px 24px}
h1{font-size:18px;font-weight:600;margin-bottom:4px}
.sub{font-size:13px;color:#666;margin-bottom:32px}
.card{background:#111;border:1px solid #222;border-radius:10px;padding:20px;margin-bottom:16px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px}
.stat{background:#0a0a0a;border-radius:8px;padding:14px;text-align:center}
.stat-n{font-size:28px;font-weight:700;line-height:1}
.stat-l{font-size:11px;color:#555;margin-top:4px}
.saved{color:#4ade80}.skipped{color:#facc15}.failed{color:#f87171}.total{color:#60a5fa}
.bar-wrap{background:#1a1a1a;border-radius:4px;height:6px;margin-bottom:12px;overflow:hidden}
.bar{height:100%;background:#4ade80;border-radius:4px;transition:width .3s;width:0%}
.current{font-size:12px;color:#888;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:16px;min-height:16px}
.btns{display:flex;gap:10px}
button{padding:10px 20px;border-radius:7px;border:none;font-size:13px;font-weight:600;cursor:pointer;transition:.15s}
button:disabled{opacity:.35;cursor:not-allowed}
#startBtn{background:#3b82f6;color:#fff}
#startBtn:not(:disabled):hover{background:#2563eb}
#stopBtn{background:#374151;color:#fff;display:none}
#stopBtn:not(:disabled):hover{background:#4b5563}
#refreshBtn{background:#1a1a1a;color:#888;border:1px solid #333}
#refreshBtn:hover{color:#e5e5e5}
.log{background:#0a0a0a;border-radius:8px;height:320px;overflow-y:auto;font-family:monospace;font-size:12px;padding:12px}
.log-row{display:flex;gap:8px;padding:4px 0;border-bottom:1px solid #111;align-items:baseline}
.log-row:last-child{border:none}
.badge{font-size:10px;font-weight:600;padding:2px 6px;border-radius:4px;flex-none}
.badge-saved{background:#14532d;color:#4ade80}
.badge-skipped{background:#713f12;color:#facc15}
.badge-error{background:#450a0a;color:#f87171}
.log-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#aaa}
.log-msg{color:#555;flex-none;font-size:11px}
.status-dot{width:8px;height:8px;border-radius:50%;background:#374151;display:inline-block;margin-right:6px}
.status-dot.running{background:#4ade80;animation:pulse 1s infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
a{color:#60a5fa;text-decoration:none;font-size:12px}
a:hover{text-decoration:underline}
</style>
</head>
<body>
<h1>YT Transcript Processor</h1>
<p class="sub">Runs locally — residential IP, never blocked by YouTube</p>

<div class="card">
  <div class="stats">
    <div class="stat"><div class="stat-n total" id="sPending">—</div><div class="stat-l">Pending</div></div>
    <div class="stat"><div class="stat-n saved" id="sSaved">0</div><div class="stat-l">Saved</div></div>
    <div class="stat"><div class="stat-n skipped" id="sSkipped">0</div><div class="stat-l">No captions</div></div>
    <div class="stat"><div class="stat-n failed" id="sFailed">0</div><div class="stat-l">Errors</div></div>
  </div>
  <div class="bar-wrap"><div class="bar" id="bar"></div></div>
  <div class="current" id="current"><span class="status-dot" id="dot"></span><span id="currentText">Ready</span></div>
  <div class="btns">
    <button id="startBtn" onclick="startProcessing()">▶ Start Processing All</button>
    <button id="stopBtn" onclick="stopProcessing()">■ Stop</button>
    <button id="refreshBtn" onclick="loadPending()">↻ Refresh</button>
    <a href="${APP_URL}/videos" target="_blank" style="margin-left:auto;line-height:36px">Open app →</a>
  </div>
</div>

<div class="card">
  <div style="font-size:12px;color:#666;margin-bottom:8px">Activity log</div>
  <div class="log" id="log"><div style="color:#444;padding:8px 0">Waiting to start…</div></div>
</div>

<script>
const APP_URL = '${APP_URL}'
let total = 0, source

function $(id){ return document.getElementById(id) }
function setStats(saved,skipped,failed,pending){
  $('sSaved').textContent = saved
  $('sSkipped').textContent = skipped
  $('sFailed').textContent = failed
  $('sPending').textContent = pending ?? '—'
}
function setBar(done, tot){ $('bar').style.width = tot>0 ? (done/tot*100)+'%' : '0%' }
function setCurrent(text, running){
  $('currentText').textContent = text
  $('dot').className = 'status-dot' + (running ? ' running' : '')
}

async function loadPending(){
  $('startBtn').disabled = true
  $('refreshBtn').disabled = true
  setCurrent('Loading pending videos…', false)
  try {
    const res = await fetch('/api/pending')
    const d = await res.json()
    total = d.count
    $('sPending').textContent = total
    setCurrent(total + ' videos need transcripts', false)
    $('startBtn').disabled = total === 0
    if (total === 0) setCurrent('All videos have transcripts ✓', false)
  } catch(e) {
    setCurrent('Error loading: ' + e.message, false)
  }
  $('refreshBtn').disabled = false
}

async function startProcessing(){
  const res = await fetch('/api/start', {method:'POST'})
  const d = await res.json()
  if (!d.ok){ alert(d.error); return }
  $('startBtn').disabled = true
  $('stopBtn').style.display = 'inline-block'
  $('log').innerHTML = ''
  setStats(0,0,0,total)
  connectSSE()
}

async function stopProcessing(){
  await fetch('/api/stop', {method:'POST'})
  $('stopBtn').style.display = 'none'
  $('startBtn').disabled = false
  setCurrent('Stopped', false)
}

function addLog(row){
  const log = $('log')
  const el = document.createElement('div')
  el.className = 'log-row'
  const badge = row.status==='saved' ? 'saved' : row.status==='skipped' ? 'skipped' : 'error'
  const label = row.status==='saved' ? 'SAVED' : row.status==='skipped' ? 'SKIP' : 'ERR'
  el.innerHTML = \`<span class="badge badge-\${badge}">\${label}</span>
    <span class="log-title" title="\${row.title||row.id}">\${row.title||row.id}</span>
    <span class="log-msg">\${row.msg||''}</span>\`
  log.appendChild(el)
  log.scrollTop = log.scrollHeight
}

function connectSSE(){
  if (source) source.close()
  source = new EventSource('/events')

  source.addEventListener('progress', e => {
    const d = JSON.parse(e.data)
    setStats(d.saved, d.skipped, d.failed, d.remaining)
    setBar(d.done, d.total)
    if (d.currentTitle) setCurrent('Processing: ' + d.currentTitle, d.running)
  })

  source.addEventListener('log', e => { addLog(JSON.parse(e.data)) })

  source.addEventListener('done', e => {
    const d = JSON.parse(e.data)
    source.close()
    $('stopBtn').style.display = 'none'
    $('startBtn').disabled = false
    setCurrent(\`Done — \${d.saved} saved, \${d.skipped} no captions, \${d.failed} errors\`, false)
    loadPending()
  })
}

loadPending()
</script>
</body>
</html>`

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const path = url.pathname

  // SSE stream
  if (path === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    })
    res.write(':\n\n') // keep-alive comment
    sseClients.add(res)
    req.on('close', () => sseClients.delete(res))
    return
  }

  // API routes
  if (path === '/api/pending') {
    try {
      const r = await fetch(`${APP_URL}/api/videos/missing-transcripts?limit=500`)
      const d = await r.json()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ videos: d.videos ?? [], count: d.count ?? 0 }))
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: e.message }))
    }
    return
  }

  if (path === '/api/start' && req.method === 'POST') {
    if (state.running) {
      res.writeHead(409, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: 'Already running' }))
      return
    }
    try {
      const r = await fetch(`${APP_URL}/api/videos/missing-transcripts?limit=500`)
      const d = await r.json()
      const videos = d.videos ?? []
      if (videos.length === 0) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: false, error: 'No videos to process' }))
        return
      }
      state = { running: true, queue: videos, total: videos.length, done: 0, saved: 0, skipped: 0, failed: 0, currentTitle: '' }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, count: videos.length }))
      processQueue() // run async, don't await
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: e.message }))
    }
    return
  }

  if (path === '/api/stop' && req.method === 'POST') {
    state.running = false
    state.queue = []
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  // Serve dashboard
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end(HTML)
})

server.listen(PORT, () => {
  const url = `http://localhost:${PORT}`
  console.log(`\n  YT Transcript Processor running at ${url}\n`)
  // Auto-open browser
  const open = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open'
  execFileAsync(open, [url]).catch(() => {})
})
