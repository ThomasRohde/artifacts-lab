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
  let started = false
  port.onmessage = ({ data }) => {
    if (data.start && !started) {
      started = true
      channel.env = data.env
      Object.assign(window, { labChannel: channel })
      const style = document.createElement('style')
      style.textContent = data.css
      document.head.append(style)
      const script = document.createElement('script')
      script.src = '/runtime.js'
      script.onload = () => {
        const app = document.createElement('script')
        app.textContent = data.js
        document.body.append(app)
      }
      document.body.append(script)
    } else if (data.watch) listeners.get(data.watch)?.forEach((f) => f(data.value))
    else if (data.delta) pending.get(data.key)?.onDelta?.(data.delta)
    else if (data.result) {
      pending.get(data.key)?.resolve(data.result)
      pending.delete(data.key)
    }
  }
  port.start()
})
