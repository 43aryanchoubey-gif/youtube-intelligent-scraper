const API_URL = 'https://youtubeintelligent-scraper.netlify.app'

const startBtn = document.getElementById('startBtn')
const stopBtn = document.getElementById('stopBtn')
const missingCount = document.getElementById('missingCount')
const progressSection = document.getElementById('progressSection')
const progressFill = document.getElementById('progressFill')
const statDone = document.getElementById('statDone')
const statSkipped = document.getElementById('statSkipped')
const statFailed = document.getElementById('statFailed')
const currentTitle = document.getElementById('currentTitle')
const idleMsg = document.getElementById('idleMsg')

let pendingVideos = []

function updateUI(state) {
  if (!state || !state.running && state.done === 0) {
    progressSection.style.display = 'none'
    stopBtn.style.display = 'none'
    idleMsg.style.display = 'none'
    return
  }

  progressSection.style.display = 'block'

  const pct = state.total > 0 ? Math.round((state.done / state.total) * 100) : 0
  progressFill.style.width = pct + '%'
  statDone.textContent = state.done - state.skipped - state.failed
  statSkipped.textContent = state.skipped
  statFailed.textContent = state.failed
  currentTitle.textContent = state.currentTitle ? `Processing: ${state.currentTitle}` : ''

  if (state.running) {
    startBtn.disabled = true
    startBtn.textContent = `Running… (${state.remaining} left)`
    stopBtn.style.display = 'block'
    idleMsg.style.display = 'none'
  } else {
    startBtn.disabled = false
    startBtn.textContent = 'Start Auto-Capture'
    stopBtn.style.display = 'none'
    if (state.done > 0) {
      idleMsg.style.display = 'block'
      idleMsg.textContent = `Finished — ${state.done - state.skipped - state.failed} saved, ${state.skipped} skipped`
    }
  }
}

async function loadMissingCount() {
  try {
    const res = await fetch(`${API_URL}/api/videos/missing-transcripts?limit=200`)
    const data = await res.json()
    pendingVideos = data.videos ?? []
    const n = pendingVideos.length
    missingCount.innerHTML = `${n}<small> video${n !== 1 ? 's' : ''}</small>`
    startBtn.disabled = n === 0
    if (n === 0) startBtn.textContent = 'Nothing to process'
  } catch {
    missingCount.innerHTML = `?<small> (offline?)</small>`
  }
}

async function loadCurrentState() {
  try {
    const state = await chrome.runtime.sendMessage({ type: 'get_state' })
    updateUI(state)
    if (state?.running) {
      startBtn.disabled = true
      startBtn.textContent = `Running… (${state.remaining} left)`
      stopBtn.style.display = 'block'
    }
  } catch { /* background not ready */ }
}

startBtn.addEventListener('click', async () => {
  if (pendingVideos.length === 0) return
  startBtn.disabled = true
  startBtn.textContent = 'Starting…'
  idleMsg.style.display = 'none'

  try {
    await chrome.runtime.sendMessage({ type: 'start_queue', videos: pendingVideos })
    stopBtn.style.display = 'block'
    progressSection.style.display = 'block'
  } catch (e) {
    startBtn.disabled = false
    startBtn.textContent = 'Start Auto-Capture'
    console.error(e)
  }
})

stopBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'stop_queue' })
  stopBtn.style.display = 'none'
  startBtn.disabled = false
  startBtn.textContent = 'Start Auto-Capture'
  await loadMissingCount()
})

// Listen for progress updates from background
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'progress') {
    updateUI(msg)
    if (!msg.running) loadMissingCount() // refresh count when done
  }
})

// Init
loadMissingCount()
loadCurrentState()
