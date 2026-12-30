import './work.css'
import { Documents } from './documents'
import { browserApp } from './pwa'
const tab = crypto.randomUUID()
let auth = sessionStorage.getItem('work-session') || ''
const listeners = new Set<(e: any) => void>()
const emit = (event: any) => listeners.forEach((fn) => fn(event))
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const request = (path: string, data: unknown) =>
  fetch(path, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    headers: {
      'Content-Type': 'application/json',
      'X-Lab-Work': '4',
      'X-Lab-Tab': tab,
      Authorization: 'Bearer ' + auth,
    },
    body: JSON.stringify(data),
  })
async function json(path: string, data: unknown) {
  const r = await request(path, data),
    result = await r.json()
  if (!r.ok) throw Error(result.error || 'Lab is unavailable')
  return result
}
const pwa = browserApp(json)
let appearance = 'System'
const rpc = async (key: string, value: unknown = null) => {
  const result = (await json('/call', { key, value })).value
  if (key === 'snapshot') {
    appearance = result.settings.theme
    result.theme = pwa.theme(appearance)
    pwa.attention(result.issues, result.settings.browserAlerts === true)
  }
  return result
}
pwa.scheme.addEventListener('change', () => {
  if (appearance !== 'System') return
  scene?.port.postMessage({ theme: pwa.theme(appearance) })
  emit({ kind: 'change' })
})
const root = document.getElementById('app')!
const offline = document.createElement('aside')
offline.className = 'serverStatus'
offline.hidden = true
offline.setAttribute('role', 'status')
document.body.append(offline)
let pairing: Promise<void> | undefined
function pair() {
  if (pairing) return pairing
  pairing = (async () => {
    auth = ''
    sessionStorage.removeItem('work-session')
    const tryWindow = async () => {
      const key = await pwa.resume()
      if (!key) return false
      auth = key
      sessionStorage.setItem('work-session', key)
      return true
    }
    let retryWindow = false
    const wake = () => {
      retryWindow = true
    }
    // Chrome can attach an already loading tab to an app window.
    // Retry the same proof when it enters standalone mode.
    pwa.mode.addEventListener('change', wake)
    pwa.channel.addEventListener('message', wake)
    const dialog = document.createElement('dialog')
    dialog.className = 'workPair'
    dialog.innerHTML = pwa.mode.matches
      ? '<div class="workBadge">Artifacts Lab</div><h1>Reconnect this window</h1><p>Type <b>open</b> in the terminal running Lab. This window will reconnect when your browser opens.</p><details><summary>Connect manually</summary><p>In the Lab terminal, enter this number from your own window. It expires in 90 seconds.</p><strong></strong></details>'
      : '<div class="workBadge">Artifacts Lab</div><h1>Connect this browser</h1><p>To open the Library automatically, type <b>open</b> in the terminal running Lab.</p><p>To connect this tab instead, type this number in that terminal and press Enter.</p><strong></strong><p>Only use a number from your own tab. It expires in 90 seconds.</p>'
    try {
      if (await tryWindow()) return
      document.body.append(dialog)
      dialog.showModal()
      dialog.oncancel = (e) => e.preventDefault()
      for (;;) {
        const { id, code } = await json('/pair', {})
        dialog.querySelector('strong')!.textContent = code
        for (;;) {
          await pause(600)
          if (retryWindow) {
            retryWindow = false
            if (await tryWindow()) return
          }
          const res = await request('/claim', { id })
          if (res.status === 410) break
          const { key, error } = await res.json()
          if (!res.ok) throw Error(error || 'Cannot connect to Lab.')
          if (!key) continue
          auth = key
          sessionStorage.setItem('work-session', key)
          return
        }
      }
    } finally {
      pwa.mode.removeEventListener('change', wake)
      pwa.channel.removeEventListener('message', wake)
      dialog.close()
      dialog.remove()
    }
  })().finally(() => (pairing = undefined))
  return pairing
}
let scene:
  | {
      documents: Documents
      frame: HTMLIFrameElement
      app: string
      id: string
      port: MessagePort
      target: string
    }
  | undefined
let pendingView: { app: string; target: string; promise: ReturnType<typeof loadView> } | undefined
let seq = 0
function dispose() {
  pendingView = undefined
  seq++
  if (!scene) return
  const { id, frame, port } = scene
  scene.documents.close()
  scene = undefined
  frame.remove()
  port.close()
  void rpc('closeView', id).catch(() => {})
}
const checking = new Map<string, () => void>()
function check(data: any) {
  const frame = document.createElement('iframe')
  const { port1: port, port2 } = new MessageChannel()
  const id = data.id
  frame.setAttribute('sandbox', 'allow-scripts allow-forms')
  frame.className = 'workCheck'
  frame.inert = true
  frame.title = 'Isolated preview check'
  let active = true
  const stop = () => {
    active = false
    checking.delete(id)
    frame.remove()
    port.close()
    clearTimeout(timer)
  }
  const finish = (error: string) => {
    if (active) {
      stop()
      void rpc('checked', { id, error: error.slice(0, 800) }).catch(() => {})
    }
  }
  const timer = setTimeout(() => finish('Browser check timed out.'), 8500)
  checking.set(id, stop)
  port.onmessage = async ({ data: d }) => {
    if (!active) return
    if (typeof d?.problem === 'string') return finish(d.problem || 'Error')
    if (Array.isArray(d?.missing))
      return finish(
        d.missing
          .slice(0, 12)
          .map((v: unknown) => String(v).slice(0, 130))
          .join(', '),
      )
    if (!Array.isArray(d?.args)) return
    try {
      const result = await rpc('guest', { id, method: d.method, args: d.args })
      if (d.method === 'invoke') port.postMessage({ key: d.args[2], result })
    } catch {
      finish('Preview operation failed.')
    }
  }
  frame.onload = () => {
    frame.onload = () => finish('Check navigated away.')
    frame.contentWindow!.postMessage('lab:start', '*', [port2])
    port.postMessage({ ...data, start: true })
  }
  frame.src = '/frame'
  document.body.append(frame)
}
async function show(app: string, target: string, reset = false, clear = false) {
  if (!reset && pendingView?.app === app && pendingView.target === target) return pendingView.promise
  const promise = loadView(app, target, reset, clear)
  pendingView = { app, target, promise }
  try {
    return await promise
  } finally {
    if (pendingView?.promise === promise) pendingView = undefined
  }
}
async function loadView(app: string, target: string, reset = false, clear = false) {
  if (!reset && scene?.app === app && scene.target === target) return scene
  dispose()
  const serial = seq
  const { id, ...bundle } = await rpc('openView', {
    app,
    target,
    reset: clear,
    opening: !reset && target === 'installed',
  })
  if (serial !== seq) {
    void rpc('closeView', id)
    return
  }
  const frame = document.createElement('iframe'),
    { port1: port, port2 } = new MessageChannel()
  frame.setAttribute('sandbox', 'allow-scripts allow-forms')
  frame.title = bundle.env.name
  frame.className = 'labView ' + target
  frame.src = '/frame'
  const active = (scene = { frame, app, id, port, target, documents: new Documents() })
  let started = false
  frame.onload = () => {
    if (scene !== active) return
    if (started) {
      dispose()
      return
    }
    started = true
    frame.contentWindow!.postMessage('lab:start', '*', [port2])
    bundle.env.theme = pwa.theme(appearance)
    port.postMessage({ start: true, ...bundle })
    emit({ kind: 'preview', appId: app, state: 'ready' })
  }
  port.onmessage = async ({ data }) => {
    if (scene !== active || !data) return
    if (target === 'preview' && typeof data.problem === 'string') {
      emit({ kind: 'preview', appId: app, state: data.problem.slice(0, 800) })
      return
    }
    if (target === 'preview' && 'selection' in Object(data)) {
      const s = data.selection
      if (
        s === null ||
        (typeof s?.path === 'string' && typeof s?.tag === 'string' && typeof s?.text === 'string')
      ) {
        emit({
          kind: 'selection',
          appId: app,
          value: s
            ? { tag: s.tag.slice(0, 30), path: s.path.slice(0, 350), text: s.text.slice(0, 200) }
            : null,
        })
      }
      return
    }
    if (!Array.isArray(data?.args) || data.args.length > 5) return
    const { method, args } = data
    try {
      const result = await rpc('guest', {
        id,
        method,
        args,
        focused: document.hasFocus(),
        gesture: navigator.userActivation.isActive,
      })
      if (method === 'invoke') port.postMessage({ key: args[2], result })
    } catch {
      port.postMessage({
        key: args[2],
        result: { code: 'UNAVAILABLE', error: 'The local server is unavailable.' },
      })
    }
  }
  document.body.append(frame)
  if (target === 'installed') document.title = frame.title + ' · Artifacts Lab'
  return active
}
async function capture(app: string) {
  const view = scene
  if (!view || view.target !== 'preview' || view.app !== app || view.frame.hidden)
    throw Error('Open the preview before taking a screenshot.')
  const crop = (window as any).CropTarget
  if (!crop || !navigator.mediaDevices?.getDisplayMedia)
    throw Error('Paste a screenshot instead. This browser cannot isolate the preview.')
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
    preferCurrentTab: true,
    monitorTypeSurfaces: 'exclude',
    surfaceSwitching: 'exclude',
  } as DisplayMediaStreamOptions)
  const video = document.createElement('video')
  try {
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & { cropTo(t: unknown): Promise<void> }
    if (!track?.cropTo || track.getSettings().displaySurface !== 'browser')
      throw Error('Choose the Studio tab to capture just its preview.')
    await track.cropTo(await crop.fromElement(view.frame))
    video.muted = true
    video.srcObject = stream
    await Promise.race([
      video.play(),
      pause(4000).then(() => {
        throw Error('Preview capture timed out.')
      }),
    ])
    if (view !== scene || view.frame.hidden || !video.videoWidth)
      throw Error('Preview changed. Please try again.')
    const canvas = document.createElement('canvas'),
      scale = Math.min(1, 1920 / video.videoWidth, 1600 / video.videoHeight)
    canvas.width = video.videoWidth * scale
    canvas.height = video.videoHeight * scale
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
    return rpc('attach', {
      name: 'Preview.png',
      mime: 'image/png',
      data: canvas.toDataURL('image/png').split(',')[1],
    })
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
}
async function upload() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  const file = await new Promise<File | undefined>((ok) => {
    input.onchange = () => ok(input.files?.[0])
    input.oncancel = () => ok(undefined)
    input.click()
  })
  if (!file) return
  if (file.size > 4000000) throw Error('Choose a source package under 4 MB.')
  return rpc('importApp', await file.text())
}
// Failed saves stay in this tab only. A reconnect never submits a prompt or silently
// overwrites a newer draft in another tab. Serialize writes before sends.
const unsaved = new Map<string, { value: any; failed: boolean }>()
const draftBar = document.createElement('aside')
draftBar.className = 'serverStatus unsavedDraft'
draftBar.hidden = true
draftBar.setAttribute('role', 'status')
document.body.append(draftBar)
function renderDraft() {
  draftBar.replaceChildren()
  const pending = Array.from(unsaved.values()).find((d) => d.failed)
  draftBar.hidden = !pending
  if (!pending) return
  const label = String(pending.value.input?.text || 'Attachment or selection').slice(0, 55)
  const button = document.createElement('button')
  button.textContent = 'Save draft'
  button.onclick = async () => {
    button.disabled = true
    try {
      await saveDraft(pending.value)
    } finally {
      button.disabled = false
    }
  }
  draftBar.append('Only in this tab · ' + label + ' ', button)
}
let writing = Promise.resolve()
function saveDraft(v: any) {
  const k = v.id + '/' + v.session
  const current = { value: v, failed: false }
  unsaved.set(k, current)
  writing = writing.then(async () => {
    if (unsaved.get(k) !== current) return
    try {
      await rpc('draft', v)
      if (unsaved.get(k) === current) unsaved.delete(k)
    } catch {
      current.failed = true
    }
    renderDraft()
  })
  return writing
}
window.addEventListener('beforeunload', (event) => {
  if (unsaved.size) {
    event.preventDefault()
    event.returnValue = true
  }
})
const bridge = {
  browser: pwa.api,
  on(fn: (event: any) => void) {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  copilot: (action: 'connect' | 'disconnect' | { plan: string }) => rpc('copilot', action),
  legacy: { review: () => rpc('legacyReview'), import: (value: unknown) => rpc('legacyImport', value) },
  async call(key: string, v: any) {
    if (key === 'draft') return saveDraft(v)
    if (key === 'send' || key === 'queue' || key === 'changeSession' || key === 'quit') {
      await writing
      if (unsaved.size) throw Error('Save the pending draft in this tab before continuing.')
    }
    if (key === 'capture') return capture(v)
    if (key === 'guide') {
      if (pwa.mode.matches) location.assign('/guide')
      else window.open('/guide', '_blank')
      return
    }
    if (key === 'launch') {
      const url = '/app/' + encodeURIComponent(v)
      if (pwa.mode.matches) location.assign(url)
      else window.open(url, '_blank')
      return
    }
    if (key === 'preview') {
      if (!v.id) {
        dispose()
        return
      }
      if (v.hide || !v.bounds) {
        if (scene) scene.frame.hidden = true
        return
      }
      const view = await show(v.id, 'preview', v.restart, v.reset)
      if (!view || view !== scene) return
      const { x, y, width, height } = v.bounds
      Object.assign(view.frame.style, {
        top: y + 'px',
        left: x + 'px',
        width: width + 'px',
        height: height + 'px',
      })
      view.port.postMessage({ pick: !!v.select })
      view.frame.hidden = false
      return
    }
    if (
      key === 'remove' &&
      v.erase &&
      !confirm('Permanently delete this app, its data, source versions and conversations?')
    )
      throw Error('Deletion cancelled.')
    if (key === 'importApp') return upload()
    if (key === 'exportApp') {
      const file = await rpc(key, v),
        link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
      link.download = 'Lab app.artifact.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      return true
    }
    if (key === 'copy') return navigator.clipboard.writeText(v)
    if (key === 'quit') {
      pwa.disconnected()
      await json('/logout', {})
      sessionStorage.clear()
      location.reload()
      return
    }
    return rpc(key, v)
  },
}
const reviews = new Map<string, HTMLDialogElement>()
function review(e: any) {
  if (e.kind === 'dismissReview') {
    reviews.get(e.id)?.remove()
    reviews.delete(e.id)
    return
  }
  const dlg = document.createElement('dialog')
  dlg.className = 'workPair workReview'
  const heading = document.createElement('h2'),
    detail = document.createElement('p'),
    label = document.createElement('b')
  label.textContent = 'Artifacts Lab · Review request'
  heading.textContent = e.title
  detail.textContent = e.detail
  dlg.append(label, heading, detail)
  const answer = (n: number) => {
    dlg.remove()
    reviews.delete(e.id)
    void rpc('answerReview', { id: e.id, answer: n }).catch(() => {})
  }
  e.choices.forEach((s: string, n: number) => {
    const button = document.createElement('button')
    button.textContent = s
    button.onclick = (event) => {
      if (event.isTrusted) answer(n)
    }
    dlg.append(button)
  })
  dlg.oncancel = () => answer(0)
  reviews.set(e.id, dlg)
  document.body.append(dlg)
  dlg.showModal()
}
async function subscribe() {
  let retry = false
  for (;;) {
    try {
      const r = await request('/stream', {})
      if (r.status === 401) {
        pwa.disconnected()
        await pair()
        pwa.connected()
        continue
      }
      if (!r.ok) throw Error('Unavailable')
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader()
      if (retry) {
        emit({ kind: 'change' })
        if (scene) await show(scene.app, scene.target, true)
      }
      offline.hidden = true
      let text = ''
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        text += part.value
        const lines = text.split('\n')
        text = lines.pop()!
        for (const line of lines) {
          if (!line) continue
          const e = JSON.parse(line)
          if (e.kind === 'check') {
            check(e)
            continue
          }
          if (e.kind === 'checkClosed') {
            checking.get(e.id)?.()
            continue
          }
          if (e.kind === 'theme') {
            appearance = e.theme
            scene?.port.postMessage({ theme: pwa.theme(appearance) })
            continue
          }
          if (e.kind === 'workReview' || e.kind === 'dismissReview') {
            review(e)
            continue
          }
          if (e.kind === 'document' && scene && scene.id === e.view) {
            const reply = (value?: unknown, error?: string) =>
              rpc('documentResult', { ticket: e.ticket, value, error }).catch(() => {})
            void scene.documents.run(e.action, e.input).then(
              (value) => reply(value),
              (err) => reply(undefined, String(err.message).slice(0, 200)),
            )
            continue
          }
          if (e.kind === 'closed' && scene?.id === e.id) {
            dispose()
            location.replace('/')
            return
          }
          if (e.kind === 'guest') {
            if (scene && scene.id === e.id) scene.port.postMessage(e)
          } else if (e.kind === 'replace') {
            if (scene && scene.id === e.id) void show(scene.app, scene.target, true)
          } else emit(e)
        }
      }
    } catch {}
    for (const cancel of checking.values()) cancel()
    for (const dlg of reviews.values()) dlg.remove()
    reviews.clear()
    retry = true
    offline.hidden = false
    offline.textContent = 'Lab disconnected · Keep this tab open. Run npx artifacts-lab to reconnect.'
    await pause(2500)
  }
}
async function start() {
  const launch = document.querySelector<HTMLMetaElement>('meta[name="work-launch"]')
  if (launch) {
    const id = launch.content
    launch.remove()
    const { key } = await json('/claim', { id })
    if (!key) throw Error('Run npx artifacts-lab again to open the Library.')
    sessionStorage.setItem('work-session', key)
    // Replace the POST so refresh, bookmarks and Back never resubmit a launch.
    location.replace('/')
    return
  }
  if (!auth || (await request('/call', { key: 'snapshot' })).status === 401) await pair()
  pwa.connected()
  Object.assign(window, { desktop: bridge })
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.source === navigator.serviceWorker.controller && e.data === 'lab:activity') {
      if (location.pathname === '/') emit({ kind: 'navigate', page: 'Activity' })
      else location.assign('/#Activity')
    }
  })
  void subscribe()
  if (location.pathname.startsWith('/app/')) {
    // An app in its own window has no Library component refreshing Activity.
    // Coalesce changes and request only issue IDs instead of the full snapshot.
    if (pwa.mode.matches) {
      let pending = false
      bridge.on((e) => {
        if (e.kind !== 'change' || pending) return
        pending = true
        setTimeout(() => {
          pending = false
          void rpc('browserAttention')
            .then(({ issues, enabled }) => pwa.attention(issues, enabled))
            .catch(() => {})
        }, 500)
      })
    }
    await rpc('snapshot')
    document.body.className = 'workApp'
    const id = location.pathname.split('/')[2]
    const nav = document.createElement('nav')
    nav.className = 'appNav'
    nav.setAttribute('aria-label', 'Artifacts Lab')
    for (const [text, href] of [
      ['‹  Library', '/'],
      ['Open in Studio', '/#Studio/' + encodeURIComponent(id)],
    ]) {
      const a = document.createElement('a')
      a.href = href
      a.textContent = text
      nav.append(a)
    }
    document.body.prepend(nav)
    await show(id, 'installed')
  } else await import('../src/ui/main')
}
start().catch((e) => {
  const el = document.querySelector('.workPair') || root
  el.textContent = e.message + ' Reload to reconnect.'
})
