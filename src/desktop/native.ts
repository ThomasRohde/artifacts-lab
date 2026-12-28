import {
  ClipboardItem,
  clipboard,
  dialog,
  Menu,
  screen,
  shell,
  Notification,
  type BrowserWindow,
} from 'electron'
import { join, basename, extname } from 'node:path'
import { writeFileSync, renameSync, existsSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { extensions, validateLocation, supported } from '../core/handles'
import { stop } from '../contracts/errors'
import { publicEndpoint } from '../core/public-data'
import type { Caller } from '../core/adapter'
import type { Lab } from './lab'
import { processDocument } from './reader'
const noticeTimes = new Map<string, number[]>()
function place(win: BrowserWindow, i: Record<string, any>) {
  const original = win.getNormalBounds()
  const display = i.display
    ? screen.getAllDisplays().find((d) => String(d.id) === i.display)
    : screen.getDisplayMatching(original)
  if (!display) stop('NOT_FOUND', 'Choose a connected monitor.')
  const area = display.workArea,
    [minW, minH] = win.getMinimumSize()
  const width = Math.min(area.width, Math.max(minW, i.width ?? original.width)),
    height = Math.min(area.height, Math.max(minH, i.height ?? original.height))
  if (i.fullscreen != null) win.setFullScreen(i.fullscreen)
  if (i.alwaysOnTop != null) win.setAlwaysOnTop(i.alwaysOnTop)
  if (i.maximized === false || i.width || i.height || i.x != null || i.y != null || i.display)
    win.unmaximize()
  if (i.width || i.height || i.x != null || i.y != null || i.display)
    win.setBounds({
      x: Math.min(area.x + area.width - width, Math.max(area.x, i.x ?? original.x)),
      y: Math.min(area.y + area.height - height, Math.max(area.y, i.y ?? original.y)),
      width,
      height,
    })
  if (i.maximized === true) win.maximize()
}
export async function nativeAction(lab: Lab, c: Caller, method: string, args: unknown[]) {
  const i = args[0] as Record<string, any>,
    app = c.appId,
    signal = c.signal
  signal.throwIfAborted()
  const p = lab.db.require('project', app),
    name = (c.target === 'preview' ? p.manifest : p.installed?.manifest)?.name || 'App'
  const owner = () => {
    const win = lab.windows.live.get(app)?.owner
    if (!win || win.isDestroyed() || c.target !== 'installed')
      stop('DENIED', 'Use this action from the installed app.')
    return win
  }
  switch (method) {
    case 'document':
      return processDocument(i, signal)
    case 'system.displays':
      return screen.getAllDisplays().map((d) => ({
        ...d.workArea,
        id: String(d.id),
        label: d.label || 'Display ' + d.id,
        scale: d.scaleFactor,
        primary: screen.getPrimaryDisplay().id === d.id,
      }))
    case 'window.state': {
      const w = owner(),
        rect = w.getBounds()
      return {
        ...rect,
        display: String(screen.getDisplayMatching(rect).id),
        maximized: w.isMaximized(),
        fullscreen: w.isFullScreen(),
        alwaysOnTop: w.isAlwaysOnTop(),
      }
    }
    case 'window.set':
      place(owner(), i)
      break
    case 'window.progress':
      owner().setProgressBar(i.value ?? -1)
      break
    case 'app.close': {
      const w = owner()
      setTimeout(() => {
        if (!w.isDestroyed()) w.close()
      }, 50)
      break
    }
    case 'ui.toast':
      lab.broker.hooks.event?.(
        app,
        c.target === 'preview' ? 'preview' : 'installed',
        'toast:' + i.message,
      )
      break
    case 'ui.confirm':
      return (
        (
          await dialog.showMessageBox(owner(), {
            type: 'question',
            title: name,
            message: i.message,
            detail: i.detail,
            buttons: ['Cancel', i.accept || 'Continue'],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
          })
        ).response === 1
      )
    case 'ui.menu': {
      const win = owner()
      return new Promise<string | null>((resolve) => {
        const menu = Menu.buildFromTemplate(
          i.items.map((item: any) => ({
            label: item.label.replaceAll('&', '&&'),
            enabled: !item.disabled,
            click: () => resolve(item.id),
          })),
        )
        const close = () => menu.closePopup(win)
        signal.addEventListener('abort', close, { once: true })
        menu.popup({
          window: win,
          callback: () => {
            signal.removeEventListener('abort', close)
            setTimeout(() => resolve(null), 60)
          },
        })
      })
    }
    case 'clipboard.readText':
      return (await clipboard.readText()).slice(0, 1000000)
    case 'clipboard.writeText':
      await clipboard.writeText(i.text)
      break
    case 'clipboard.readImage': {
      const item = (await clipboard.read()).find((x) => x.types.includes('image/png'))
      if (!item) return null
      const blob = await item.getType('image/png')
      if (blob.size > 2950000) stop('LIMIT')
      return 'data:image/png;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64')
    }
    case 'clipboard.writeImage': {
      if (!/^data:image\/png;base64,iVBORw0KGgo/.test(i.image)) stop('INVALID', 'Choose a PNG image.')
      const bytes = Buffer.from(i.image.split(',')[1], 'base64')
      if (bytes.length < 32 || bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 16000000) stop('LIMIT')
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) }),
      ])
      break
    }
    case 'pickAudio': {
      const { canceled, filePaths } = await dialog.showOpenDialog(owner(), {
        title: name + ' · Choose audio to read and prepare',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Audio files', extensions: ['mp3', 'm4b', 'm4a', 'aac', 'flac', 'wav'] }],
      })
      return canceled ? [] : filePaths
    }
    case 'audioFolder': {
      const { canceled, filePaths } = await dialog.showOpenDialog(owner(), {
        title: name + ' · Choose a destination for a new audio folder',
        properties: ['openDirectory'],
      })
      return canceled ? null : filePaths[0]
    }
    case 'pick': {
      const folder = !!args[0]
      const { canceled, filePaths } = await dialog.showOpenDialog(owner(), {
        title: name + (folder ? ' · Choose a folder to read' : ' · Choose a file to read'),
        properties: folder ? ['openDirectory'] : ['openFile'],
        filters: folder ? [] : [{ name: 'Supported documents and media', extensions }],
      })
      return canceled ? null : filePaths[0]
    }
    case 'files.save': {
      if (
        (i.text === undefined) === (i.base64 === undefined) ||
        !supported(i.name) ||
        basename(i.name) !== i.name ||
        /[\\/:<>?"*|]/.test(i.name)
      )
        stop('INVALID', 'Provide a safe document name and either text or base64 content.')
      const ext = extname(i.name).slice(1).toLowerCase()
      if (
        ![
          'txt',
          'md',
          'csv',
          'json',
          'png',
          'jpg',
          'pdf',
          'docx',
          'xlsx',
          'wav',
          'mp3',
          'ogg',
          'webp',
        ].includes(ext)
      )
        stop('DENIED')
      const result = await dialog.showSaveDialog(owner(), {
        title: name + ' · Save document',
        defaultPath: i.name,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        properties: ['showOverwriteConfirmation'],
      })
      signal.throwIfAborted()
      if (result.canceled || !result.filePath) return false
      if (extname(result.filePath).toLowerCase() !== '.' + ext)
        stop('INVALID', 'Use the same file format.')
      validateLocation(lab.db, result.filePath, false, true)
      const bytes = i.text !== undefined ? Buffer.from(i.text, 'utf8') : Buffer.from(i.base64, 'base64')
      const snapshot = validateLocation(lab.db, result.filePath, false, true)
      const temporary = result.filePath + '.' + randomUUID() + '.tmp'
      let created = false
      try {
        writeFileSync(temporary, bytes, { flag: 'wx', flush: true })
        created = true
        if (snapshot.signature !== validateLocation(lab.db, result.filePath, false, true).signature)
          stop('CHANGED')
        signal.throwIfAborted()
        renameSync(temporary, result.filePath)
      } finally {
        if (created && existsSync(temporary)) unlinkSync(temporary)
      }
      return true
    }
    case 'shell.url.open':
      await shell.openExternal(publicEndpoint(i.url).href)
      break
    case 'shell.item.open':
      if (await shell.openPath(String(args[0]))) stop('FAILED', 'Windows could not open this item.')
      break
    case 'shell.app.open': {
      const executable = new Map([
        ['calculator', 'calc.exe'],
        ['notepad', 'notepad.exe'],
        ['paint', 'mspaint.exe'],
      ]).get(i.app)
      if (!executable) stop('DENIED')
      const system = join(process.env.SystemRoot!, 'System32')
      await new Promise<void>((done, reject) => {
        const child = spawn(join(system, executable), [], {
          cwd: system,
          stdio: 'ignore',
          windowsHide: false,
        })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          done()
        })
      })
      break
    }
    case 'notify': {
      const recent = (noticeTimes.get(app) || []).filter((ts) => ts > Date.now() - 60000)
      if (recent.length >= 6) stop('LIMIT', 'This app has already shown six notifications in a minute.')
      if (!lab.db.settings().notifications) stop('DENIED', 'Notifications are disabled in Lab.')
      noticeTimes.set(app, [...recent, Date.now()])
      const notice = new Notification({ title: name + ' · ' + args[0], body: String(args[1]) })
      if (args[2])
        notice.on('click', () => {
          if (!lab.closing && !lab.db.get('project', app)?.archived)
            void lab.windows.launch(app).catch(() => {})
        })
      notice.show()
      break
    }
    default:
      stop('UNSUPPORTED')
  }
  return null
}
