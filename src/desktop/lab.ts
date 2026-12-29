import { Notices } from '../core/notices'
import type { Issue } from '../shared/activity'
import { OpenSwim } from '../devices/open-swim'
import { WindowsDevices } from '../devices/windows'
import { intents, intentId } from '../contracts/manifest'
import { WindowsMedia, nativeBinary } from '../devices/media'
import { Explorer } from '../core/explore'
import { changeService, connectExisting } from './services'
import { serviceIds } from '../contracts/services'
import { ServiceVault } from './credentials'
import { nativeAction } from './native'
import { app, BrowserWindow, clipboard, dialog, nativeTheme, shell, ipcMain } from 'electron'
import { existsSync, readFileSync, writeFileSync, statSync, unlinkSync } from 'node:fs'
import { join, dirname } from 'node:path'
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
import { archive, unpack, hashSource, sourceSchema } from '../core/build'
import { migrationPlan } from '../core/semantic'
import { automaticPreview, privateUpdate } from '../shared/migration'
import { sessions } from '../core/sessions'
import { developmentRoute, providers, type Provider } from '../shared/agent'
import { starter } from '../shared/project'
import { exampleNames, type ExampleName } from '../shared/examples'
import type { Policy } from '../shared/profile'
import type { ActionMap, ShellEvent, Snapshot, Settings, Project } from '../shared/types'
import { switches } from '../shared/profile'
import { chrome } from './chrome'
import { Windows } from './windows'
import { hostArgs } from '../core/launch'
import { hostAppId, ownedLabLink } from '../core/launch-links'
import type { Notify } from './notifications'
import { LabUpdates } from './lab-updates'
import { DesktopGateway } from './gateway'
import { fingerprint } from '../gateway/store'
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
    recovery: z.enum(['stop', 'ask']),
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
  credentials: ServiceVault
  vault: Vault
  agents: Gateway
  mcp: Connectors
  explorer: Explorer
  broker: Broker
  studio: StudioService
  windows: Windows
  external: DesktopGateway
  private updates?: LabUpdates
  host?: BrowserWindow
  private help?: BrowserWindow
  discovering = false
  closing = false
  private pending?: Navigate
  private dirty = false
  private started = false
  readonly notices: Notices
  onIssues?: (issues: Issue[]) => void
  private fileUrl = 'lab-shell://ui/index.html'
  private dist = __dirname
  private compiler = app.isPackaged
    ? join(process.resourcesPath, 'esbuild.exe')
    : join(app.getAppPath(), 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe')
  constructor(
    public policy: Policy,
    readonly notify: Notify,
    private testRoot?: string,
    readonly npm = false,
  ) {
    const db = (this.db = new Registry(policy))
    this.notices = new Notices(db.activity.current())
    this.credentials = new ServiceVault(policy)
    this.vault = new Vault(policy)
    this.agents = new Gateway(join(policy.storage, 'Sessions'), policy, this.vault)
    this.mcp = new Connectors(db, this.agents)
    const nativeTool = (file: string) =>
      nativeBinary(this.dist, app.isPackaged ? process.resourcesPath : this.dist, file)
    const hardware = policy.profile === 'Personal' && process.platform === 'win32'
    this.broker = new Broker(db, this.mcp, this.agents, {
      devices: hardware ? [new OpenSwim(new WindowsDevices(() => nativeTool('LabDevices.exe')))] : [],
      pcHelper: () => nativeTool('LabPc.exe'),
      media: hardware ? new WindowsMedia(nativeTool) : undefined,
      theme: this.theme,
      credentials: this.credentials,
      startAtLogin: () => this.login.enabled,
      event: (id, scope, event) =>
        this.windows.guests.each((c) => {
          if (c.appId === id && c.target === scope && !c.wc.isDestroyed()) c.wc.send('lab:event', event)
        }),
      changed: this.changed,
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
      native: (...args) => this.native(...args),
    })
    this.explorer = new Explorer(this.broker)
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
      npm,
    )
    this.external = new DesktopGateway(this, () => nativeTool('LabGateway.exe'))
    this.studio = new StudioService(db, this.agents, {
      compiler: this.compiler,
      inventory: () =>
        this.broker.inventory().map(({ id, blocked, available }) => ({ id, blocked, available })),
      dir: this.dist,
      cwd: policy.storage,
      check: (id, b) => this.windows.guests.check(id, b, this.theme()),
      changed: this.changed,
      stream: (m) => this.send({ kind: 'message', message: m }),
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
      if (!this.closing) this.broker.refreshConnections()
    } finally {
      this.discovering = false
      this.changed()
    }
  }
  private get loginSettings() {
    return {
      path: process.execPath,
      name: 'Artifacts Lab ' + this.policy.profile,
      args: [...hostArgs(this.policy.profile, this.npm), '--lab-background', '--lab-login'],
    }
  }
  private get login() {
    const available = !this.testRoot && app.isPackaged && this.policy.background
    return { available, enabled: available && app.getLoginItemSettings(this.loginSettings).openAtLogin }
  }
  private startup(enabled: boolean) {
    if (!this.login.available || typeof enabled !== 'boolean')
      throw Error('Use an installed Windows profile that allows background work.')
    app.setLoginItemSettings({ ...this.loginSettings, openAtLogin: enabled, enabled })
    this.changed()
  }
  private refreshLogin() {
    // Migrate only an already enabled per-user launch item for this exact
    // profile and channel. Never re-enable a disabled Windows startup entry.
    if (this.testRoot || !app.isPackaged || !this.policy.background) return
    const settings = this.loginSettings
    const base = join(process.env.LOCALAPPDATA!, 'Programs', 'Artifacts Lab', 'Versions')
    if (dirname(dirname(process.execPath)).toLowerCase() !== base.toLowerCase()) return
    try {
      const current = app.getLoginItemSettings(settings)
      if (current.openAtLogin) return
      const previous = current.launchItems.find(
        (x) =>
          x.enabled &&
          x.scope === 'user' &&
          x.name === settings.name &&
          x.path.toLowerCase() !== process.execPath.toLowerCase() &&
          x.args.length === settings.args.length &&
          x.args.every((v, i) => v === settings.args[i]) &&
          ownedLabLink({ target: x.path, args: x.args[0] }, base, this.policy.profile),
      )
      if (previous) app.setLoginItemSettings({ ...settings, openAtLogin: true, enabled: true })
    } catch (e) {
      this.db.log('error', 'Check start at login in Settings', redact(e))
    }
  }
  async start() {
    this.refreshLogin()
    this.broker.reconcileSharing()
    this.windows.rebindShortcuts()
    await this.external.start()
    await this.mcp.start()
    const login = process.argv.includes('--lab-login')
    const start = () => {
      if (this.closing) return
      this.broker.tick('startup')
      if (login) this.broker.flows.tick('login')
      this.broker.tick()
    }
    if (this.db.all('flow').some((f) => f.enabled)) void this.discover().then(start)
    else start()
    this.updates = LabUpdates.forInstallation(this, this.testRoot)
    this.started = true
    this.changed()
  }
  private async native(c: Caller, method: string, args: unknown[]) {
    if (c.signal.aborted) throw Error('Window closed')
    if (method === 'pc.folder') {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        title: 'Choose a folder for this PC operation',
        properties: ['openDirectory'],
      })
      return canceled ? null : filePaths[0]
    }
    if (method === 'gateway.info') return this.external.info(c.appId)
    if (method === 'gateway') return this.external.configure(c.appId, args[0], c.signal)
    if (method === 'contributor') {
      const id = String(args[0])
      await this.windows.launch(id, true)
      if (args[1]) this.broker.hooks.event?.(id, 'installed', 'open:' + String(args[1]))
      return null
    }
    if (method === 'choose') {
      const [label, choices] = args as [string, string[]]
      const { response } = await dialog.showMessageBox({
        type: 'question',
        title: 'Choose a connection',
        message: label,
        detail: 'You can change this connection later in Lab.',
        buttons: [...choices, 'Cancel'],
        cancelId: choices.length,
        noLink: true,
      })
      return response < choices.length ? response : -1
    }
    if (method === 'runtimeRecovery') {
      const { response } = await dialog.showMessageBox({
        type: 'info',
        message: 'Runtime request stopped',
        detail: String(args[0]) + ' No new request will be sent automatically.',
        buttons: ['Keep current route', 'Review runtime settings'],
        defaultId: 0,
        cancelId: 0,
      })
      if (response === 1) this.open({ kind: 'navigate', page: 'Settings' })
      return
    }
    if (method === 'connect') {
      if (
        args[1] &&
        serviceIds.includes(String(args[0])) &&
        (await connectExisting(this.broker, c.appId, String(args[0]), c.signal))
      )
        return
      this.open({
        kind: 'navigate',
        page: 'Connections',
        panel:
          serviceIds.includes(String(args[0])) ||
          /^(devices|services|ai\.(images|audio|embeddings))\./.test(String(args[0]))
            ? 'services'
            : undefined,
      })
      return
    }
    return nativeAction(this, c, method, args)
  }
  private snapshot = (): Snapshot => ({
    policy: this.policy,
    theme: this.theme(),
    key: this.vault.record(),
    scenarios: this.broker.previewScenarios,
    services: this.broker.services.state(),
    credentials: this.credentials.list(),
    tasks: this.db.all('task', undefined, 100).map(({ id, appId, at, end, status, calls, images }) => ({
      id,
      appId,
      at,
      end,
      status,
      calls,
      images,
    })),
    settings: this.db.settings(),
    projects: this.db.all('project'),
    agents: [...this.agents.agents.values()],
    discovering: this.discovering,
    tools: this.mcp.tools,
    publications: this.broker.publications.info(),
    servers: this.mcp.servers(),
    grants: this.db.all('grant'),
    capabilities: this.broker.inventory(),
    handles: this.broker.files.summaries(),
    jobs: this.db.all('job'),
    flows: this.db.all('flow'),
    executions: this.db.all('execution', undefined, 150),
    login: this.login,
    approvals: this.broker.approvals(),
    activity: this.db.activity.latest(),
    issues: this.issues(),
    activityRevision: this.db.activity.revision,
    operations: this.broker.operations(),
    builds: this.studio.active.flatMap((appId) => {
      const m = this.studio.current(appId)
      return m ? [{ id: m.id, appId, at: m.at, title: 'Working in Studio', steps: m.events.length }] : []
    }),
    realPreview: this.broker.realPreview,
    pcAudit: this.db.pcAudit(),
    pcYolo: this.broker.pcYolo(),
    yolo: this.broker.yolo(),
    openIds: this.windows.openIds,
    distribution: this.npm ? 'npm' : this.updates ? 'github' : 'local',
    update: this.updates?.state,
    version: app.getVersion(),
    build: app.isPackaged ? 'Windows' : 'Development',
  })
  private failure = (id: string, error: string, preview = false) => {
    if (!this.closing) {
      this.db.log('error', 'Application error', redact(error), id, { facts: { source: 'app', preview } })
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
        if (this.started) this.publishIssues()
        this.windows?.syncWindows()
        this.send({ kind: 'change' })
      }, 30)
    }
  }
  issues = () => this.db.activity.current(this.broker.approvals())
  openIssue = (id?: string) => {
    if (this.closing) return
    const issue = id ? this.issues().find((x) => x.id === id) : undefined
    this.open({
      kind: 'navigate',
      page: 'Activity',
      appId: issue?.appId,
      panel: issue ? 'issue:' + issue.id : undefined,
    })
  }
  private publishIssues() {
    const issues = this.issues()
    this.onIssues?.(issues)
    const profile = this.policy.profile
    this.notices.update(issues, this.db.settings().notifications, (x) => {
      const appName =
        x.appId && profile === 'Personal'
          ? this.db.get('project', x.appId)?.installed?.manifest.name
          : undefined
      try {
        return this.notify(
          'Artifacts Lab · ' + profile,
          [appName, x.title].filter(Boolean).join(' · '),
          () => this.openIssue(x.id),
          true,
        )
      } catch {
        // The centre and tray still work when Windows doesn't accept a toast.
      }
    })
  }
  private setHostIdentity(window: BrowserWindow) {
    const profile = this.policy.profile
    const source = app.isPackaged ? '' : ' "' + app.getAppPath() + '"'
    const name = app.isPackaged ? 'Artifacts Lab' : 'Artifacts Lab · Development'
    window.setAppDetails({
      appId: hostAppId(profile, this.testRoot),
      appIconPath: app.isPackaged ? process.execPath : join(this.dist, 'icons', 'lab.ico'),
      appIconIndex: 0,
      relaunchCommand:
        '"' + process.execPath + '"' + source + ' ' + hostArgs(profile, this.npm).join(' '),
      relaunchDisplayName: profile === 'Personal' ? name : name + ' · Work',
    })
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
    this.setHostIdentity(win)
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
      .then(() => {
        if (
          !this.closing &&
          this.db.activity.recover(undefined, { source: 'host' }, 'Lab Guide could not open')
        )
          this.changed()
      })
      .catch(() => {
        if (win.isDestroyed()) return
        win.destroy()
        this.db.log('error', 'Lab Guide could not open')
        this.changed()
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
    this.setHostIdentity(host)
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
      this.changed()
    })
    host.webContents.on('did-finish-load', () => {
      if (
        !this.closing &&
        this.db.activity.recover(undefined, { source: 'host' }, 'Lab window interrupted')
      )
        this.changed()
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
    const args = [...(app.isPackaged ? [] : [app.getAppPath()]), ...hostArgs(profile, this.npm)]
    const proc = spawn(process.execPath, args, { detached: true, stdio: 'ignore', windowsHide: false })
    proc.on('spawn', () => {
      if (
        !this.closing &&
        this.db.activity.recover(undefined, { source: 'host' }, 'Profile could not open')
      )
        this.changed()
    })
    proc.on('error', () => {
      this.db.log('error', 'Profile could not open')
      this.changed()
    })
    proc.unref()
    this.host?.hide()
  }
  private bundledExample(name: ExampleName) {
    requireOption(this.policy, 'localPackages')
    const examples = JSON.parse(readFileSync(join(this.dist, 'examples.json'), 'utf8'))
    const source = sourceSchema.parse(examples[name])
    const hash = hashSource(source)
    const existing = this.db.all('project').find((p) => !p.archived && p.installed?.hash === hash)?.id
    return { source, existing }
  }
  private async release(
    id: string,
    desktop: boolean,
    version?: string,
    replace = false,
    reviewed?: string,
  ) {
    const p = this.db.require('project', id)
    if (p.active || p.archived || this.broker.flows.running(id))
      throw Error('Finish current tasks first.')
    const v = version ? this.db.require('version', version) : null
    if (v && v.appId !== id) throw Error('No matching release')
    const hash = v?.hash || p.draftHash
    if (!hash) throw Error('Build the app before installing it.')
    const bundle = this.db.bundle(hash)
    if (bundle.source.manifest.sdkVersion !== 2)
      throw Error('This is an SDK v1 source backup. Review it in Studio first.')
    if (p.upgrade && !p.upgrade.accepted && (reviewed !== hash || !this.windows.hasPreview(id, hash)))
      throw Error(
        'Open the converted preview in Studio and review this exact draft before installing it.',
      )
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
    if (
      hash !== p.installed?.hash &&
      intents(bundle.source.manifest).some((x) => ['pc.execute', 'pc.run'].includes(intentId(x)))
    ) {
      const ok = await this.windows.confirm(
        'Install an app with PC Access?',
        bundle.source.manifest.name +
          ' can ask to run code as your Windows account. That code could read or change files and use the network. Installation grants no access. New builds require new approvals.',
        'Install and ask first',
      )
      if (!ok) throw Error('No changes were made.')
    }
    const previous = p.installed?.manifest.gateway
    const next = bundle.source.manifest.gateway
    const previousHash = previous
      ? fingerprint(
          previous.capabilities.some((c) => c.handler === 'pc')
            ? [previous, p.installed!.hash]
            : previous,
        )
      : undefined
    if (
      previous &&
      (!next ||
        previousHash !==
          fingerprint(next.capabilities.some((c) => c.handler === 'pc') ? [next, hash] : next))
    ) {
      const ok = await this.windows.confirm(
        'Review service changes',
        p.manifest.name +
          ' changes its external capabilities. Previous access and repository connections will stop. Stored records stay local. Review and reconnect clients in Connections → Gateway.' +
          (next
            ? '\n\n' +
              next.capabilities.map((c) => c.kind + ' · ' + c.title + ' v' + c.version).join('\n')
            : ''),
        'Install and reset access',
      )
      if (!ok) throw Error('No changes were made.')
    }
    this.db.release(id, hash, version, replace, (r) => this.windows.shortcuts(r, desktop), reviewed)
    await this.external.updated(id, previousHash)
    this.broker.reconcile(id)
    this.broker.reconcileSharing(id)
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
        (source.manifest.sdkVersion === 2
          ? 'Create a new isolated draft of “'
          : 'This app uses SDK v1. Preserve its source and review conversion in Studio without running “') +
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
    rejectCredential(JSON.stringify(source))
    const p = this.db.add(source.manifest.description, developmentRoute(this.db.settings()), 'import')
    try {
      if (source.manifest.sdkVersion !== 2) {
        this.db.publishDraft(
          p.id,
          { hash: hashSource(source), source, js: '' },
          'Original SDK v1 package',
        )
        this.db.protectLegacy(p.id)
        this.changed()
      } else await this.studio.manual(p.id, source)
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
    gatewayStatus: () => this.external.status(),
    gatewayManage: (q) => this.external.manage(q),
    gatewayTrial: ({ id, input, denied }) => this.broker.gateway.trial(id, input, denied),
    migration: (id) => migrationPlan(this.db.checkOriginal(id)),
    prepareMigration: async ({ id, original, automatic }) => {
      const p = this.db.require('project', id)
      if (
        !p.upgrade ||
        p.upgrade.accepted ||
        p.draftHash !== original ||
        p.upgrade.source !== original ||
        p.active ||
        p.archived
      )
        throw Error('Reopen the original upgrade report.')
      const plan = await migrationPlan(this.db.checkOriginal(id))
      if (plan.review.length || plan.checks.length)
        throw Error('Some calls need your review in Studio. The original is unchanged.')
      const current = this.db.require('project', id)
      if (current.draftHash !== original) throw Error('The draft changed. Reopen Studio.')
      if (automatic && !automaticPreview(current, plan, this.policy.profile))
        throw Error('Review the app before previewing it.')
      await this.studio.manual(id, plan.source)
    },
    updateAndOpen: async (request) => {
      // Only the trusted shell can ask. Recreate the plan here, never accept
      // source, capabilities or a replacement bundle supplied by the renderer.
      const { id, original, version } = request
      const plan = await migrationPlan(this.db.checkOriginal(id))
      const p = this.db.require('project', id)
      if (
        p.draftHash !== original ||
        p.installed?.version !== version ||
        !privateUpdate(p, plan, this.policy.profile) ||
        this.broker.flows.running(id)
      )
        throw Error('Open the app again to review the update.')
      const bundle = await this.studio.build(id, plan.source, AbortSignal.timeout(25000))
      if (this.closing || this.broker.flows.running(id)) throw Error('Finish current tasks first.')
      this.db.installPrivateUpdate(request, plan, bundle)
      this.broker.reconcile(id)
      this.broker.reconcileSharing(id)
      this.changed()
      await this.windows.launch(id)
    },
    recoverOriginal: async (id) => {
      const p = this.db.require('project', id)
      this.db.checkOriginal(id)
      if (p.active || p.archived || this.broker.flows.running(id) || this.windows.live.has(id))
        throw Error('Close the app and finish running tasks before recovery.')
      if (
        !(await this.windows.confirm(
          'Restore original SDK v1 work?',
          'Save the current draft and installed data, then restore the original source and values. The original stays paused for review. New permissions, shared views and schedules will be removed.',
          'Restore original',
        ))
      )
        return false
      const now = this.db.require('project', id)
      if (
        now.draftHash !== p.draftHash ||
        now.installed?.hash !== p.installed?.hash ||
        now.active ||
        this.windows.live.has(id) ||
        this.broker.flows.running(id)
      )
        throw Error('The app changed. Review recovery again.')
      this.broker.reconcile(id)
      this.windows.closePreview()
      this.db.rollbackUpgrade(id)
      this.broker.reconcileSharing(id)
      this.broker.files.forget(id)
      const restored = this.db.require('project', id)
      this.windows.removeLinks(id)
      if (restored.installed) this.windows.shortcuts(restored, !!restored.desktop)
      this.broker.hooks.accessChanged?.()
      this.changed()
      return true
    },
    guide: this.guide,
    snapshot: () => this.snapshot(),
    trial: (t) => this.explorer.run(t, () => !!this.host?.isFocused()),
    cancelTrial: (key) => this.explorer.cancel(key),
    exploreDraft: (ids) => this.explorer.draft(ids),
    scenario: ({ id, name }) => this.broker.setScenario(id, name),
    service: (c) => changeService(this.broker, c),
    credential: async (c) => {
      await this.credentials.change(c)
      this.broker.reconcile()
      this.changed()
    },
    cancelTask: (id) => this.broker.ai.cancel(id),
    key: async (v) => {
      const old = this.vault.record()?.id
      await this.vault.change(v)
      if (old && old !== this.vault.record()?.id) this.studio.invalidateKey(old)
      this.broker.reconcile()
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
      if (key === 'background' && !enabled && this.login.enabled) this.startup(false)
      this.db.setPolicy(key, enabled)
      if (key === 'sharing' && !enabled) this.broker.reconcileSharing()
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
      if (Object.hasOwn(v, 'runtime')) this.broker.reconcile()
      if (v.theme) this.windows.publishTheme()
      this.changed()
    },
    sessions: (id) => sessions(this.db, id),
    reviewTurn: (r) => this.studio.reviewTurn(r),
    changeSession: (change) => this.studio.changeSession(change),
    preferences: ({ id, settings, session }) => this.studio.setAgent(id, settings, session),
    studio: ({ id, limit }) => {
      const session = this.db.require('project', id).sessionId ?? id
      const messages = this.db.conversation(id, session, Math.min(Math.max(1, limit), 500)).reverse()
      const active = this.studio.current(id)
      if (active && messages.at(-1)?.id === active.id) messages[messages.length - 1] = active
      return {
        messages,
        count: this.db.conversationCount(id, session),
        versions: this.db.all('version', id),
        keys: this.db.keys(id, 'installed'),
      }
    },
    create: (r) => this.studio.create(r.input, r.settings),
    send: (r) => this.studio.send(r.id, r.input, r.session),
    cancel: (id) => this.studio.cancel(id),
    queue: (q) => this.studio.queue(q),
    draft: (r) => this.studio.persist(r.id, r.input, r.session),
    handover: (r) => this.studio.handover(r.id, r.summary, r.cancel, r.session),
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
      if (
        hash &&
        hash !== p.draftHash &&
        hash !== p.upgrade?.source &&
        hash !== p.upgrade?.installed?.hash &&
        !this.db.all('version', id).some((v) => v.hash === hash)
      )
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
    install: (r) => this.release(r.id, r.desktop, undefined, false, r.reviewed),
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
      this.broker.reconcile(id)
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
      this.broker.publications.reconcile(id, true)
      this.broker.flows.reconcile(id, true)
      this.broker.files.forget(id)
      this.broker.reconcile(id)
      for (const j of this.db.all('job', id)) await this.broker.manage(j.id, 'remove')
      if (erase) this.eraseSource(p)
      await this.external.forget(id, erase)
      this.db.archive(id, erase)
      this.external.router.sync()
      this.changed()
    },
    recover: (id) => {
      const p = this.db.require('project', id)
      p.archived = false
      if (p.installed) this.windows.shortcuts(p, !!p.desktop)
      this.db.put('project', p)
      this.changed()
    },
    exampleCopies: () =>
      Object.fromEntries(exampleNames.map((name) => [name, this.bundledExample(name).existing])),
    example: async (raw) => {
      const request = z
        .object({ name: z.enum(exampleNames), install: z.boolean() })
        .strict()
        .parse(raw)
      const { source, existing } = this.bundledExample(request.name)
      if (request.install && existing) return existing
      const id = await this.importSource(source)
      if (request.install) await this.release(id, false)
      return id
    },
    importApp: () => this.importApp(),
    exportApp: async ({ id, installed, original }) => {
      requireOption(this.policy, 'localPackages')
      const p = this.db.require('project', id)
      const hash = original ? p.upgrade?.source : installed ? p.installed?.hash : p.draftHash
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
    withdraw: ({ owner, name }) => this.broker.publications.withdraw(owner, name),
    pcAccess: ({ id, enabled }) => this.broker.pcAccess(id, z.boolean().parse(enabled)),
    revoke: (id) => this.broker.revoke(id),
    yolo: (r) => this.windows.yolo(r.id, r.on === true, r.pc === true),
    forgetHandle: ({ appId, id }) => {
      this.broker.files.release(appId, id)
      this.broker.reconcile(appId)
    },
    saveFlow: ({ appId, recipe, id }) => this.broker.flows.save(appId, recipe, id).id,
    startup: (enabled) => this.startup(enabled),
    automation: (r) => {
      this.broker.flows.control(r.id, r.action)
    },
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
    history: (q) => this.db.activity.page(q),
    acknowledge: (id) => {
      this.db.activity.change(id, 'seen')
      this.changed()
    },
    dismiss: (id) => {
      this.db.activity.change(id, 'dismissed')
      this.changed()
    },
    restoreIssue: (id) => {
      this.db.activity.change(id, 'open')
      this.changed()
    },
    stopOperation: (id) => this.broker.stopOperation(z.string().uuid().parse(id)),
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
      await this.updates.run(z.enum(['check', 'download', 'install', 'update', 'notes']).parse(action))
    },
    quit: () => app.quit(),
  }
}
