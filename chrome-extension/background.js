/**
 * background.js — Service worker managing the auto-capture queue.
 *
 * Flow:
 *  1. Popup sends { type: 'start_queue', videos: [{id, title}] }
 *  2. Worker opens a YouTube tab for the first video
 *  3. content.js in that tab extracts + saves transcript,
 *     then sends { type: 'capture_done', videoId, wordCount, skipped }
 *  4. Worker closes the tab, opens the next one
 *  5. Worker broadcasts progress to popup via { type: 'progress', ... }
 */

const STATE_KEY = 'capture_state'

let state = {
  queue: [],       // [{id, title}] remaining
  total: 0,
  done: 0,
  failed: 0,
  skipped: 0,
  running: false,
  currentTabId: null,
}

async function saveState() {
  await chrome.storage.session.set({ [STATE_KEY]: state })
}

async function loadState() {
  const result = await chrome.storage.session.get(STATE_KEY)
  if (result[STATE_KEY]) state = result[STATE_KEY]
}

function broadcastProgress() {
  chrome.runtime.sendMessage({
    type: 'progress',
    total: state.total,
    done: state.done,
    failed: state.failed,
    skipped: state.skipped,
    running: state.running,
    remaining: state.queue.length,
    currentTitle: state.queue[0]?.title ?? null,
  }).catch(() => {}) // popup may be closed — ignore
}

async function openNextVideo() {
  if (state.queue.length === 0) {
    state.running = false
    state.currentTabId = null
    await saveState()
    broadcastProgress()
    return
  }

  const video = state.queue[0]
  const url = `https://www.youtube.com/watch?v=${video.id}`

  const tab = await chrome.tabs.create({ url, active: false })
  state.currentTabId = tab.id
  await saveState()
  broadcastProgress()

  // Wait for the tab to finish loading, then trigger capture
  chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
    if (tabId !== tab.id || info.status !== 'complete') return
    chrome.tabs.onUpdated.removeListener(listener)
    // Give page scripts a moment to initialise
    setTimeout(() => {
      chrome.tabs.sendMessage(tab.id, { type: 'auto_capture' }).catch(() => {
        // content.js not ready — it will self-trigger anyway via run()
      })
    }, 2000)
  })

  // Safety timeout — if content.js doesn't respond in 30s, move on
  setTimeout(async () => {
    if (state.currentTabId === tab.id && state.running) {
      console.warn(`[YT Capture] Timeout on ${video.id} — skipping`)
      state.skipped++
      state.done++
      state.queue.shift()
      try { await chrome.tabs.remove(tab.id) } catch { /* already closed */ }
      state.currentTabId = null
      await saveState()
      broadcastProgress()
      openNextVideo()
    }
  }, 30_000)
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  ;(async () => {
    await loadState()

    if (msg.type === 'start_queue') {
      if (state.running) { sendResponse({ ok: false, reason: 'already running' }); return }
      state.queue = msg.videos
      state.total = msg.videos.length
      state.done = 0
      state.failed = 0
      state.skipped = 0
      state.running = true
      state.currentTabId = null
      await saveState()
      sendResponse({ ok: true })
      openNextVideo()
      return
    }

    if (msg.type === 'capture_done') {
      // Sent by content.js after saving (or failing) a transcript
      const { tabId, success, skipped } = msg
      if (skipped) state.skipped++
      else if (success) { /* counted in done */ }
      else state.failed++

      state.done++
      state.queue.shift()

      try { await chrome.tabs.remove(tabId) } catch { /* already closed */ }
      state.currentTabId = null
      await saveState()
      broadcastProgress()

      if (state.running && state.queue.length > 0) {
        // Small pause between videos so we don't hammer YouTube
        setTimeout(openNextVideo, 1500)
      } else {
        state.running = false
        await saveState()
        broadcastProgress()
      }
      return
    }

    if (msg.type === 'get_state') {
      sendResponse(state)
      return
    }

    if (msg.type === 'stop_queue') {
      state.running = false
      state.queue = []
      if (state.currentTabId) {
        try { await chrome.tabs.remove(state.currentTabId) } catch { /* ok */ }
        state.currentTabId = null
      }
      await saveState()
      broadcastProgress()
      sendResponse({ ok: true })
      return
    }
  })()
  return true // keep channel open for async response
})

// ── Scheduled auto-processing ──────────────────────────────────────────────────
const API_URL = 'https://youtubeintelligent-scraper.netlify.app'
const ALARM_NAME = 'yt-transcript-auto'

async function autoProcess() {
  await loadState()
  if (state.running) return // already processing, skip this tick

  try {
    const res = await fetch(`${API_URL}/api/videos/missing-transcripts?limit=200`)
    if (!res.ok) return
    const { videos } = await res.json()
    if (!videos || videos.length === 0) return

    console.log(`[YT Capture] Auto-processing ${videos.length} videos...`)
    state.queue = videos
    state.total = videos.length
    state.done = 0
    state.failed = 0
    state.skipped = 0
    state.running = true
    state.currentTabId = null
    await saveState()
    openNextVideo()
  } catch (e) {
    console.warn('[YT Capture] Auto-process check failed:', e.message)
  }
}

// Create alarm on install / service worker restart
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { delayInMinutes: 1, periodInMinutes: 60 })
  console.log('[YT Capture] Scheduled auto-processing every 60 minutes')
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) autoProcess()
})
