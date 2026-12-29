import {
  app,
  ipcMain,
  BrowserWindow,
  dialog,
  Menu,
  shell,
  type WebContentsView,
  type WebContents,
} from 'electron'
import { join, dirname, basename } from 'node:path'
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  unlinkSync,
  copyFileSync,
  lstatSync,
} from 'node:fs'
import { hostArgs } from '../core/launch'
import { registered } from './registration'
import { hostAppId, ownedLabLink } from '../core/launch-links'
import { type GuestContext, Guests } from './guest'
import { Registry } from '../core/registry'
import { windowPlacement } from './placement'
import type { Caller, Broker } from '../core/broker'
import type { ActionMap, Bounds, Media, Project, Selection, ShellEvent } from '../shared/types'
import { redact } from '../agents/process'
import { requireOption } from '../core/policy'
import { frameUrl, type FrameCommand, type FrameState, type WindowStyle } from '../shared/frame'
import { chrome, surface, captureVisible } from './chrome'
export function caller(c: GuestContext): Caller {
  return {
    ...c,
    windowId: c.wc.id,
    activated: () => !!c.activation && Date.now() - c.activation < 4500,
    focused: () => !!c.owner?.isFocused() && c.wc.isFocused(),
    delta: (key, chunk) => {
      if (!c.wc.isDestroyed()) c.wc.send('lab:delta', key, chunk)
    },
  }
}
const tearDown = (owner: BrowserWindow | undefined, view: WebContentsView | undefined) => {
  if (!view) return
  if (owner && !owner.isDestroyed() && owner.contentView.children.includes(view))
    owner.contentView.removeChildView(view)
  if (!view.webContents.isDestroyed()) view.webContents.close()
}
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
type Live = {
  owner: BrowserWindow
  ctx: GuestContext
  view: WebContentsView
  menu?: Menu
  style?: WindowStyle
  request?: string
  backdrop?: string
  menuKey?: string
  frameKey?: string
}
type Hooks = {
  guide: () => void
  host: () => BrowserWindow | undefined
  theme: () => string
  changed: () => void
  send: (event: ShellEvent) => void
  open: (e: Extract<ShellEvent, { kind: 'navigate' }>) => void
  failure: (appId: string, detail: string, preview?: boolean) => void
}
export class Windows {
  readonly guests: Guests
  readonly live = new Map<string, Live>()
  private preview?: Live
  private serial = 0
  private opening?: string
  private layout: ActionMap['preview'][0] = {}
  private selecting?: string
  private dir: string
  constructor(
    public db: Registry,
    private broker: Broker,
    private hooks: Hooks,
    dist: string,
    private testRoot?: string,
    private npm = false,
  ) {
    this.dir = dist
    ipcMain.on('lab:frame-action', (e, command: FrameCommand) => {
      const live = [...this.live.values()].find(
        (x) => !x.owner.isDestroyed() && x.owner.webContents === e.sender,
      )
      if (!live || e.senderFrame !== e.sender.mainFrame || e.senderFrame.url !== frameUrl || !command)
        return
      try {
        if (command.kind === 'ready') {
          delete live.frameKey
          this.sync(live)
        } else if (command.kind === 'menu' && !live.request) this.popup(live)
        else if (command.kind === 'attention' && !live.request && live.owner.isFocused()) {
          const id = live.ctx.appId
          const issue = this.db.activity.current(this.broker.approvals()).find((x) => x.appId === id)
          if (issue)
            this.hooks.open({
              kind: 'navigate',
              page: 'Activity',
              appId: id,
              panel: 'issue:' + issue.id,
            })
        } else if (command.kind === 'permissions' && !live.request && live.owner.isFocused())
          this.hooks.open({
            kind: 'navigate',
            page: 'Connections',
            appId: live.ctx.appId,
            panel: 'permissions',
          })
        else if (command.kind === 'answer' && command.id === live.request && live.owner.isFocused()) {
          const a = this.broker
            .approvals()
            .find((a) => a.id === command.id && a.windowId === live.ctx.wc.id)
          if (a) this.broker.respond(a.id, command.choice)
          this.sync(live)
        } else if (command.kind === 'stopYolo') this.yolo(live.ctx.appId, false)
        else if (command.kind === 'stopPick') this.pick(live, false)
      } catch (error) {
        this.hooks.failure(live.ctx.appId, redact(error))
      }
    })
    this.guests = new Guests(dist, {
      invoke: (c, m, a) => broker.call(caller(c), m, a),
      select: (c, v) => void this.select(c, v),
      surface: (c) => {
        const live = this.live.get(c.appId)
        if (live?.ctx === c) void this.paint(live)
      },
      error: (c, error) => {
        if (c.target !== 'check') hooks.failure(c.appId, error, c.target === 'preview')
      },
    })
  }
  private icon(p: Project) {
    const m = p.installed?.manifest || p.manifest
    const root = join(this.db.policy.storage, 'Icons')
    mkdirSync(root, { recursive: true })
    const file = join(root, p.id + '.ico')
    copyFileSync(join(this.dir, 'icons', m.icon + '-' + m.tone + '.ico'), file)
    return file
  }
  private appID(id: string) {
    return hostAppId(this.db.policy.profile, this.testRoot) + '.' + id.replaceAll('-', '')
  }
  private args(id: string, npm = this.npm) {
    const prefix = app.isPackaged ? '' : '"' + app.getAppPath() + '" '
    return (
      prefix +
      '--lab-profile=' +
      this.db.policy.profile +
      ' --lab-app=' +
      id +
      (npm ? ' --lab-source=npm' : '')
    )
  }
  private links(id: string) {
    const root = join(this.db.policy.storage, 'Links')
    mkdirSync(root, { recursive: true })
    const file = join(root, id + '.json')
    const paths: string[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
    return { paths, file }
  }
  removeLinks(id: string) {
    const { paths, file } = this.links(id)
    for (const path of paths) {
      if (!existsSync(path) || !path.endsWith('.lnk')) continue
      try {
        if (shell.readShortcutLink(path).appUserModelId === this.appID(id)) unlinkSync(path)
      } catch {}
    }
    if (existsSync(file)) unlinkSync(file)
  }
  shortcuts(p: Project, desktop: boolean) {
    if (!p.installed) throw Error('Install the app first.')
    const profile = this.db.policy.profile
    const start = this.testRoot
      ? join(this.testRoot, 'Start Menu')
      : join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    const desk = this.testRoot ? join(this.testRoot, 'Desktop') : app.getPath('desktop')
    const dir = join(start, 'Artifacts Lab', profile)
    mkdirSync(dir, { recursive: true })
    if (desktop) mkdirSync(desk, { recursive: true })
    let name = p.installed.manifest.name.replace(/[. ]+$/, '').slice(0, 55)
    if (!name || /^(CON|PRN|AUX|NUL|COM\d|LPT\d)(\.|$)/i.test(name)) name = 'Lab ' + name
    const { paths, file } = this.links(p.id)
    const details = {
      target: process.execPath,
      args: this.args(p.id),
      cwd: dirname(process.execPath),
      description: 'Artifacts Lab · ' + profile + ' · ' + name,
      icon: this.icon(p),
      iconIndex: 0,
      appUserModelId: this.appID(p.id),
    }
    const newLinks: string[] = [],
      backups = new Map<string, Buffer>()
    try {
      for (const folder of desktop ? [dir, desk] : [dir]) {
        const title = name + (folder === desk && profile === 'Work' ? ' · Work' : '')
        let path = join(folder, title + '.lnk')
        if (existsSync(path) && shell.readShortcutLink(path).appUserModelId !== details.appUserModelId)
          path = join(folder, title + ' · ' + p.id.slice(0, 7) + '.lnk')
        if (existsSync(path)) {
          if (shell.readShortcutLink(path).appUserModelId !== details.appUserModelId)
            throw Error('Another shortcut already uses this name.')
          backups.set(path, readFileSync(path))
        }
        if (!shell.writeShortcutLink(path, 'create', details))
          throw Error('Windows could not create the shortcut.')
        newLinks.push(path)
      }
      writeFileSync(file, JSON.stringify(newLinks))
      for (const path of paths)
        if (
          !newLinks.includes(path) &&
          existsSync(path) &&
          shell.readShortcutLink(path).appUserModelId === details.appUserModelId
        )
          unlinkSync(path)
      p.desktop = desktop
      this.db.put('project', p)
    } catch (e) {
      for (const path of newLinks)
        if (backups.has(path)) writeFileSync(path, backups.get(path)!)
        else if (existsSync(path)) unlinkSync(path)
      throw e
    }
  }
  rebindShortcuts() {
    // Only refresh Lab-owned links in a versioned per-user installation.
    const base = join(
      this.testRoot || process.env.LOCALAPPDATA!,
      'Programs',
      'Artifacts Lab',
      'Versions',
    )
    if (!app.isPackaged || dirname(dirname(process.execPath)).toLowerCase() !== base.toLowerCase())
      return
    // Setup owns one Start link. A second Start entry, desktop shortcut or
    // existing pin may still reference an earlier version of this same install.
    // Only the registered host may refresh them. Never create or remove a pin.
    const start = this.testRoot
      ? join(this.testRoot, 'Start Menu')
      : join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    const desktop = this.testRoot ? join(this.testRoot, 'Desktop') : app.getPath('desktop')
    const pinned = this.testRoot
      ? join(this.testRoot, 'TaskBar')
      : join(
          app.getPath('appData'),
          'Microsoft',
          'Internet Explorer',
          'Quick Launch',
          'User Pinned',
          'TaskBar',
        )
    const profile = this.db.policy.profile
    const personal = profile === 'Personal'
    if (this.npm) {
      // A separate Start entry keeps the installer registration intact. Never
      // adopt arbitrary links, even when their display names happen to match.
      const dir = join(start, 'Artifacts Lab')
      const name = 'Artifacts Lab · ' + profile + ' (npm)'
      const path = join(dir, name + '.lnk')
      const args = hostArgs(profile, true).join(' ')
      const appUserModelId = hostAppId(profile, this.testRoot)
      try {
        mkdirSync(dir, { recursive: true })
        if (lstatSync(dir).isSymbolicLink()) throw Error('Linked Start folder.')
        const exists = existsSync(path)
        let refresh = true
        if (exists) {
          if (!lstatSync(path).isFile()) throw Error('Linked Start shortcut.')
          const link = shell.readShortcutLink(path)
          if (
            link.args !== args ||
            link.appUserModelId !== appUserModelId ||
            !ownedLabLink({ target: link.target, args: '--lab-profile=' + profile }, base, profile)
          )
            throw Error('Another shortcut already uses this name.')
          refresh = link.target.toLowerCase() !== process.execPath.toLowerCase()
        }
        if (
          refresh &&
          !shell.writeShortcutLink(path, exists ? 'update' : 'create', {
            target: process.execPath,
            args,
            cwd: dirname(process.execPath),
            description: name,
            icon: process.execPath,
            iconIndex: 0,
            appUserModelId,
          })
        )
          throw Error('Windows could not create the npm shortcut.')
      } catch (e) {
        this.db.log('error', 'Lab shortcut', redact(e))
      }
    } else if (!personal || registered(this.testRoot)) {
      for (const dir of [start, desktop, pinned]) {
        for (const name of personal
          ? ['Artifacts Lab.lnk', 'Artifacts Lab · Personal.lnk']
          : ['Artifacts Lab · Work.lnk']) {
          const path = join(dir, name)
          try {
            if (!existsSync(path) || !lstatSync(path).isFile() || lstatSync(dir).isSymbolicLink())
              continue
            const link = shell.readShortcutLink(path)
            if (
              !ownedLabLink(link, base, profile) ||
              (link.target.toLowerCase() === process.execPath.toLowerCase() &&
                link.appUserModelId === hostAppId(profile))
            )
              continue
            const old = dirname(link.target)
            if (
              lstatSync(old).isSymbolicLink() ||
              readFileSync(join(old, '.lab-build'), 'utf8').trim() !== 'Artifacts Lab'
            )
              continue
            if (
              !shell.writeShortcutLink(path, 'update', {
                target: process.execPath,
                cwd: dirname(process.execPath),
                args: '--lab-profile=' + profile,
                appUserModelId: hostAppId(profile),
                ...(!link.icon || link.icon.toLowerCase() === link.target.toLowerCase()
                  ? { icon: process.execPath, iconIndex: 0 }
                  : {}),
              })
            )
              throw Error('Could not update a Windows shortcut. Open Lab from Start.')
          } catch (e) {
            this.db.log('error', 'Lab shortcut', redact(e))
          }
        }
      }
    }
    for (const p of this.db.all('project')) {
      if (!p.installed || p.archived) continue
      try {
        for (const path of this.links(p.id).paths) {
          const folder = dirname(path).toLowerCase()
          if (
            folder !== desktop.toLowerCase() &&
            folder !== join(start, 'Artifacts Lab', profile).toLowerCase()
          )
            continue
          if (
            !existsSync(path) ||
            !path.endsWith('.lnk') ||
            !lstatSync(path).isFile() ||
            lstatSync(dirname(path)).isSymbolicLink()
          )
            continue
          const l = shell.readShortcutLink(path)
          if (
            (l.target === process.execPath && l.args === this.args(p.id)) ||
            l.appUserModelId !== this.appID(p.id) ||
            (l.args !== this.args(p.id, true) && l.args !== this.args(p.id, false))
          )
            continue
          if (
            basename(l.target) !== 'Artifacts Lab.exe' ||
            (dirname(dirname(l.target)).toLowerCase() !== base.toLowerCase() &&
              (!/^[a-z]:\\/i.test(l.target) ||
                readFileSync(join(dirname(l.target), '.lab-build'), 'utf8').trim() !== 'Artifacts Lab'))
          )
            continue
          if (
            !shell.writeShortcutLink(path, 'update', {
              target: process.execPath,
              args: this.args(p.id),
              cwd: dirname(process.execPath),
            })
          )
            throw Error('Refresh the app shortcut from App settings.')
        }
      } catch (e) {
        this.hooks.failure(p.id, redact(e))
      }
    }
  }
  private popup(live: Live) {
    live.menu?.items[0].submenu?.popup({ window: live.owner, x: 10, y: 39 })
  }
  private pick(live: Live, active: boolean) {
    this.selecting = active ? live.ctx.appId : undefined
    live.ctx.wc.send('lab:pick', active)
    this.menu(live)
    live.ctx.wc.focus()
  }
  private async paint(live: Live) {
    const ctx = live.ctx
    const color = await surface(ctx.wc)
    if (ctx !== live.ctx || live.owner.isDestroyed()) return
    const next = chrome(this.hooks.theme(), color)
    if (live.style?.color === next.color) {
      this.sync(live)
      return
    }
    live.style = next
    live.owner.setTitleBarOverlay(live.style)
    this.sync(live)
  }
  // A Windows shortcut can show its frame before native sizing has settled.
  // Never apply a zero-size/minimized layout. Recheck the live child after show,
  // focus and restore, without making a child hidden for approval visible.
  private layoutApp(live: Live, repaint = false) {
    const { owner, view, ctx } = live
    if (owner.isDestroyed() || !owner.isVisible() || owner.isMinimized() || ctx.wc.isDestroyed()) return
    const [width, height] = owner.getContentSize()
    const top = 40
    if (width < 1 || height <= top) return
    // A view first attached to a hidden Windows frame can stay clipped even
    // after invalidate(). Attach the current guest only on a visible frame.
    const attach = !owner.contentView.children.includes(view)
    if (attach) {
      view.setVisible(false)
      owner.contentView.addChildView(view)
    }
    const bounds = view.getBounds()
    if (bounds.x || bounds.y !== top || bounds.width !== width || bounds.height !== height - top)
      view.setBounds({ x: 0, y: top, width, height: height - top })
    if (attach && !live.request) {
      view.setVisible(true)
      if (owner.isFocused()) ctx.wc.focus()
    }
    if (repaint && !live.request && view.getVisible()) ctx.wc.invalidate()
  }
  private sync(live: Live) {
    const { ctx, owner, view } = live
    if (owner.isDestroyed() || ctx.wc.isDestroyed()) return
    const id = ctx.appId,
      installed = this.db.get('project', id)?.installed
    if (!installed) return
    const approval = this.broker.approvals().find((x) => x.windowId === ctx.wc.id && x.appId === id)
    const previous = live.request
    live.request = approval?.id
    const yolo = this.broker.yolo().includes(id)
    if (approval && !previous) {
      // A trusted owner view covers the app, so untrusted app content cannot
      // draw over the approval buttons or receive their clicks.
      const snap = ctx.wc.capturePage().catch(() => undefined)
      view.setVisible(false)
      owner.webContents.focus()
      void snap.then((image) => {
        if (image && !image.isEmpty() && !owner.isDestroyed() && live.request === approval.id) {
          live.backdrop = 'data:image/jpeg;base64,' + image.toJPEG(74).toString('base64')
          this.sync(live)
        }
      })
    } else if (!approval && previous) {
      delete live.backdrop
      view.setVisible(true)
      this.layoutApp(live, true)
      if (owner.isFocused()) ctx.wc.focus()
    }
    const issues = this.db.activity.current(this.broker.approvals()).filter((x) => x.appId === id)
    const first = issues[0]
    const state: FrameState = {
      attention: first && {
        id: first.id,
        count: issues.length,
        title: first.title,
        severity: first.severity,
      },
      manifest: installed.manifest,
      theme: this.hooks.theme(),
      style: live.style || chrome(this.hooks.theme()),
      profile: this.db.policy.profile,
      pick: this.selecting === id,
      grants: this.db.count('grant', id),
      yolo,
      approval,
      backdrop: live.backdrop,
    }
    const key = JSON.stringify([
      ctx.wc.id,
      installed.hash,
      state.theme,
      state.style,
      state.pick,
      state.grants,
      yolo,
      approval?.id,
      state.attention,
      !!live.backdrop,
    ])
    if (key === live.frameKey) return
    live.frameKey = key
    owner.setTitle(this.title(id))
    owner.webContents.send('lab:frame', state)
  }
  syncWindows() {
    for (const item of this.live.values()) this.menu(item)
  }
  approvals() {
    const a = this.broker.approvals().findLast((item) => !!item.windowId)
    if (a && !a.preview) {
      const live = this.live.get(a.appId)
      if (live && live.ctx.wc.id === a.windowId) {
        this.sync(live)
        if (!live.owner.isFocused()) live.owner.flashFrame(true)
        return
      }
    }
    this.hooks.open({ kind: 'navigate', page: 'Activity', panel: 'approval' })
  }
  private menu(live: Live) {
    const id = live.ctx.appId
    const open = (panel?: string) =>
      this.hooks.open({ kind: 'navigate', page: 'Studio', appId: id, panel })
    const yolo = this.broker.yolo().includes(id)
    const pick = this.selecting === id
    const key = [pick, yolo, this.db.policy.yolo].join('/')
    if (live.menuKey === key) return this.sync(live)
    live.menuKey = key
    live.menu = Menu.buildFromTemplate([
      {
        label: yolo ? 'Lab · YOLO on' : 'Lab',
        submenu: [
          { label: 'Edit in Studio', accelerator: 'Ctrl+E', click: () => open() },
          {
            label: pick ? 'Stop selecting' : 'Select element to improve',
            accelerator: 'Ctrl+Shift+E',
            click: () => {
              this.selecting = pick ? undefined : id
              live.ctx.wc.send('lab:pick', !pick)
              this.menu(live)
            },
          },
          { role: 'editMenu' },
          { type: 'separator' },
          { label: 'Permissions', click: () => open('permissions') },
          { label: 'Settings', click: () => open('appSettings') },
          { label: 'Version history', click: () => open('history') },
          ...(this.db.policy.yolo
            ? [
                {
                  label: yolo ? 'Turn off YOLO' : 'YOLO for this window…',
                  click: () => {
                    if (yolo) this.yolo(id, false)
                    else open('permissions')
                  },
                },
              ]
            : []),
          { type: 'separator' },
          { label: 'Lab Guide', click: this.hooks.guide },
          { label: 'Open Library', click: () => this.hooks.open({ kind: 'navigate', page: 'Library' }) },
          { role: 'close' },
        ],
      },
      { role: 'editMenu' },
      ...(pick
        ? [
            {
              label: 'Select an element · Esc to cancel',
              click: () => {
                this.selecting = undefined
                live.ctx.wc.send('lab:pick', false)
                this.menu(live)
              },
            },
          ]
        : []),
    ])
    this.sync(live)
  }
  yolo(id: string, on: boolean, pc = false) {
    const item = this.live.get(id)
    if (!item) throw Error('Open the installed app first.')
    this.broker.temporaryGrant(caller(item.ctx), on, pc)
    item.owner.setTitle(this.title(id))
    this.menu(item)
  }
  private title(id: string) {
    return (
      this.db.require('project', id).installed!.manifest.name +
      (this.db.policy.profile === 'Work' ? ' · Work' : '') +
      (this.broker.yolo().includes(id) ? '  •  YOLO on' : '')
    )
  }
  private async select(c: GuestContext, v: Selection | null) {
    const id = c.appId
    if (c.target === 'installed') {
      const item = this.live.get(id)
      this.selecting = undefined
      if (item) this.menu(item)
      if (!v) return
      const p = this.db.require('project', id)
      p.input.selection = v
      if (this.db.policy.attachments && p.input.media.length < 8) {
        try {
          p.input.media.push(await this.screenshot(c.wc, 'Running app'))
        } catch {}
      }
      const fresh = this.db.require('project', id)
      fresh.input.selection = v
      const capture = p.input.media.at(-1)
      if (
        capture &&
        capture.name === 'Running app.png' &&
        fresh.input.media.length < 8 &&
        !fresh.input.media.some((x) => x.hash === capture.hash)
      )
        fresh.input.media.push(capture)
      this.db.put('project', fresh)
      this.hooks.open({ kind: 'navigate', page: 'Studio', appId: id })
    } else this.hooks.send({ kind: 'selection', appId: id, value: v })
  }
  private bindKeys(ctx: GuestContext) {
    ctx.wc.on('before-input-event', (e, k) => {
      if (k.type === 'keyDown' && k.key === 'F1' && !k.isAutoRepeat) {
        e.preventDefault()
        this.hooks.guide()
        return
      }
      const live = this.live.get(ctx.appId)
      if (live?.ctx === ctx && k.type === 'keyDown' && k.alt && k.key.toLowerCase() === 'l') {
        e.preventDefault()
        this.popup(live)
        return
      }
      if (
        live?.ctx === ctx &&
        k.type === 'keyDown' &&
        k.control &&
        k.shift &&
        k.key.toLowerCase() === 'e'
      ) {
        e.preventDefault()
        this.pick(live, this.selecting !== ctx.appId)
        return
      }
      if (k.type === 'keyDown' && k.control && k.key.toLowerCase() === 'e' && !k.shift) {
        e.preventDefault()
        this.hooks.open({ kind: 'navigate', page: 'Studio', appId: ctx.appId })
      }
    })
  }
  async launch(id: string, fromApp = false) {
    const current = this.live.get(id)
    if (current && !current.owner.isDestroyed()) {
      current.owner.show()
      current.owner.focus()
      this.layoutApp(current, true)
      return
    }
    const p = this.db.require('project', id)
    if (!p.installed || p.archived) throw Error('This app is not installed.')
    if (p.installed.manifest.sdkVersion !== 2) {
      if (fromApp) throw Error('Upgrade this provider first.')
      this.hooks.open({ kind: 'navigate', page: 'Library', appId: id, panel: 'openUpgrade' })
      return
    }
    const openingAt = Date.now()
    const b = this.db.bundle(p.installed.hash),
      icon = this.icon(p)
    const placement = windowPlacement(this.db, id)
    const owner = new BrowserWindow({
      ...placement.options,
      show: false,
      title: this.title(id),
      titleBarStyle: 'hidden',
      titleBarOverlay: chrome(this.hooks.theme()),
      icon,
      backgroundColor: this.hooks.theme() === 'dark' ? '#202126' : '#faf9f6',
      webPreferences: {
        preload: join(this.dir, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
      },
    })
    owner.setMenu(null)
    owner.on('page-title-updated', (e) => e.preventDefault())
    owner.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    owner.webContents.on('will-navigate', (e) => e.preventDefault())
    owner.setAppDetails({
      appId: this.appID(id),
      appIconPath: icon,
      appIconIndex: 0,
      relaunchCommand: '"' + process.execPath + '" ' + this.args(id),
      relaunchDisplayName: p.installed.manifest.name,
    })
    try {
      await owner.loadURL(frameUrl)
      const { view, ctx } = await this.guests.create(
        id,
        b,
        'installed',
        this.hooks.theme(),
        p.installed.version,
        owner,
      )
      if (this.live.has(id) || this.db.get('project', id)?.installed?.hash !== b.hash) {
        tearDown(owner, view)
        owner.destroy()
        return
      }
      const item: Live = { owner, view, ctx }
      this.live.set(id, item)
      if (!fromApp) this.broker.flows.tick('open', Date.now(), id)
      this.menu(item)
      let mounted = false
      const resize = () => mounted && this.layoutApp(item)
      const refresh = () => mounted && this.layoutApp(item, true)
      owner.on('resize', resize)
      owner.on('show', refresh)
      owner.on('restore', refresh)
      owner.on('focus', () => {
        owner.flashFrame(false)
        refresh()
      })
      owner.webContents.on('before-input-event', (e, k) => {
        if (k.type === 'keyDown' && k.key === 'F1' && !k.isAutoRepeat) {
          e.preventDefault()
          this.hooks.guide()
          return
        }
        if (k.type === 'keyDown' && !item.request && k.alt && k.key.toLowerCase() === 'l') {
          e.preventDefault()
          this.popup(item)
        }
        if (k.control && ['r', '+', '=', '-', '0'].includes(k.key)) e.preventDefault()
      })
      owner.on('closed', () => {
        this.live.delete(id)
        tearDown(undefined, item.view)
        if (this.selecting === id) this.selecting = undefined
        this.hooks.changed()
      })
      this.bindKeys(ctx)
      await this.paint(item)
      if (owner.isDestroyed()) return
      placement.show(owner)
      // STARTUPINFO can override the first ShowWindow. Electron has already
      // emitted 'show' and 'focus' and may emit neither on the native reveal.
      if (process.platform === 'win32' && !owner.isVisible()) {
        const WM_SHOWWINDOW = 0x0018
        owner.hookWindowMessage(WM_SHOWWINDOW, (show) => {
          // Wait until Windows has applied visibility outside the window procedure.
          if (show[0]) setImmediate(refresh)
        })
      }
      mounted = true
      refresh()
      setTimeout(() => {
        if (owner.isDestroyed()) return
        refresh()
        void this.paint(item)
      }, 240)
      this.db.activity.resolve(id, ['launch'])
      this.db.activity.recover(id, { source: 'app' }, undefined, openingAt - 1)
      this.hooks.changed()
    } catch (e) {
      if (!owner.isDestroyed()) owner.destroy()
      throw e
    }
  }
  async updateWindow(id: string) {
    const old = this.live.get(id)
    if (!old || old.owner.isDestroyed()) return
    const p = this.db.require('project', id)
    if (!p.installed || p.archived) return
    const { owner } = old,
      prior = old.view
    // Once a different release is committed the old renderer has no data access.
    if (p.installed.hash !== old.ctx.hash) prior.setVisible(false)
    const { view, ctx } = await this.guests
      .create(
        id,
        this.db.bundle(p.installed.hash),
        'installed',
        this.hooks.theme(),
        p.installed.version,
        owner,
      )
      .catch((e) => {
        if (!owner.isDestroyed() && old.view === prior) owner.destroy()
        throw e
      })
    if (
      owner.isDestroyed() ||
      old.view !== prior ||
      this.db.get('project', id)?.installed?.hash !== ctx.hash
    ) {
      tearDown(undefined, view)
      return
    }
    // Discard any old data and runtime permissions without closing the native window.
    old.view = view
    old.ctx = ctx
    if (this.selecting === id) this.selecting = undefined
    tearDown(owner, prior)
    this.bindKeys(ctx)
    owner.setTitle(this.title(id))
    owner.setIcon(this.icon(p))
    this.menu(old)
    this.layoutApp(old, true)
    void this.paint(old)
    setTimeout(() => {
      if (!owner.isDestroyed()) void this.paint(old)
    }, 240)
    this.hooks.changed()
  }
  private position(live: Live, b: Bounds) {
    const [width, height] = live.owner.getContentSize()
    const x = Math.max(0, Math.round(b.x)),
      y = Math.max(0, Math.round(b.y))
    live.view.setBounds({
      x,
      y,
      width: Math.max(1, Math.min(width - x, Math.round(b.width))),
      height: Math.max(1, Math.min(height - y, Math.round(b.height))),
    })
  }
  reviewNative(id: string, enabled: boolean) {
    if (this.preview?.ctx.appId !== id) throw Error('Open the preview first.')
    this.broker.reviewNative(caller(this.preview.ctx), enabled)
  }
  hasPreview(id: string, hash: string) {
    const c = this.preview?.ctx
    return c?.appId === id && c.hash === hash && !c.wc.isDestroyed()
  }
  async refresh(id: string) {
    if (this.layout.id === id) await this.show({ ...this.layout }, true)
  }
  async show(spec: ActionMap['preview'][0], force = false) {
    const owner = this.hooks.host(),
      id = spec.id
    this.layout = spec
    if (!owner || owner.isDestroyed() || !id) {
      this.closePreview()
      return
    }
    const p = this.db.require('project', id)
    if (!p.draftHash || p.archived || p.manifest.sdkVersion !== 2) {
      this.closePreview()
      return
    }
    const live = this.preview
    if (spec.hide) {
      // Native views sit above the DOM. Keep a still frame underneath a modal so
      // opening an approval, image viewer or source editor does not flash white.
      if (live?.view.getVisible()) {
        const shot = live.ctx.wc.capturePage().catch(() => undefined)
        live.view.setVisible(false)
        const image = await shot
        if (
          image &&
          !image.isEmpty() &&
          this.preview === live &&
          this.layout.hide &&
          live.ctx.appId === id
        )
          this.hooks.send({
            kind: 'backdrop',
            appId: id,
            url: 'data:image/jpeg;base64,' + image.toJPEG(88).toString('base64'),
          })
      }
      return
    }
    if (!spec.bounds) return
    if (
      !spec.restart &&
      !spec.reset &&
      !force &&
      live &&
      live.ctx.appId === id &&
      live.ctx.hash === p.draftHash
    ) {
      this.position(live, spec.bounds)
      live.view.setVisible(true)
      live.ctx.wc.send('lab:pick', !!spec.select)
      return
    }
    const ref = id + ':' + p.draftHash
    if (this.opening === ref && !force && !spec.restart && !spec.reset) return
    const serial = ++this.serial,
      openingAt = Date.now()
    this.opening = ref
    try {
      if (live && live.ctx.appId !== id) live.view.setVisible(false)
      const memory =
        live && live.ctx.appId === id && !spec.restart && !spec.reset
          ? await this.guests.remember(live.ctx.wc)
          : undefined
      this.db.ensurePreview(id, !!spec.reset)
      const { view, ctx } = await this.guests.create(
        id,
        this.db.bundle(p.draftHash),
        'preview',
        this.hooks.theme(),
        p.installed?.version || 0,
        owner,
      )
      if (serial !== this.serial || owner.isDestroyed() || id !== this.layout.id) {
        tearDown(undefined, view)
        return
      }
      if (live) tearDown(owner, live.view)
      this.preview = { view, owner, ctx }
      owner.contentView.addChildView(view)
      ctx.wc.on('before-input-event', (e, k) => {
        if (k.type === 'keyDown' && k.key === 'F1' && !k.isAutoRepeat) {
          e.preventDefault()
          this.hooks.guide()
          return
        }
        if (
          !k.control ||
          k.alt ||
          k.shift ||
          k.type !== 'keyDown' ||
          !['b', 'e'].includes(k.key.toLowerCase())
        )
          return
        e.preventDefault()
        this.hooks.send({
          kind: 'previewShortcut',
          appId: id,
          key: k.key.toLowerCase() === 'b' ? 'toggle' : 'select',
        })
      })
      this.position(this.preview, this.layout.bounds || spec.bounds)
      view.setVisible(!this.layout.hide)
      ctx.wc.send('lab:pick', !!this.layout.select)
      if (memory) {
        await delay(180)
        if (!ctx.wc.isDestroyed()) ctx.wc.send('lab:restore', memory)
      }
      if (this.db.activity.recover(id, { source: 'app', preview: true }, undefined, openingAt - 1))
        this.hooks.changed()
      this.hooks.send({ kind: 'preview', appId: id, state: 'ready' })
    } catch (e) {
      this.hooks.send({ kind: 'preview', appId: id, state: redact(e) })
      throw e
    } finally {
      if (serial === this.serial) this.opening = undefined
    }
  }
  closePreview() {
    this.serial++
    this.opening = undefined
    if (this.preview) {
      tearDown(this.preview.owner, this.preview.view)
      this.preview = undefined
    }
  }
  async screenshot(wc: WebContents, label: string): Promise<Media> {
    requireOption(this.db.policy, 'attachments')
    if (wc.isDestroyed()) throw Error('Open the preview first.')
    const valid = () => {
      const live = [this.preview, ...this.live.values()].find((x) => x?.ctx.wc === wc)
      return (
        !!live &&
        !live.owner.isDestroyed() &&
        live.owner.isVisible() &&
        !live.owner.isMinimized() &&
        live.view.getVisible()
      )
    }
    const image = await captureVisible(wc, valid)
    if (!image) throw Error('Show the app window before capturing it.')
    requireOption(this.db.policy, 'attachments')
    const size = image.getSize()
    const scaled = size.width > 1550 ? image.resize({ width: 1550 }) : image
    return this.db.attach({
      mime: 'image/png',
      data: scaled.toPNG().toString('base64'),
      name: label + '.png',
    })
  }
  async capture(id: string, label = 'Preview') {
    if (!this.preview || this.preview.ctx.appId !== id || this.layout.hide) return
    await delay(240)
    const live = this.preview
    if (
      live?.ctx.appId === id &&
      !this.layout.hide &&
      !live.owner.isMinimized() &&
      live.owner.isVisible() &&
      live.view.getVisible() &&
      live.ctx.hash === this.db.get('project', id)?.draftHash
    )
      return this.screenshot(live.ctx.wc, label)
  }
  publishTheme() {
    this.guests.each((c) => c.wc.send('lab:theme', this.hooks.theme()))
    this.hooks.host()?.setTitleBarOverlay(chrome(this.hooks.theme()))
    for (const live of this.live.values())
      setTimeout(() => {
        if (!live.owner.isDestroyed()) void this.paint(live)
      }, 100)
  }
  async confirm(title: string, message: string, action: string) {
    const opts: Electron.MessageBoxOptions = {
      type: 'warning',
      title,
      message,
      buttons: ['Cancel', action],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    }
    const w = this.hooks.host()
    return (w ? await dialog.showMessageBox(w, opts) : await dialog.showMessageBox(opts)).response === 1
  }
  get openIds() {
    return [...this.live.keys()]
  }
}
