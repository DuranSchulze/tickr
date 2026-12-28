const overlay = document.getElementById('loading-overlay')
const frame = document.getElementById('app-frame')
const appUrl = new URL('/app/time-tracker?embed=1', APP_URL)

frame.addEventListener('load', () => {
  overlay.classList.add('hidden')
})

// Relay timer state messages from the iframe to the background service worker
// so it can update the extension badge
window.addEventListener('message', (event) => {
  const isAppFrame = event.source === frame.contentWindow
  const isTrustedOrigin = event.origin === appUrl.origin
  const isTimerState =
    event.data?.type === 'TRACKLY_TIMER_STATE' ||
    event.data?.type === 'CLOCKIFY_TIMER_STATE'

  if (isAppFrame && isTrustedOrigin && isTimerState) {
    chrome.runtime
      .sendMessage({
        type: 'TIMER_UPDATE',
        running: event.data.running,
        elapsedSeconds: event.data.elapsedSeconds,
      })
      .catch(() => {})
  }
})

frame.src = appUrl.href
