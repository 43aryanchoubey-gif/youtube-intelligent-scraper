/**
 * content.js — Runs on every youtube.com/watch page.
 *
 * Two modes:
 *  1. Auto-capture (opened by background.js queue): extract + save + notify background to close tab
 *  2. Normal browsing: silently capture and save, show toast on success
 */

const API_URL = 'https://youtubeintelligent-scraper.netlify.app'

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
}

function parseJson3(data) {
  return (data.events ?? [])
    .flatMap(e => e.segs ?? [])
    .map(s => (s.utf8 ?? '').replace(/\n/g, ' '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseXml(xml) {
  const segs = []
  for (const m of xml.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) {
    const d = decodeEntities(m[1].trim())
    if (d) segs.push(d)
  }
  return segs.join(' ')
}

function showToast(message, colour = '#16a34a') {
  const el = document.createElement('div')
  el.textContent = message
  el.style.cssText = `
    position:fixed;bottom:24px;right:24px;z-index:99999;
    background:${colour};color:#fff;font-size:13px;font-family:sans-serif;
    padding:10px 16px;border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.3);
    transition:opacity .4s;pointer-events:none;
  `
  document.body.appendChild(el)
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 400) }, 3500)
}

async function getTranscript(videoId) {
  // Try timedtext JSON3 first (fastest, no parsing needed)
  for (const lang of ['en', 'en-US', 'a.en']) {
    try {
      const url = `https://www.youtube.com/api/timedtext?v=${videoId}&lang=${lang}&fmt=json3&xorp=true&xoaf=5&hl=en`
      const res = await fetch(url)
      if (!res.ok) continue
      const data = await res.json()
      if (!data.events?.length) continue
      const text = parseJson3(data)
      if (text) return text
    } catch { continue }
  }

  // Fall back to caption tracks from ytInitialPlayerResponse (already in page)
  const pr = window.ytInitialPlayerResponse
  if (!pr?.captions?.playerCaptionsTracklistRenderer) return null
  const tracks = pr.captions.playerCaptionsTracklistRenderer.captionTracks ?? []
  if (!tracks.length) return null

  const track = tracks.find(t => t.languageCode === 'en' && t.kind !== 'asr')
    ?? tracks.find(t => t.languageCode === 'en')
    ?? tracks.find(t => t.languageCode?.startsWith('en'))
    ?? tracks[0]

  try {
    const res = await fetch(track.baseUrl + '&fmt=json3')
    if (res.ok) {
      const data = await res.json()
      const text = parseJson3(data)
      if (text) return text
    }
  } catch { /* try xml */ }

  try {
    const res = await fetch(track.baseUrl)
    if (res.ok) {
      const xml = await res.text()
      const text = parseXml(xml).replace(/\s+/g, ' ').trim()
      if (text) return text
    }
  } catch { /* no captions */ }

  return null
}

async function captureAndSave(videoId, autoMode = false) {
  try {
    const text = await getTranscript(videoId)

    if (!text) {
      if (autoMode) {
        chrome.runtime.sendMessage({ type: 'capture_done', tabId: null, success: false, skipped: true })
      }
      return
    }

    const res = await fetch(`${API_URL}/api/transcripts/bookmarklet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId, text }),
    })

    const d = await res.json()

    if (res.ok) {
      if (autoMode) {
        chrome.runtime.sendMessage({ type: 'capture_done', tabId: null, success: true, wordCount: d.wordCount, skipped: false })
      } else {
        showToast(`✓ Transcript saved (${d.wordCount?.toLocaleString()} words)`)
      }
    } else {
      if (autoMode) {
        chrome.runtime.sendMessage({ type: 'capture_done', tabId: null, success: false, skipped: false })
      }
    }
  } catch {
    if (autoMode) {
      chrome.runtime.sendMessage({ type: 'capture_done', tabId: null, success: false, skipped: false })
    }
  }
}

// Check if this tab was opened by the background queue
function isAutoMode() {
  return new URLSearchParams(location.search).has('_ytcapture')
}

async function run() {
  const videoId = new URLSearchParams(location.search).get('v')
  if (!videoId) return

  // Wait for ytInitialPlayerResponse to be populated
  await new Promise(r => setTimeout(r, 1500))

  // Background service worker may also trigger this via message
  // but we check the URL param for tabs opened by the queue
  await captureAndSave(videoId, false)
}

// Listen for 'auto_capture' message from background.js
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'auto_capture') {
    const videoId = new URLSearchParams(location.search).get('v')
    if (!videoId) {
      sendResponse({ ok: false })
      return
    }
    ;(async () => {
      await new Promise(r => setTimeout(r, 1500))
      await captureAndSave(videoId, true)
      sendResponse({ ok: true })
    })()
    return true
  }
})

// Run on initial page load (normal browsing mode — silent save + toast)
run()

// YouTube is a SPA — detect navigation to new videos
let lastVideoId = new URLSearchParams(location.search).get('v')
const observer = new MutationObserver(() => {
  const currentVideoId = new URLSearchParams(location.search).get('v')
  if (currentVideoId && currentVideoId !== lastVideoId) {
    lastVideoId = currentVideoId
    run()
  }
})
observer.observe(document.body, { childList: true, subtree: true })
