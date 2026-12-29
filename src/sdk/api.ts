import { collectionAPI } from './collection'
import { contracts } from '../contracts/catalog'
import { CapabilityError } from '../contracts/errors'
type Bridge = {
  env: Lab['env']
  request: (
    id: string,
    input: unknown,
    key: number,
    timeoutMs: number,
    onDelta?: (s: string) => void,
    ifGranted?: boolean,
  ) => Promise<any>
  cancel: (key: number) => void
  watch: (event: string, callback: (key: string) => void) => () => void
}
export function createAPI(bridge: Bridge) {
  const root: any = { env: bridge.env }
  let seq = 0
  for (const def of contracts) {
    const paths = def.path.split('.'),
      member = paths.pop()!
    const group = paths.reduce((o, k) => (o[k] ??= Object.create(null)), root)
    group[member] = async (...args: any[]) => {
      const positional = def.positional
      const arity = positional?.length ?? (Object.keys(def.input.properties || {}).length ? 1 : 0)
      const native = def.id === 'pc.execute' || def.id === 'pc.run'
      const {
        signal,
        onDelta,
        onProgress,
        ifGranted,
        timeoutMs = native ? 1800000 : 120000,
      }: LabOptions = args[arity] || {}
      const input = positional
        ? Object.fromEntries(positional.flatMap((k, i) => (args[i] === undefined ? [] : [[k, args[i]]])))
        : arity
          ? (args[0] ?? {})
          : {}
      if (signal?.aborted) throw new CapabilityError('CANCELLED')
      const key = ++seq,
        cancel = () => bridge.cancel(key)
      signal?.addEventListener('abort', cancel, { once: true })
      try {
        const r = await bridge.request(
          def.id,
          input,
          key,
          timeoutMs,
          native && (onProgress || onDelta)
            ? (s) => {
                const event = JSON.parse(s)
                onProgress?.(event)
                if (event.type === 'stdout') onDelta?.(event.text)
              }
            : onDelta,
          !!ifGranted,
        )
        if (r.error) throw new CapabilityError(r.code || 'FAILED', r.error)
        return r.value
      } finally {
        signal?.removeEventListener('abort', cancel)
      }
    }
  }
  root.data.collection = (name: string) => collectionAPI(root.data, name)
  root.data.watch = (fn: (k: string) => void) => bridge.watch('storage', fn)
  root.connections.watchAccess = (fn: () => void) => bridge.watch('connection-access', fn)
  root.app.on = (event: string, callback: () => void) => {
    const name = event === 'closing' ? 'pagehide' : event === 'theme' ? 'lab-theme' : event
    window.addEventListener(name, callback)
    return () => window.removeEventListener(name, callback)
  }
  let initialView: string | undefined
  const visit = new Set<(publication: string) => void>()
  root.app.onOpen = (fn: (publication: string) => void) => {
    visit.add(fn)
    if (initialView) {
      const current = initialView
      initialView = undefined
      fn(current)
    }
    return () => {
      visit.delete(fn)
    }
  }
  root.events ??= {}
  root.events.subscribe = (callback: (event: string) => void) => bridge.watch('event', callback)
  bridge.watch('event', (event) => {
    if (event.startsWith('open:')) {
      const view = event.slice(5)
      if (!visit.size) initialView = view
      for (const show of visit) show(view)
      return
    }
    if (!event.startsWith('toast:')) return
    const n = document.createElement('div')
    n.setAttribute('role', 'status')
    n.style.cssText =
      'position:fixed;z-index:100000;bottom:15px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);border-radius:8px;padding:8px 14px;max-width:90%;pointer-events:none'
    n.textContent = event.slice(6)
    document.body.appendChild(n)
    setTimeout(() => n.remove(), 3400)
  })
  root.datasets.open = (name: string, version = 1, provider?: string) => {
    const ref = { name, version, ...(provider ? { provider } : {}) }
    return {
      read: (filter: object = {}, options?: LabOptions) =>
        root.datasets.read({ ...filter, ...ref }, options),
      write: (rows: unknown[], revision: number, mode = 'append', options?: LabOptions) =>
        root.datasets.write({ ...ref, mode, revision, rows }, options),
      subscribe: (fn: () => void) =>
        root.events.subscribe((event: string) => {
          if (event === 'dataset:' + name) fn()
        }),
    }
  }
  root.actions.bind =
    (name: string, version = 1, provider?: string) =>
    (input: unknown, options?: LabOptions) =>
      root.actions.invoke({ name, version, input, ...(provider ? { provider } : {}) }, options)
  return root as Lab & { data: Lab_data }
}
