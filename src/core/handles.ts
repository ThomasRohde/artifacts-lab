import { randomUUID } from 'node:crypto'
import {
  openSync,
  fstatSync,
  readSync,
  closeSync,
  lstatSync,
  realpathSync,
  existsSync,
  opendirSync,
  watch,
  type FSWatcher,
} from 'node:fs'
import { parse, join, relative, resolve, extname, basename, dirname } from 'node:path'
import { homedir } from 'node:os'
import type { Registry } from './registry'
import type { Caller } from './adapter'
import { stop } from '../contracts/errors'
import { serviceData } from '../agents/process'
export const extensions = [
  'txt',
  'md',
  'json',
  'csv',
  'log',
  'ics',
  'vcf',
  'pdf',
  'docx',
  'xlsx',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'mp3',
  'wav',
  'ogg',
  'm4a',
  'm4b',
  'flac',
  'aac',
  'webm',
]
export const supported = (file: string) =>
  extensions.includes(extname(file).slice(1).toLowerCase()) &&
  !/^[.~]/.test(basename(file)) &&
  !/(?:^|[_. -])(credentials?|secret|token|passwords?|auth|access[_-]key|config|cookies|private[_-]key)(?:[_. -]|$)/i.test(
    basename(file),
  )
export function validateLocation(db: Registry, path: string, folder = false, save = false) {
  if (!db.policy.nativeFiles || db.policy.profile !== 'Personal') stop('POLICY')
  const abs = resolve(path),
    root = parse(abs).root
  if (
    !/^[a-z]:\\$/i.test(root) ||
    abs !== path ||
    abs === root ||
    abs.slice(2).includes(':') ||
    abs.toLowerCase() === homedir().toLowerCase() ||
    /[. ](?:\\|$)|[<>"|?*\u0000-\u001f]|\\(?:\.{1}[^\\]+|AppData|Windows|ProgramData|Program Files(?: \(x86\))?|node_modules|System Volume Information)(?:\\|$)/i.test(
      abs,
    )
  )
    stop('DENIED', 'Choose a normal file or folder in your documents.')
  const privateRoot = dirname(dirname(db.policy.storage))
  if (
    relative(privateRoot, abs) === '' ||
    (!relative(privateRoot, abs).startsWith('..') && !parse(relative(privateRoot, abs)).root)
  )
    stop('DENIED', 'Lab profile folders cannot be shared.')
  if (!folder && !supported(abs)) stop('DENIED', 'Choose a supported document or media file.')
  const target = save && !existsSync(abs) ? dirname(abs) : abs
  let current = root
  for (const part of relative(root, target).split('\\')) {
    if (!part) continue
    current = join(current, part)
    const info = lstatSync(current)
    if (info.isSymbolicLink() || (!info.isDirectory() && (!info.isFile() || info.nlink !== 1)))
      stop('DENIED', 'Links and special files cannot be opened.')
  }
  if (realpathSync.native(target).toLowerCase() !== target.toLowerCase())
    stop('DENIED', 'Choose a direct path.')
  const info = lstatSync(target, { bigint: true })
  if (target === abs && (folder ? !info.isDirectory() : !info.isFile())) stop('CHANGED')
  return {
    signature: info.dev + '.' + info.ino,
    modified: Number(info.mtimeMs),
    bytes: folder ? 0 : Number(info.size),
  }
}
type FileGrant = {
  id: string
  app: string
  path: string
  folder: number
  parent: string | null
  identity: string
}
export class FileHandles {
  private watches = new Map<string, { close: () => void }>()
  constructor(
    private db: Registry,
    private released: (app: string, ids: string[]) => void,
  ) {
    db.db.exec(
      'CREATE TABLE IF NOT EXISTS lab_handles(id TEXT PRIMARY KEY,app TEXT,path TEXT,folder INTEGER,parent TEXT,identity TEXT, UNIQUE(app,path,parent));CREATE INDEX IF NOT EXISTS by_owner ON lab_handles(app,parent)',
    )
  }
  remember(app: string, path: string, folder = false, parent?: string) {
    const { signature, modified, bytes } = validateLocation(this.db, path, folder)
    const old = this.db.db
      .prepare('SELECT * FROM lab_handles WHERE app=? AND path=? AND parent IS ?')
      .get(app, path, parent || null)
    if (old && old.identity !== signature) this.release(app, String(old.id))
    const id = old && old.identity === signature ? String(old.id) : randomUUID()
    if (!old || old.identity !== signature) {
      if (
        Number(this.db.db.prepare('SELECT count(*) n FROM lab_handles WHERE app=?').get(app)?.n) >= 4000
      )
        stop('LIMIT', 'Release older file handles first.')
      this.db.db
        .prepare('INSERT INTO lab_handles VALUES(?,?,?,?,?,?)')
        .run(id, app, path, +folder, parent || null, signature)
    }
    return { id, name: basename(path), kind: folder ? 'folder' : 'file', modified, bytes }
  }
  get(app: string, id: string, folder?: boolean): FileGrant {
    if (!this.db.policy.nativeFiles) stop('POLICY')
    const row = this.db.db.prepare('SELECT * FROM lab_handles WHERE app=? AND id=?').get(app, id) as
      FileGrant | undefined
    if (!row || (folder !== undefined && folder !== !!row.folder))
      stop('DENIED', 'Choose the file or folder again.')
    try {
      if (row.parent) {
        const grant = this.get(app, row.parent, true) as FileGrant
        if (dirname(row.path) !== grant.path) stop('DENIED')
      }
      if (validateLocation(this.db, row.path, !!row.folder).signature !== row.identity) stop('CHANGED')
    } catch {
      stop('CHANGED', 'This file or folder moved or changed. Select it again.')
    }
    return row
  }
  list(app: string, folder: string, offset = 0, limit = 100) {
    const root = this.get(app, folder, true),
      dir = opendirSync(root.path)
    const result = []
    let index = 0,
      visited = 0
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        if (++visited > 6000) stop('LIMIT', 'Choose a smaller folder.')
        if (!entry.isFile() || entry.isSymbolicLink() || !supported(entry.name)) continue
        if (index++ < offset) continue
        const path = join(root.path, entry.name)
        try {
          validateLocation(this.db, path)
        } catch {
          continue
        }
        result.push(this.remember(app, path, false, folder))
        if (result.length >= limit) break
      }
    } finally {
      dir.closeSync()
    }
    return result
  }
  read(app: string, id: string, max = 12582912) {
    const { path, identity } = this.get(app, id, false)
    const fd = openSync(path, 'r')
    try {
      const stat = fstatSync(fd, { bigint: true })
      if (stat.nlink !== 1n || stat.dev + '.' + stat.ino !== identity || !stat.isFile()) stop('CHANGED')
      if (stat.size > max) stop('LIMIT', 'Choose a smaller document.')
      const bytes = Buffer.alloc(Number(stat.size))
      let pos = 0
      while (pos < bytes.length) {
        const n = readSync(fd, bytes, pos, bytes.length - pos, null)
        if (!n) stop('CHANGED')
        pos += n
      }
      this.get(app, id, false)
      if (/\.(md|txt|log|json|ics|vcf|csv)$/i.test(path)) serviceData(bytes.toString('utf8'))
      return { name: basename(path), bytes }
    } finally {
      closeSync(fd)
    }
  }
  release(app: string, id: string) {
    const released = this.db.db
      .prepare('SELECT id FROM lab_handles WHERE app=? AND (id=? OR parent=?)')
      .all(app, id, id)
      .map((x) => String(x.id))
    this.db.db.prepare('DELETE FROM lab_handles WHERE app=? AND (id=? OR parent=?)').run(app, id, id)
    for (const [key, w] of this.watches) if (key.startsWith(app + ':' + id + ':')) w.close()
    if (released.length) this.released(app, released)
  }
  summaries() {
    return this.db.db
      .prepare('SELECT * FROM lab_handles WHERE parent IS NULL')
      .all()
      .map((row) => ({
        app: String(row.app),
        name: basename(String(row.path)),
        id: String(row.id),
        folder: !!row.folder,
      }))
  }
  forget(app: string) {
    this.db.db.prepare('DELETE FROM lab_handles WHERE app=?').run(app)
    this.stop(app)
  }
  stop(app?: string) {
    for (const [key, w] of this.watches) if (!app || key.startsWith(app + ':')) w.close()
  }
  unwatch(c: Caller, folder: string) {
    this.watches.get(c.appId + ':' + folder + ':' + c.windowId)?.close()
  }
  watch(c: Caller, folder: string, handler: () => void) {
    this.unwatch(c, folder)
    if (this.watches.size >= 64) stop('LIMIT')
    const key = c.appId + ':' + folder + ':' + c.windowId,
      signal = c.session || c.signal
    const root = this.get(c.appId, folder, true)
    let timer: NodeJS.Timeout | undefined
    const close = () => {
      clearTimeout(timer)
      watcher?.close()
      this.watches.delete(key)
      signal.removeEventListener('abort', close)
    }
    const watcher: FSWatcher = watch(root.path, { persistent: false }, (_, name) => {
      if (!name || !supported(name)) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        try {
          this.get(c.appId, folder, true)
          handler()
        } catch {
          close()
        }
      }, 350)
    })
    this.watches.set(key, { close })
    watcher.on('error', close)
    signal.addEventListener('abort', close, { once: true })
  }
}
