import {
  app,
  BrowserWindow,
  dialog,
  clipboard,
  nativeTheme,
  Notification,
  shell,
  ipcMain,
} from 'electron'
import { existsSync, readFileSync, writeFileSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { z } from 'zod'
import { Registry } from '../core/registry'
import { Connectors } from '../core/connectors'
import { Broker, type Caller } from '../core/broker'
import { Gateway } from '../agents'
import { redact, rejectCredential } from '../agents/process'
import { requireOption, requireProvider, checkExchange, exchangeFolder } from '../core/policy'
import { Vault } from './vault'
import { StudioService, agentSchema } from '../core/studio'
import { archive, unpack } from '../core/build'
import { developmentRoute, providers, type Provider } from '../shared/agent'
import { starter } from '../shared/project'
import type { Policy } from '../shared/profile'
import type { ActionMap, ShellEvent, Snapshot, Settings, Project } from '../shared/types'
import { switches } from '../shared/profile'
import { chrome } from './chrome'
import { Windows } from './windows'
import { LabUpdates } from './lab-updates'
import { windowPlacement } from './placement'
type Navigate = Extract<ShellEvent, { kind: 'navigate' }>
type Commands = {
  [K in keyof ActionMap]: (arg: ActionMap[K][0]) => ActionMap[K][1] | Promise<ActionMap[K][1]>
}
const previewSchema = z.object({
  id: z.string().uuid().optional(),
  bounds: z
    .object({
      x: z.number().min(0),
      y: z.number().min(0),
      width: z.number().min(1),
      height: z.number().min(1),
    })
    .optional(),
  select: z.boolean().optional(),
  hide: z.boolean().optional(),
  restart: z.boolean().optional(),
  reset: z.boolean().optional(),
})
const settingsSchema = z
  .object({
    theme: z.enum(['System', 'Light', 'Dark']),
    preferred: z.enum(providers),
    developmentModels: z.partialRecord(z.enum(providers), z.string().max(120)),
    runtime: agentSchema.optional(),
    notifications: z.boolean(),
    desktop: z.boolean(),
    autoUpdates: z.boolean(),
  })
  .partial()
  .strict()
const guides: Record<Provider, string> = {
  codex: 'https://developers.openai.com/codex/cli/',
  claude: 'https://code.claude.com/docs/en/setup',
  agy: 'https://antigravity.google/docs/ide/extensions/acp/',
  copilot:
    'https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli',
}
export class Lab {
  db: Registry
  vault: Vault
  agents: Gateway
  mcp: Connectors
  broker: Broker
  studio: StudioService
  windows: Windows
  private updates?: LabUpdates
  host?: BrowserWindow
  private help?: BrowserWindow
  discovering = false
  closing = false
  private pending?: Navigate
  private dirty = false
  private started = false
  private fileUrl = 'lab-shell://ui/index.html'
  private dist = __dirname
  private compiler = app.isPackaged
    ? join(process.resourcesPath, 'esbuild.exe')
    : join(app.getAppPath(), 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe')
  constructor(
    public policy: Policy,
    private testRoot?: string,
  ) {
    const db = (this.db = new Registry(policy))
    this.vault = new Vault(policy)
    this.agents = new Gateway(join(policy.storage, 'Sessions'), policy, this.vault)
    this.mcp = new Connectors(db, this.agents)
    this.broker = new Broker(db, this.mcp, this.agents, {
      changed: this.changed,
      attention: this.attention,
      simulated: (action) =>
        this.send({ kind: 'toast', text: 'Simulated ' + action + ' in preview · Windows unchanged' }),
      approvals: () => this.windows.approvals(),
      storage: (id, scope, key) =>
        this.windows.guests.each((c) => {
          if (c.appId === id && c.target === scope) c.wc.send('lab:storage', key)
        }),
      accessChanged: (id) => {
        // Only the affected app learns that access changed. The event carries no grant details.
        this.windows?.guests.each((c) => {
          if (c.target === 'check' || (id && (c.appId !== id || c.target !== 'installed'))) return
          if (!c.wc.isDestroyed()) c.wc.send('lab:connection-access')
        })
      },
      shares: (id, revoke) => {
        this.windows.guests.each((c) => {
          if (c.appId === id && c.target === 'installed') c.wc.send('lab:shares')
        })
        if (revoke) void this.windows.updateWindow(id).catch((e) => this.failure(id, redact(e)))
      },
      native: (...args) => this.native(...args),
    })
    this.windows = new Windows(
      db,
      this.broker,
      {
        host: () => this.host,
        guide: this.guide,
        theme: this.theme,
        open: this.open,
        send: this.send,
        changed: this.changed,
        failure: this.failure,
      },
      this.dist,
      testRoot,
    )
    this.studio = new StudioService(db, this.agents, {
      compiler: this.compiler,
      dir: this.dist,
      cwd: policy.storage,
      check: (id, b) => this.windows.guests.check(id, b, this.theme()),
      changed: this.changed,
      stream: (m) => this.send({ kind: 'message', message: m }),
      attention: this.attention,
      capture: (id) => this.windows.capture(id),
      refresh: (id) => this.windows.refresh(id),
    })
    ipcMain.handle('lab:shell', async (e, key, value) => {
      try {
        if (
          e.sender !== this.host?.webContents ||
          e.senderFrame !== e.sender.mainFrame ||
          e.senderFrame.url !== this.fileUrl ||
          !Object.hasOwn(this.commands, key)
        )
          throw Error('Request denied.')
        const action = this.commands[key as keyof Commands]
        const result = await action(value as never)
        return { value: result }
      } catch (e) {
        return { error: redact(e) }
      }
    })
    nativeTheme.on('updated', () => {
      if (!this.closing) {
        this.windows.publishTheme()
        this.changed()
      }
    })
  }
  theme = (): Snapshot['theme'] => {
    const chosen = this.db.settings().theme
    return (chosen === 'System' ? nativeTheme.shouldUseDarkColors : chosen === 'Dark') ? 'dark' : 'light'
  }
  async discover() {
    if (this.discovering || this.closing) return
    this.discovering = true
    this.changed()
    try {
      await this.agents.discover()
    } finally {
      this.discovering = false
      this.changed()
    }
  }
  async start() {
    this.windows.rebindShortcuts()
    await this.mcp.start()
    // A configured Codex service is known only after account discovery. Keep
    // startup nonblocking for users without an inherited scheduled action.
    if (
      this.policy.codexTools &&
      this.db.all('job').some((j) => j.enabled && j.server.startsWith('codex.'))
    )
      void this.discover().then(() => {
        if (!this.closing) this.broker.tick('startup')
      })
    else this.broker.tick('startup')
    this.updates = LabUpdates.forInstallation(this, this.testRoot)
    this.started = true
    this.changed()
  }
  private async native(c: Caller, method: string, args: unknown[]) {
    const [a, b] = args as string[]
    if (c.signal.aborted) throw Error('Window closed')
    if (method === 'copy') {
      await clipboard.writeText(a)
      return
    }
    if (method === 'paste') return (await clipboard.readText()).slice(0, 1000000)
    if (method === 'notify') {
      new Notification({
        title: this.db.require('project', c.appId).manifest.name + ' · ' + a,
        body: b,
      }).show()
      return
    }
    if (method === 'open') {
      const result = await dialog.showOpenDialog({
        title: 'Open a text document',
        properties: ['openFile'],
        filters: [{ name: 'Text', extensions: ['txt', 'md', 'json', 'csv', 'log'] }],
      })
      if (result.canceled || c.signal.aborted) return null
      const path = result.filePaths[0]
      if (!/\.(txt|md|json|csv|log)$/i.test(path) || statSync(path).size > 1000000)
        throw Error('Choose a text file under 1 MB.')
      return { name: path.split(/[\\/]/).at(-1), text: readFileSync(path, 'utf8') }
    }
    if (method === 'save') {
      const proposed = a.replace(/[^\w .-]/g, '').slice(0, 80)
      const result = await dialog.showSaveDialog({
        title: 'Save a text document',
        defaultPath: /^[\w -]+\.(txt|md|csv|json)$/i.test(proposed) ? proposed : 'Document.txt',
        filters: [{ name: 'Text', extensions: ['txt', 'md', 'json', 'csv'] }],
      })
      if (result.canceled || c.signal.aborted || !result.filePath) return false
      if (!/\.(txt|md|csv|json)$/i.test(result.filePath)) throw Error('Only text files can be saved.')
      writeFileSync(result.filePath, b, 'utf8')
      return true
    }
    throw Error('Unsupported native action.')
  }
  private snapshot = (): Snapshot => ({
    policy: this.policy,
    theme: this.theme(),
    key: this.vault.record(),
    settings: this.db.settings(),
    projects: this.db.all('project'),
    agents: [...this.agents.agents.values()],
    discovering: this.discovering,
    tools: this.mcp.tools,
    servers: this.mcp.servers(),
    grants: this.db.all('grant'),
    shares: this.db.all('share'),
    jobs: this.db.all('job'),
    approvals: this.broker.approvals(),
    activity: this.db.all('activity', undefined, 250),
    realPreview: this.broker.realPreview,
    yolo: this.broker.yolo(),
    openIds: this.windows.openIds,
    update: this.updates?.state,
    version: app.getVersion(),
    build: app.isPackaged ? 'Windows' : 'Development',
  })
  private failure = (id: string, error: string) => {
    if (!this.closing) {
      this.db.log('error', 'Application error', redact(error), id)
      this.changed()
    }
  }
  send = (event: ShellEvent) => {
    if (this.host && !this.host.isDestroyed()) this.host.webContents.send('lab:event', event)
  }
  changed = () => {
    if (!this.dirty && !this.closing) {
      this.dirty = true
      setTimeout(() => {
        this.dirty = false
        if (this.closing) return
        this.windows?.syncWindows()
        this.send({ kind: 'change' })
      }, 30)
    }
  }
  private attention = (title: string, body: string) => {
    if (
      this.closing ||
      !this.db.settings().notifications ||
      this.testRoot ||
      !Notification.isSupported()
    )
      return
    const n = new Notification({
      title: 'Artifacts Lab · ' + this.policy.profile + ' · ' + title,
      body: this.policy.profile === 'Work' ? 'Review in Activity' : redact(body).slice(0, 160),
    })
    n.on('click', () => this.open({ kind: 'navigate', page: 'Activity' }))
    n.show()
  }
  // Never look up or run an imported app by display name to open Help.
  guide = () => {
    if (this.closing) return
    if (this.help && !this.help.isDestroyed()) {
      if (this.help.isMinimized()) this.help.restore()
      this.help.show()
      this.help.focus()
      return
    }
    const placement = windowPlacement(this.db, 'guide')
    const win = (this.help = new BrowserWindow({
      ...placement.options,
      show: false,
      title: 'Lab Guide · ' + this.policy.profile,
      icon: join(this.dist, 'icons', 'lab.ico'),
      backgroundColor: this.theme() === 'dark' ? '#131922' : '#fcfcfe',
      webPreferences: {
        sandbox: true,
        webSecurity: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false,
      },
    }))
    win.setMenu(null)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.on('will-attach-webview', (e) => e.preventDefault())
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) placement.show(win)
    })
    win.once('closed', () => {
      if (this.help === win) this.help = undefined
    })
    void win
      .loadURL('lab-shell://guide/index.html?profile=' + this.policy.profile + '&theme=' + this.theme())
      .catch(() => {
        if (win.isDestroyed()) return
        win.destroy()
        this.attention(
          'Lab Guide could not open',
          'Reinstall Artifacts Lab to restore the bundled guide.',
        )
      })
  }
  open = (where?: Navigate) => {
    if (this.host && !this.host.isDestroyed()) {
      this.host.show()
      if (this.host.isMinimized()) this.host.restore()
      this.host.focus()
      if (where) {
        if (this.host.webContents.isLoading()) this.pending = where
        else this.send(where)
      }
      if (!this.agents.agents.size) void this.discover()
      return
    }
    if (where) this.pending = where
    const placement = windowPlacement(this.db, 'lab')
    const host = (this.host = new BrowserWindow({
      title: 'Artifacts Lab · ' + this.policy.profile,
      titleBarStyle: 'hidden',
      titleBarOverlay: chrome(this.theme()),
      ...placement.options,
      show: false,
      icon: join(this.dist, 'icons', 'lab.ico'),
      backgroundColor: this.theme() === 'dark' ? '#202126' : '#faf9f6',
      webPreferences: {
        preload: join(this.dist, 'preload.cjs'),
        sandbox: true,
        webSecurity: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false,
      },
    }))
    host.setMenu(null)
    host.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    host.webContents.on('will-navigate', (e) => e.preventDefault())
    host.webContents.on('will-attach-webview', (e) => e.preventDefault())
    host.webContents.on('before-input-event', (e, k) => {
      if (k.type === 'keyDown' && k.key === 'F1' && !k.isAutoRepeat) {
        e.preventDefault()
        this.guide()
      }
      if (k.control && ['r', '+', '=', '-', '0'].includes(k.key)) e.preventDefault()
    })
    host.once('ready-to-show', () => {
      if (!host.isDestroyed()) placement.show(host)
    })
    host.webContents.on('render-process-gone', (_e, d) => {
      if (this.closing || host.isDestroyed() || d.reason === 'clean-exit') return
      this.db.log('error', 'Lab window interrupted', d.reason)
      host.destroy()
      this.attention('Lab window interrupted', 'Reopen from the tray. Your saved drafts are safe.')
    })
    host.webContents.on('did-finish-load', () => {
      if (this.pending) {
        const p = this.pending
        this.pending = undefined
        setTimeout(() => this.send(p), 180)
      }
    })
    host.on('closed', () => {
      this.windows.closePreview()
      if (this.host === host) this.host = undefined
    })
    void host.loadURL(this.fileUrl)
    if (!this.agents.agents.size) void this.discover()
  }
  private async profile(profile: 'Personal' | 'Work') {
    if (profile === this.policy.profile) return
    z.enum(['Personal', 'Work']).parse(profile)
    this.studio.pauseAll()
    const args = [...(app.isPackaged ? [] : [app.getAppPath()]), '--lab-profile=' + profile]
    const proc = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: false })
    proc.on('error', (e) => this.attention('Could not open ' + profile, redact(e)))
    proc.unref()
    this.host?.hide()
  }
  private async release(id: string, desktop: boolean, version?: string, replace = false) {
    const p = this.db.require('project', id)
    if (p.active || p.archived || this.db.all('job', id).some((j) => j.busy))
      throw Error('Finish current tasks first.')
    const v = version ? this.db.require('version', version) : null
    if (v && v.appId !== id) throw Error('No matching release')
    const hash = v?.hash || p.draftHash
    if (!hash) throw Error('Build the app before installing it.')
    const bundle = this.db.bundle(hash)
    if (
      p.installed &&
      p.installed.manifest.dataVersion !== bundle.source.manifest.dataVersion &&
      !replace
    ) {
      replace = await this.windows.confirm(
        'Storage format changed',
        v
          ? 'The older app cannot use the current storage format. Your current data will be backed up and replaced by its matching saved copy.'
          : 'The new app uses a different storage format. Your current data will be backed up. The new version starts with empty storage.',
        'Back up and continue',
      )
      if (!replace) throw Error('No changes were made.')
    }
    await this.windows.guests.check(id, bundle, this.theme())
    const latest = this.db.require('project', id)
    if (p.installed?.version !== latest.installed?.version)
      throw Error('A different version was just installed. Review it first.')
    this.db.release(id, hash, version, replace, (r) => this.windows.shortcuts(r, desktop))
    await this.windows.updateWindow(id)
    this.changed()
  }
  private async importApp() {
    requireOption(this.policy, 'localPackages')
    const dialogResult = await dialog.showOpenDialog({
      defaultPath: exchangeFolder(this.policy),
      properties: ['openFile'],
      filters: [{ name: 'Local Artifacts Lab package', extensions: ['json'] }],
    })
    if (dialogResult.canceled) return
    const path = dialogResult.filePaths[0]
    checkExchange(this.policy, path)
    if (statSync(path).size > 4000000) throw Error('Package exceeds 4 MB.')
    const source = unpack(readFileSync(path, 'utf8'))
    if (
      !(await this.windows.confirm(
        'Review local package',
        'Create a new isolated draft of “' +
          source.manifest.name +
          '”? No app data, connections or permissions will be imported. Only open packages you trust.',
        'Import draft',
      ))
    )
      return
    return this.importSource(source)
  }
  async importSource(source: ReturnType<typeof unpack>) {
    requireOption(this.policy, 'localPackages')
    const p = this.db.add(source.manifest.description, developmentRoute(this.db.settings()), 'import')
    try {
      await this.studio.manual(p.id, source)
      return p.id
    } catch (e) {
      this.db.archive(p.id, true)
      throw e
    }
  }
  private eraseSource(p: Project) {
    const icon = join(this.policy.storage, 'Icons', p.id + '.ico')
    if (existsSync(icon)) unlinkSync(icon)
  }
  private commands: Commands = {
    guide: this.guide,
    snapshot: () => this.snapshot(),
    key: async (v) => {
      const key = this.vault.record()
      await this.vault.change(v)
      if (key) {
        for (const g of this.db.all('grant'))
          if (g.action.startsWith('ai/copilot/' + key.id + '/')) this.db.delete('grant', g.id)
        for (const a of this.broker.approvals())
          if (a.action.startsWith('ai/copilot/' + key.id + '/')) this.broker.respond(a.id, 'deny')
      }
      this.changed()
    },
    refresh: async () => {
      await this.discover()
    },
    profile: (profile) => this.profile(profile),
    policy: async (raw) => {
      const { key, enabled } = z
        .object({ key: z.enum(switches), enabled: z.boolean() })
        .strict()
        .parse(raw)
      this.db.setPolicy(key, enabled)
      this.broker.reconcile()
      if (!enabled && (key === 'handover' || key === 'attachments')) {
        for (const p of this.db.all('project')) {
          if (key === 'handover' && p.handover) {
            delete p.handover
            if (p.queue.length) p.paused = true
            this.db.put('project', p)
          }
          if (key === 'attachments' && p.queue.some((q) => q.media.length)) {
            p.paused = true
            this.db.put('project', p)
          }
        }
      }
      if (key === 'codexTools') {
        if (!enabled) this.agents.connections = []
        else void this.discover()
      }
      if (key === 'customMcp' || key === 'device') await this.mcp.sync()
      if (key === 'sharing')
        for (const id of new Set(this.db.all('share').map((v) => v.target)))
          await this.windows.updateWindow(id)
      this.changed()
    },
    access: ({ id, mode }) => {
      if (this.policy.profile !== 'Personal') throw Error('Work permissions are managed.')
      const p = this.db.require('project', id)
      z.enum(['everyday', 'ask', 'default']).parse(mode)
      p.access = mode === 'default' ? undefined : mode
      this.db.put('project', p)
      this.broker.reconcile(id)
      this.changed()
    },
    retention: (raw) => {
      if (this.policy.profile !== 'Personal') throw Error('Work retention is managed.')
      const retention = z
        .object({
          historyDays: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(365)]),
          previewDays: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]),
        })
        .strict()
        .parse(raw)
      this.db.saveSettings({ ...this.db.settings(), retention })
      this.changed()
    },
    dataFolder: async () => {
      if (this.policy.profile !== 'Personal') throw Error('This location is managed.')
      const err = await shell.openPath(this.policy.storage)
      if (err) throw Error(err)
    },
    settings: (v) => {
      const next: Settings = { ...this.db.settings(), ...settingsSchema.parse(v) }
      if (v.runtime) {
        this.agents.validate(v.runtime, true)
        next.runtime = this.agents.route(v.runtime)
      }
      if (v.preferred) requireProvider(this.policy, next.preferred)
      if (v.developmentModels) {
        const models = { ...this.db.settings().developmentModels }
        for (const provider of providers) {
          const id = next.developmentModels?.[provider]
          if (id === undefined) continue
          requireProvider(this.policy, provider)
          if (!id) delete models[provider]
          else {
            if (!this.agents.agents.get(provider)?.models.some((model) => model.id === id))
              throw Error('Choose a model listed for this development agent.')
            models[provider] = id
          }
        }
        next.developmentModels = models
      }
      this.db.saveSettings(next)
      if (v.theme) this.windows.publishTheme()
      this.changed()
    },
    preferences: ({ id, settings }) => this.studio.setAgent(id, settings),
    studio: ({ id, limit }) => {
      this.db.require('project', id)
      const messages = this.db.all('message', id, Math.min(Math.max(1, limit), 500)).reverse()
      const active = this.studio.current(id)
      if (active && messages.at(-1)?.id === active.id) messages[messages.length - 1] = active
      return {
        messages,
        count: this.db.count('message', id),
        versions: this.db.all('version', id),
        keys: this.db.keys(id, 'installed'),
      }
    },
    create: (r) => this.studio.create(r.input, r.settings),
    send: (r) => this.studio.send(r.id, r.input),
    cancel: (id) => this.studio.cancel(id),
    queue: (q) => this.studio.queue(q),
    draft: (r) => this.studio.persist(r.id, r.input),
    handover: (r) => this.studio.handover(r.id, r.summary, r.cancel),
    attach: (file) => {
      requireOption(this.policy, 'attachments')
      const v = z
        .object({
          mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'text/plain']),
          name: z.string().max(160),
          data: z
            .string()
            .max(11000000)
            .regex(/^[A-Za-z0-9+/=]+$/),
        })
        .parse(file)
      rejectCredential(v.name)
      if (v.mime === 'text/plain') rejectCredential(Buffer.from(v.data, 'base64').toString('utf8'))
      return this.db.attach(v)
    },
    media: (hash) => {
      requireOption(this.policy, 'attachments')
      const m = this.db.media(hash)
      return 'data:' + m.mime + ';base64,' + m.data
    },
    capture: async (id) => {
      const m = await this.windows.capture(id)
      if (!m) throw Error('No visible preview to capture.')
      return m
    },
    reviewNative: ({ id, enabled }) => this.windows.reviewNative(id, enabled),
    preview: async (spec) => this.windows.show(previewSchema.parse(spec)),
    source: ({ id, hash }) => {
      const p = this.db.require('project', id)
      if (hash && hash !== p.draftHash && !this.db.all('version', id).some((v) => v.hash === hash))
        throw Error('No matching source')
      return hash || p.draftHash ? this.db.bundle((hash || p.draftHash)!).source : starter
    },
    saveSource: ({ id, source }) => this.studio.manual(id, source),
    openFolder: async (id) => {
      const p = this.db.require('project', id)
      if (!p.draftHash) throw Error('Build a draft first.')
      const path = this.db.materialize(id, this.db.bundle(p.draftHash))
      const error = await shell.openPath(path)
      if (error) throw Error(error)
    },
    saveCheckpoint: ({ id, label }) => {
      this.db.checkpoint(this.db.require('project', id), label || 'Manual checkpoint', true)
      this.changed()
    },
    deleteCheckpoint: ({ id, version }) => {
      const v = this.db.require('version', version)
      if (v.appId !== id || v.kind !== 'manual') throw Error('No matching manual checkpoint')
      this.db.delete('version', v.id)
      this.changed()
    },
    restore: async ({ id, version }) => {
      const v = this.db.require('version', version)
      if (v.kind === 'release') await this.release(id, !!this.db.require('project', id).desktop, version)
      else {
        this.db.restoreDraft(id, version)
        this.changed()
        await this.windows.refresh(id)
      }
    },
    install: (r) => this.release(r.id, r.desktop),
    launch: (id) => this.windows.launch(id),
    pin: (id) => {
      const p = this.db.require('project', id)
      p.pinned = !p.pinned
      this.db.put('project', p)
      this.changed()
    },
    runtime: ({ id, route }) => {
      const p = this.db.require('project', id)
      if (route) this.agents.validate(agentSchema.parse(route), true)
      p.runtime = route && this.agents.route(route)
      this.db.put('project', p)
      this.changed()
    },
    rememberWindow: ({ id, enabled }) => {
      const p = this.db.require('project', id)
      p.rememberWindow = z.boolean().parse(enabled)
      this.db.put('project', p)
      if (!enabled) this.db.saveWindowState(id, undefined)
      this.changed()
    },
    shortcut: ({ id, desktop }) => {
      this.windows.shortcuts(this.db.require('project', id), desktop)
      this.changed()
    },
    remove: async ({ id, erase }) => {
      const p = this.db.require('project', id)
      if (p.active) throw Error('Stop the active request first.')
      if (
        erase &&
        !(await this.windows.confirm(
          'Delete ' + p.manifest.name + '?',
          'This permanently deletes the app, private data, versions and conversation in this profile.',
          'Delete everything',
        ))
      )
        return
      this.windows.live.get(id)?.owner.destroy()
      this.windows.removeLinks(id)
      for (const j of this.db.all('job', id)) await this.broker.manage(j.id, 'remove')
      for (const s of this.db.all('share'))
        if (s.owner === id || s.target === id) this.broker.unshare(s.id)
      if (erase) this.eraseSource(p)
      this.db.archive(id, erase)
      this.changed()
    },
    recover: (id) => {
      const p = this.db.require('project', id)
      p.archived = false
      if (p.installed) this.windows.shortcuts(p, !!p.desktop)
      this.db.put('project', p)
      this.changed()
    },
    importApp: () => this.importApp(),
    exportApp: async ({ id, installed }) => {
      requireOption(this.policy, 'localPackages')
      const p = this.db.require('project', id)
      const hash = installed ? p.installed?.hash : p.draftHash
      if (!hash) throw Error('No build available to export.')
      const source = this.db.bundle(hash).source
      const { filePath, canceled } = await dialog.showSaveDialog({
        defaultPath: join(exchangeFolder(this.policy) || '', source.manifest.name + '.artifact.json'),
        filters: [{ name: 'App source only', extensions: ['json'] }],
      })
      if (!filePath || canceled) return false
      checkExchange(this.policy, filePath)
      if (!filePath.toLowerCase().endsWith('.json')) throw Error('Save as .json')
      writeFileSync(filePath, archive(source))
      return true
    },
    respond: (r) =>
      this.broker.respond(
        r.id,
        z.enum(['allow', 'once', 'deny', 'yolo', 'allowMetered']).parse(r.choice),
      ),
    revoke: (id) => this.broker.revoke(id),
    yolo: (r) => this.windows.yolo(r.id, r.on),
    share: (r) => this.broker.share(r),
    unshare: (id) => this.broker.unshare(id),
    job: (r) => this.broker.manage(r.id, r.action),
    server: async (r) => {
      requireOption(this.policy, 'customMcp')
      if (r.action === 'remove') {
        await this.mcp.remove(r.id!)
        this.broker.reconcile()
      } else if (r.action === 'retry') await this.mcp.connect(this.db.require('server', r.id!))
      else {
        const selected = await dialog.showOpenDialog({
          title: 'Choose a trusted MCP server or runtime',
          properties: ['openFile'],
          filters: [{ name: 'Executable', extensions: ['exe'] }],
        })
        if (selected.canceled) return
        rejectCredential(JSON.stringify(r.args || []))
        const path = selected.filePaths[0]
        if (
          !(await this.windows.confirm(
            'Trust this local server?',
            'This program runs under your Windows account, outside the app sandbox. It will start again with this profile.\n\n' +
              path +
              ' ' +
              (r.args || []).join(' '),
            'Trust and start',
          ))
        )
          return
        await this.mcp.add(r.name || 'Local MCP', path, r.args || [])
      }
      this.changed()
    },
    dismiss: (id) => {
      const a = this.db.require('activity', id)
      a.kind = 'info'
      this.db.put('activity', a)
      this.changed()
    },
    copy: async (text) => {
      requireOption(this.policy, 'clipboard')
      await clipboard.writeText(text.slice(0, 500000))
    },
    providerHelp: async (provider) => {
      requireProvider(this.policy, provider)
      await shell.openExternal(guides[provider])
    },
    labUpdate: async (action) => {
      if (!this.updates) throw Error('GitHub updates require a registered Personal installation.')
      await this.updates.run(z.enum(['check', 'download', 'install', 'notes']).parse(action))
    },
    quit: () => app.quit(),
  }
}
