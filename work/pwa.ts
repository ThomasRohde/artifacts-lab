import type { BrowserInstall } from '../src/shared/types'

type Prompt = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
type Post = (path: string, value: unknown) => Promise<any>
const mode = matchMedia('(display-mode: standalone)')
const scheme = matchMedia('(prefers-color-scheme: dark)')

// Never persist a bearer token. A fresh installed window proves that it
// belongs to this browser, and can only rejoin a live, unrevoked session.
async function device(enroll: boolean): Promise<CryptoKeyPair | undefined> {
  // A normal browser tab with no previous install needs no persistent state.
  if (!enroll && !(await indexedDB.databases()).some((db) => db.name === 'artifacts-lab-window')) return
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('artifacts-lab-window', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('device')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(Error('Device unavailable'))
  })
  try {
    const keys = await new Promise<CryptoKeyPair | undefined>((resolve, reject) => {
      const read = db.transaction('device').objectStore('device').get('key')
      read.onsuccess = () => resolve(read.result)
      read.onerror = () => reject(read.error)
    })
    if (keys || !enroll) return keys
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
      'verify',
    ])
    await new Promise<void>((resolve, reject) => {
      const write = db.transaction('device', 'readwrite')
      write.oncomplete = () => resolve()
      write.onabort = () => reject(write.error)
      write.objectStore('device').add(pair, 'key')
    })
    return pair
  } finally {
    db.close()
  }
}
function encode(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
}
async function identity(pair: CryptoKeyPair) {
  return encode(await crypto.subtle.exportKey('raw', pair.publicKey))
}
export function browserApp(post: Post) {
  let prompt: Prompt | undefined
  let authorized = false
  let state: ReturnType<BrowserInstall['snapshot']> = {
    install: mode.matches ? 'standalone' : 'menu',
    guide: 'preparing',
    linked: false,
  }
  const changes = new Set<() => void>()
  const channel = new BroadcastChannel('artifacts-lab-window')
  function update(partial: Partial<typeof state>) {
    state = { ...state, ...partial }
    for (const fn of changes) fn()
  }
  async function link(enroll: boolean) {
    if (!authorized) return
    try {
      const pair = await device(enroll)
      if (!pair || !authorized) return
      const { linked } = await post('/window/link', { id: await identity(pair) })
      if (!linked || !authorized) return
      update({ linked: true })
      // Only a wake-up signal. Every window must still prove possession.
      channel.postMessage('ready')
    } catch {
      // The terminal handoff also works with device storage turned off.
      update({ linked: false })
    }
  }
  let enrollment: Promise<void> | undefined
  function enrollOnce() {
    // The prompt, appinstalled and display-mode signals can arrive together.
    enrollment ??= link(true).finally(() => {
      enrollment = undefined
    })
  }
  function installed() {
    prompt = undefined
    update({ install: mode.matches ? 'standalone' : 'installed' })
    if (!state.linked) enrollOnce()
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    if (mode.matches) return
    event.preventDefault()
    prompt = event as Prompt
    update({ install: 'available' })
  })
  window.addEventListener('appinstalled', installed)
  const related = (
    navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<{ platform: string; id?: string }[]>
    }
  ).getInstalledRelatedApps
  if (related && !mode.matches) {
    void related
      .call(navigator)
      .then((apps) => {
        if (apps.some((x) => x.platform === 'webapp' && x.id === location.origin + '/')) installed()
      })
      .catch(() => {})
  }
  mode.addEventListener('change', () => {
    if (mode.matches) installed()
    else update({ install: 'menu' })
  })
  const api: BrowserInstall = {
    snapshot: () => state,
    onChange(fn) {
      changes.add(fn)
      return () => changes.delete(fn)
    },
    async install() {
      const offer = prompt
      if (!offer) return
      prompt = undefined
      update({ install: 'prompting' })
      try {
        await offer.prompt()
        if ((await offer.userChoice).outcome === 'accepted') installed()
      } finally {
        if (state.install === 'prompting') update({ install: 'menu' })
      }
    },
  }
  async function offlineGuide() {
    try {
      const registration = await navigator.serviceWorker.register('/lab-worker.js', {
        scope: '/',
        updateViaCache: 'none',
      })
      const worker = registration.installing || registration.active
      if (!worker) throw Error()
      const report = () => {
        if (worker.state === 'activated' || (worker.state === 'redundant' && registration.active))
          update({ guide: 'ready' })
        else if (worker.state === 'redundant') update({ guide: 'unavailable' })
      }
      worker.addEventListener('statechange', report)
      report()
    } catch {
      update({ guide: 'unavailable' })
    }
  }
  async function resume() {
    if (!mode.matches) return
    try {
      const pair = await device(false)
      if (!pair) return
      const id = await identity(pair)
      const { challenge } = await post('/window/challenge', { id })
      if (typeof challenge !== 'string' || !/^artifacts-lab\/standalone\/[\w-]{43}$/.test(challenge))
        return
      const signature = encode(
        await crypto.subtle.sign(
          { name: 'ECDSA', hash: 'SHA-256' },
          pair.privateKey,
          new TextEncoder().encode(challenge),
        ),
      )
      const { key } = await post('/window/resume', { id, challenge, signature })
      if (key) update({ linked: true })
      return key as string | undefined
    } catch {
      return undefined
    }
  }
  let lastIssues: Set<string> | undefined
  let alerts = false
  let sending = Promise.resolve()
  const tag = 'lab-attention'
  const clearAlerts = () => {
    sending = sending
      .then(async () => {
        const worker = await navigator.serviceWorker?.getRegistration()
        for (const note of (await worker?.getNotifications({ tag })) || []) note.close()
      })
      .catch(() => {})
  }
  document.addEventListener('visibilitychange', () => {
    if (mode.matches && alerts && !document.hidden) clearAlerts()
  })
  return {
    api,
    mode,
    scheme,
    channel,
    resume,
    connected() {
      authorized = true
      if (!state.linked) {
        if (mode.matches || state.install === 'installed') enrollOnce()
        else void link(false)
      }
      void offlineGuide()
    },
    attention(issues: { id: string }[], enabled: boolean) {
      if (!mode.matches || !authorized) return
      const count = issues.length
      if (count !== lastIssues?.size) {
        if (count) void navigator.setAppBadge?.(count).catch(() => {})
        else void navigator.clearAppBadge?.().catch(() => {})
      }
      const previous = lastIssues
      lastIssues = new Set(issues.map((issue) => issue.id))
      if (alerts && (!enabled || (!count && previous?.size))) clearAlerts()
      alerts = enabled
      // Only new needs-attention items in a minimized or background window.
      // No push service, app names, issue strings or payloads on the lock screen.
      if (!enabled || !previous || !document.hidden || !issues.some((x) => !previous.has(x.id))) return
      sending = sending
        .then(async () => {
          const worker = await navigator.serviceWorker?.getRegistration()
          if (
            !worker ||
            !authorized ||
            !document.hidden ||
            !alerts ||
            Notification.permission !== 'granted'
          )
            return
          await worker.showNotification('Artifacts Lab', {
            body:
              count === 1
                ? 'One item needs attention in Activity.'
                : count + ' items need attention in Activity.',
            tag,
            icon: '/lab-192.png',
            silent: true,
          })
        })
        .catch(() => {})
    },
    disconnected() {
      if (alerts) clearAlerts()
      alerts = false
      lastIssues = undefined
      authorized = false
      update({ linked: false })
      void navigator.clearAppBadge?.().catch(() => {})
    },
    theme(setting: string) {
      const dark = setting === 'System' ? scheme.matches : setting === 'Dark'
      const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      if (meta) meta.content = dark ? '#1b1c20' : '#faf9f6'
      return dark ? 'dark' : 'light'
    },
  }
}
