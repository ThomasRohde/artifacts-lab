import { describe, exercise } from '../src/shared/preview-dom'
// Runs in the opaque-origin guest. The privileged window owns the other port.
addEventListener('message', function init(e) {
  if (e.source !== parent || e.data !== 'lab:start' || e.ports.length !== 1) return
  removeEventListener('message', init)
  const port = e.ports[0],
    pending = new Map(),
    listeners = new Map<string, Set<Function>>()
  const channel = {
    env: {},
    request(
      id: string,
      input: unknown,
      key: number,
      timeout: number,
      onDelta?: Function,
      ifGranted = false,
    ) {
      return new Promise((resolve) => {
        pending.set(key, { resolve, onDelta })
        port.postMessage({ method: 'invoke', args: [id, input, key, timeout, ifGranted] })
      })
    },
    cancel(key: number) {
      port.postMessage({ method: 'cancel', args: [key] })
    },
    watch(event: string, callback: Function) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(callback)
      return () => listeners.get(event)!.delete(callback)
    },
  }
  let selecting = false
  const pick = (value: boolean) => {
    selecting = value
    document.documentElement.toggleAttribute('data-lab-pick', value)
  }
  function choose(node: Element | null) {
    pick(false)
    port.postMessage({ selection: node ? describe(node) : null })
  }
  addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && selecting) {
        e.preventDefault()
        choose(null)
      }
    },
    true,
  )
  addEventListener(
    'click',
    (e) => {
      if (!(e.target instanceof Element)) return
      if (selecting) {
        e.preventDefault()
        e.stopImmediatePropagation()
        choose(e.target)
      } else if (e.target.closest('input[type=file],a[download]')) e.preventDefault()
    },
    true,
  )
  for (const name of ['drop', 'dragover'])
    addEventListener(
      name,
      (e) => {
        e.preventDefault()
        e.stopImmediatePropagation()
      },
      true,
    )
  const report = (error: unknown) =>
    port.postMessage({ problem: String(error || 'Preview error').slice(0, 800) })
  addEventListener('error', (e) => report(e.message))
  addEventListener('unhandledrejection', (e) => report(e.reason))
  addEventListener('mount-error', (e) => report((e as CustomEvent).detail))
  let started = false
  port.onmessage = ({ data }) => {
    if (data.start && !started) {
      started = true
      channel.env = data.env
      Object.assign(window, { labChannel: channel })
      const style = document.createElement('style')
      style.textContent =
        data.css +
        '\n[data-lab-pick] * {cursor:crosshair!important}[data-lab-pick] *:hover:not(:has(:hover)){outline:3px solid #3475ff!important;outline-offset:-2px!important}'
      document.head.append(style)
      const script = document.createElement('script')
      script.src = '/runtime.js'
      script.onload = () => {
        const app = document.createElement('script')
        app.textContent = data.js
        document.body.append(app)
        if (data.test)
          void exercise(data.test.checks, data.test.interactions || []).then(
            (missing) => port.postMessage({ missing }),
            report,
          )
      }
      document.body.append(script)
    } else if (typeof data.pick === 'boolean') pick(data.pick)
    else if (data.theme) {
      document.documentElement.dataset.theme = data.theme
      dispatchEvent(new Event('lab-theme'))
    } else if (data.watch) listeners.get(data.watch)?.forEach((f) => f(data.value))
    else if (data.delta) pending.get(data.key)?.onDelta?.(data.delta)
    else if (data.result) {
      pending.get(data.key)?.resolve(data.result)
      pending.delete(data.key)
    }
  }
  port.start()
})
