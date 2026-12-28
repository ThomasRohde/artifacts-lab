// This function runs only in the isolated check view. Every capability there is inert.
async function exercise(
  checks: string[],
  interactions: { click?: string; fill?: string; value?: string; expect: string }[],
) {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  await wait(400)
  const root = document.querySelector('#root')
  if (!root?.childElementCount) return ['App did not render']
  const missing = checks.filter((q) => !document.querySelector(q))
  if (missing.length) return missing
  for (const x of interactions) {
    const target = document.querySelector(x.click || x.fill || '')
    if (!(target instanceof HTMLElement)) return ['Missing control ' + (x.click || x.fill)]
    if (x.click) target.click()
    else if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      const prop =
        target instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
      Object.getOwnPropertyDescriptor(prop, 'value')?.set?.call(target, x.value)
      target.dispatchEvent(new Event('input', { bubbles: true }))
    } else return ['Choose an editable field.']
    await wait(85)
    for (let i = 0; i < 5 && !document.querySelector(x.expect); i++) await wait(80)
    if (!document.querySelector(x.expect))
      return ['Expected ' + x.expect + ' after ' + (x.click || x.fill)]
  }
  return []
}
import { errorOf } from '../contracts/errors'
import {
  WebContentsView,
  session,
  ipcMain,
  type WebContents,
  type BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Bundle, Target } from '../shared/project'
import { redact } from '../agents/process'

export type GuestContext = {
  manifest: Bundle['source']['manifest']
  appId: string
  target: Target
  hash: string
  owner?: BrowserWindow
  wc: WebContents
  signal: AbortSignal
  activation?: number
}
export type GuestEvents = {
  invoke: (c: GuestContext, method: string, args: unknown[]) => Promise<unknown>
  surface: (c: GuestContext) => void
  select: (c: GuestContext, value: { path: string; tag: string; text: string } | null) => void
  error: (c: GuestContext, error: string) => void
}
const policy =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; frame-src 'none'; form-action 'none'; base-uri 'none'; connect-src 'none'; worker-src 'none'; object-src 'none'; frame-ancestors 'none'"
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/design.css"><link rel="stylesheet" href="/styles.css"><body><div id="root"></div><script type="module" src="/runtime.js"></script><script type="module" src="/app.js"></script></body></html>'
type Entry = {
  ctx: GuestContext
  url: string
  last: number
  requests: number
  diagnostics: string[]
  remember?: (m: unknown) => void
}
export class Guests {
  private entries = new Map<number, Entry>()
  constructor(
    private dir: string,
    private events: GuestEvents,
  ) {
    const valid = (e: IpcMainEvent | IpcMainInvokeEvent) => {
      const entry = this.entries.get(e.sender.id)
      if (
        !entry ||
        e.sender.isDestroyed() ||
        e.senderFrame !== e.sender.mainFrame ||
        e.senderFrame.url.split('#')[0] !== entry.url ||
        entry.ctx.signal.aborted
      )
        return
      if (Date.now() > entry.last + 1000) {
        entry.last = Date.now()
        entry.requests = 0
      }
      if (++entry.requests > 150) return
      return entry
    }
    ipcMain.handle('lab:capability', async (e, method, args) => {
      try {
        const entry = valid(e)
        if (
          !entry ||
          typeof method !== 'string' ||
          method.length > 25 ||
          !Array.isArray(args) ||
          args.length > 5 ||
          JSON.stringify(args).length > 1100000
        )
          throw Error('Request denied')
        return { value: await this.events.invoke(entry.ctx, method, args) }
      } catch (error) {
        const fault = errorOf(error, redact(error))
        return { error: redact(fault), code: fault.code }
      }
    })
    ipcMain.on('lab:surface', (e) => {
      const entry = valid(e)
      if (entry?.ctx.target === 'installed') this.events.surface(entry.ctx)
    })
    ipcMain.on('lab:gesture', (e) => {
      const entry = valid(e)
      if (entry?.ctx.target === 'installed' && entry.ctx.owner?.isFocused() && entry.ctx.wc.isFocused())
        entry.ctx.activation = Date.now()
    })
    ipcMain.on('lab:selection', (e, data) => {
      const entry = valid(e)
      if (entry && entry.ctx.target !== 'check') this.events.select(entry.ctx, data)
    })
    ipcMain.on('lab:remembered', (e, m) => {
      const entry = valid(e)
      if (entry?.remember) {
        entry.remember(m)
        entry.remember = undefined
      }
    })
    ipcMain.on('lab:diagnostic', (e, text) => {
      const entry = valid(e)
      if (!entry || entry.diagnostics.length >= 10) return
      entry.diagnostics.push(redact(text))
      if (entry.ctx.target !== 'check') this.events.error(entry.ctx, redact(text))
    })
  }
  each(cb: (ctx: GuestContext) => void) {
    for (const e of this.entries.values()) if (!e.ctx.wc.isDestroyed()) cb(e.ctx)
  }
  remember(wc: WebContents) {
    return new Promise<unknown>((resolve) => {
      const e = this.entries.get(wc.id)
      if (!e) return resolve(null)
      e.remember = resolve
      wc.send('lab:remember')
      setTimeout(() => resolve(null), 300)
    })
  }
  async create(
    appId: string,
    bundle: Bundle,
    target: Target,
    theme: string,
    version: number,
    owner?: BrowserWindow,
  ) {
    if (bundle.source.manifest.sdkVersion !== 2)
      throw Error('Review this legacy app in Studio before it can run.')
    const sessionId = randomUUID(),
      origin = 'artifact://' + sessionId,
      url = origin + '/'
    const ses = session.fromPartition('lab-' + sessionId, { cache: false })
    ses.setPermissionRequestHandler((_w, _p, done) => done(false))
    ses.setPermissionCheckHandler(() => false)
    ses.setDevicePermissionHandler(() => false)
    ses.on('will-download', (e) => e.preventDefault())
    const files = new Map([
      ['/', html],
      ['/runtime.js', readFileSync(join(this.dir, 'runtime.js'), 'utf8')],
      ['/design.css', readFileSync(join(this.dir, 'design.css'), 'utf8')],
      ['/styles.css', bundle.source.css],
      ['/app.js', bundle.js],
    ])
    const parts = new Set<string>(
      (JSON.parse(readFileSync(join(this.dir, 'parts.json'), 'utf8')) as string[])
        .filter((f) => /^part-[\w-]+\.js$/.test(f))
        .map((f) => '/' + f),
    )
    ses.webRequest.onBeforeRequest((d, cb) =>
      cb({
        cancel:
          !d.url.startsWith(url) &&
          !d.url.startsWith('data:') &&
          !d.url.startsWith('blob:' + url.slice(0, -1)),
      }),
    )
    ses.protocol.handle('artifact', (req) => {
      const key = req.url.slice(origin.length)
      if (!req.url.startsWith(url) || (!files.has(key) && !parts.has(key)) || req.method !== 'GET')
        return new Response(null, { status: 404 })
      return new Response(
        parts.has(key) ? readFileSync(join(this.dir, key.slice(1)), 'utf8') : files.get(key),
        {
          headers: {
            'Content-Type':
              (key === '/' ? 'text/html' : key.endsWith('.js') ? 'text/javascript' : 'text/css') +
              ';charset=utf-8',
            'Content-Security-Policy': policy,
            'X-Content-Type-Options': 'nosniff',
            'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=(), usb=()',
          },
        },
      )
    })
    const env = { name: bundle.source.manifest.name, preview: target !== 'installed', theme, version }
    const view = new WebContentsView({
      webPreferences: {
        preload: join(this.dir, 'guest-preload.cjs'),
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInWorker: false,
        webSecurity: true,
        webviewTag: false,
        plugins: false,
        allowRunningInsecureContent: false,
        devTools: false,
        spellcheck: false,
        disableDialogs: true,
        navigateOnDragDrop: false,
        backgroundThrottling: false,
        additionalArguments: ['--lab-view=' + encodeURIComponent(JSON.stringify({ env }))],
      },
    })
    const wc = view.webContents,
      abort = new AbortController()
    const ctx = {
      appId,
      manifest: bundle.source.manifest,
      hash: bundle.hash,
      target,
      wc,
      owner,
      signal: abort.signal,
    }
    const entry: Entry = { ctx, url, last: Date.now(), requests: 0, diagnostics: [] }
    const id = wc.id
    this.entries.set(id, entry)
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('will-frame-navigate', (e) => e.preventDefault())
    wc.on('will-navigate', (e) => e.preventDefault())
    wc.on('will-redirect', (e) => e.preventDefault())
    wc.on('will-attach-webview', (e) => e.preventDefault())
    wc.on('render-process-gone', (_e, d) => {
      if (d.reason !== 'clean-exit' && !abort.signal.aborted) {
        abort.abort()
        this.events.error(ctx, 'Renderer stopped · ' + d.reason)
      }
    })
    wc.on('destroyed', () => {
      abort.abort()
      files.clear()
      this.entries.delete(id)
      ses.protocol.unhandle('artifact')
      ses.webRequest.onBeforeRequest(null)
    })
    view.setBounds({ x: 0, y: 0, width: 880, height: 620 })
    let timeout: NodeJS.Timeout | undefined
    try {
      await Promise.race([
        wc.loadURL(url),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(Error('Application took too long to start.')), 9500)
        }),
      ])
      return { view, ctx, entry }
    } catch (e) {
      if (!wc.isDestroyed()) wc.close()
      throw e
    } finally {
      clearTimeout(timeout)
    }
  }
  async check(appId: string, bundle: Bundle, theme: string) {
    const {
      ctx: { wc },
      entry,
    } = await this.create(appId, bundle, 'check', theme, 0)
    let timeout: NodeJS.Timeout | undefined
    try {
      const { checks, interactions = [] } = bundle.source.manifest
      const missing = await Promise.race([
        wc.executeJavaScriptInIsolatedWorld(1020, [
          {
            code:
              '(' +
              exercise.toString() +
              ')(' +
              JSON.stringify(checks) +
              ',' +
              JSON.stringify(interactions) +
              ')',
          },
        ]) as Promise<string[]>,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(Error('Preview check timed out')), 6500)
        }),
      ])
      if (entry.diagnostics.length) throw Error(entry.diagnostics.join('\n').slice(0, 1300))
      if (missing.length) throw Error('Preview check failed: ' + missing.join(', '))
      return [
        'React mounted',
        ...checks.map((s) => 'Found ' + s),
        ...interactions.map((x) => (x.click || x.fill) + ' → ' + x.expect),
      ]
    } finally {
      clearTimeout(timeout)
      if (!wc.isDestroyed()) wc.close()
    }
  }
}
