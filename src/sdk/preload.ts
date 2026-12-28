import { contextBridge, ipcRenderer } from 'electron'
const options = JSON.parse(
  decodeURIComponent(process.argv.find((arg) => arg.startsWith('--lab-view='))!.slice(11)),
)
contextBridge.exposeInMainWorld('labChannel', {
  env: options.env,
  async request(
    id: string,
    input: unknown,
    key: number,
    timeout: number,
    onDelta?: (s: string) => void,
    ifGranted = false,
  ) {
    const listener = (_: unknown, seq: number, s: string) => {
      if (seq === key) onDelta?.(s)
    }
    if (onDelta) ipcRenderer.on('lab:delta', listener)
    try {
      return await ipcRenderer.invoke('lab:capability', 'invoke', [id, input, key, timeout, ifGranted])
    } finally {
      if (onDelta) ipcRenderer.off('lab:delta', listener)
    }
  },
  cancel: (key: number) => {
    void ipcRenderer.invoke('lab:capability', 'cancel', [key])
  },
  watch(event: string, callback: (k: string) => void) {
    if (!['storage', 'connection-access', 'event'].includes(event)) throw Error('Unknown event')
    const listener = (_: unknown, key: string) => callback(key)
    ipcRenderer.on('lab:' + event, listener)
    return () => {
      ipcRenderer.off('lab:' + event, listener)
    }
  },
})
let selecting = false
// Isolated world reports genuine activation. App scripts cannot post IPC.
for (const name of ['click', 'keydown'])
  window.addEventListener(
    name,
    (e) => {
      if (!e.isTrusted || selecting || options.env.preview) return
      if (
        e instanceof KeyboardEvent &&
        (e.repeat ||
          (!['Enter', ' '].includes(e.key) &&
            !(e.ctrlKey && ['c', 'o', 's'].includes(e.key.toLowerCase()))))
      )
        return
      ipcRenderer.send('lab:gesture')
    },
    true,
  )
function state(on: boolean) {
  selecting = on
  document.documentElement.toggleAttribute('data-lab-pick', on)
}
ipcRenderer.on('lab:pick', (_, on) => state(on))
ipcRenderer.on('lab:theme', (_, theme) => {
  document.documentElement.dataset.theme = theme
  window.dispatchEvent(new Event('lab-theme'))
})
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' && selecting) {
      e.preventDefault()
      state(false)
      ipcRenderer.send('lab:selection', null)
    }
  },
  true,
)
function describe(node: Element) {
  const parts = []
  for (let n: Element | null = node; n && parts.length < 5; n = n.parentElement) {
    const tag = n.tagName.toLowerCase()
    if (n.id) {
      parts.unshift('#' + CSS.escape(n.id))
      break
    }
    parts.unshift(
      tag +
        ':nth-child(' +
        (n.parentElement ? Array.from(n.parentElement.children).indexOf(n) + 1 : 1) +
        ')',
    )
  }
  return {
    path: parts.join(' > ').slice(0, 350),
    tag: node.tagName.slice(0, 30),
    text: (node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 200),
  }
}
window.addEventListener(
  'click',
  (e) => {
    if (!(e.target instanceof Element)) return
    const target = e.target
    if (selecting) {
      e.preventDefault()
      e.stopImmediatePropagation()
      state(false)
      ipcRenderer.send('lab:selection', describe(target))
    } else if (target.closest('input[type=file],a[download]')) e.preventDefault()
  },
  true,
)
for (const name of ['dragover', 'drop'])
  window.addEventListener(
    name,
    (e) => {
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )
window.addEventListener('error', (e) => {
  if (e.message) ipcRenderer.send('lab:diagnostic', String(e.message).slice(0, 800))
})
window.addEventListener('unhandledrejection', (e) =>
  ipcRenderer.send('lab:diagnostic', String(e.reason).slice(0, 800)),
)
window.addEventListener('mount-error', (e) =>
  ipcRenderer.send('lab:diagnostic', String((e as CustomEvent).detail).slice(0, 800)),
)
window.addEventListener('DOMContentLoaded', () => {
  const style = document.createElement('style')
  style.textContent =
    '[data-lab-pick] * {cursor:crosshair!important}[data-lab-pick] *:hover:not(:has(:hover)){outline:3px solid #3475ff!important;outline-offset:-2px!important;background-color:#3475ff14!important}'
  document.head.append(style)
  if (!options.env.preview) {
    // Watch only the visible app shell. Updating a chart or typing in a field
    // should not cause the operating system to repaint the title bar.
    const root = document.getElementById('root')
    if (!root) return
    let pending = false
    const update = () => {
      if (pending) return
      pending = true
      window.setTimeout(() => {
        pending = false
        observe()
        ipcRenderer.send('lab:surface')
      }, 130)
    }
    const observer = new MutationObserver(update)
    function observe() {
      observer.disconnect()
      observer.observe(root!, { childList: true })
      for (const node of [
        document.documentElement,
        document.body,
        root!.firstElementChild,
        root!.querySelector('header,[role=banner]'),
      ])
        if (node)
          observer.observe(node, {
            attributes: true,
            attributeFilter: ['class', 'style', 'data-theme', 'data-mode'],
          })
    }
    window.addEventListener('resize', update)
    observe()
  }
})
// Best effort only. Do not copy passwords, selected files or arbitrary page state.
function fields() {
  return Array.from(
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input,textarea,select',
    ),
  )
    .filter((n) => !['password', 'file', 'hidden'].includes(n.type))
    .slice(0, 50)
}
ipcRenderer.on('lab:remember', () => {
  const data = fields().map((n) => ({
    id: n.id || n.name,
    type: n.type,
    value: n.value.slice(0, 4000),
    checked: n instanceof HTMLInputElement && n.checked,
  }))
  ipcRenderer.send('lab:remembered', { x: scrollX, y: scrollY, data })
})
ipcRenderer.on('lab:restore', (_, memory) => {
  if (!memory) return
  const nodes = fields()
  for (const [index, v] of memory.data.entries()) {
    const n = nodes[index]
    if (!n || n.type !== v.type || v.id !== (n.id || n.name)) continue
    if (n.type === 'checkbox' || n.type === 'radio') continue
    if (n.value !== v.value && v.value) {
      n.value = v.value
      n.dispatchEvent(new Event(n.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    }
  }
  scrollTo(memory.x, memory.y)
})
