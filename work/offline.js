void navigator.clearAppBadge?.().catch(() => {})
const statusLine = document.querySelector('[role=status]')
const copy = document.getElementById('copy')
document.getElementById('port').textContent = 'npx artifacts-lab --port ' + location.port
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(document.querySelector('code').textContent)
    copy.textContent = 'Copied'
    setTimeout(() => (copy.textContent = 'Copy command'), 2000)
  } catch {
    const selection = getSelection()
    selection.selectAllChildren(document.querySelector('code'))
    statusLine.textContent = 'Press Ctrl+C to copy the selected command.'
  }
}
let checking = false
async function retry(manual = false) {
  if (document.hidden && !manual) return
  if (manual) statusLine.textContent = 'Looking for Lab…'
  if (checking) return
  checking = true
  try {
    const reply = await fetch('/ready', {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    })
    if (reply.ok && (await reply.json()).app === 'artifacts-lab') {
      location.reload()
      return
    }
  } catch {}
  checking = false
  if (manual || statusLine.textContent === 'Looking for Lab…')
    statusLine.textContent = 'Still waiting for Lab. Check that the terminal is running.'
}
document.getElementById('retry').onclick = () => retry(true)
document.addEventListener('visibilitychange', () => retry())
window.addEventListener('online', () => retry())
setInterval(() => retry(), 4000)
