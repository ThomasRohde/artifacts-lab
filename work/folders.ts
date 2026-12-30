import { randomUUID } from 'node:crypto'
import { join, basename, resolve } from 'node:path'
import { lstatSync, realpathSync, opendirSync, openSync, fstatSync, readSync, closeSync } from 'node:fs'
import { z } from 'zod'

// The host controls the exchange root. Caller-provided strings are never used as paths.
type Entry = { id: string; name: string; kind: 'file' | 'folder'; bytes: number; modified: number }
type Item = { row: Entry; path: string; identity: string; owner: string; parent?: string }
function stamp(path: string, folder: boolean) {
  const s = lstatSync(path, { bigint: true })
  if (
    s.isSymbolicLink() ||
    (folder ? !s.isDirectory() : !s.isFile() || s.nlink !== 1n || s.size > 2900000n) ||
    realpathSync.native(path).toLowerCase() !== resolve(path).toLowerCase()
  )
    throw Error('Choose a regular document in the approved folder.')
  return { s, key: [s.dev, s.ino, s.birthtimeNs, ...(folder ? [] : [s.size, s.mtimeNs])].join(':') }
}
export class Exchange {
  readonly folders: string[]
  private items = new Map<string, Item>()
  constructor(storage: string, config: unknown) {
    const names = z
      .array(z.string().regex(/^[\p{L}\d][\p{L}\d _-]{0,59}$/u))
      .max(8)
      .parse(config ?? [])
    this.folders = names.map((n) => join(storage, 'Exchange', n))
  }
  close(owner: string) {
    for (const [id, item] of this.items) if (item.owner === owner) this.items.delete(id)
  }
  private current(id: string, owner: string, kind?: string): Item {
    const item = this.items.get(id)
    if (!item || item.owner !== owner || (kind && item.row.kind !== kind))
      throw Error('Choose the folder again in this tab.')
    if (item.parent) this.current(item.parent, owner, 'folder')
    if (stamp(item.path, item.row.kind === 'folder').key !== item.identity)
      throw Error('Folder contents changed. Choose the folder again.')
    return item
  }
  private add(owner: string, path: string, parent?: string) {
    const { s, key } = stamp(path, !parent)
    for (const x of this.items.values())
      if (x.owner === owner && x.parent === parent && x.path === path && x.identity === key) return x.row
    if (this.items.size >= 2000) throw Error('Release unused folders first.')
    const row: Entry = {
      id: randomUUID(),
      name: basename(path),
      kind: parent ? 'file' : 'folder',
      bytes: parent ? Number(s.size) : 0,
      modified: Number(s.mtimeMs),
    }
    this.items.set(row.id, { row, path, identity: key, owner, parent })
    return row
  }
  pick(owner: string, index: number) {
    if (!this.folders[index]) return null
    return this.add(owner, this.folders[index])
  }
  list(
    owner: string,
    { folder, offset = 0, limit = 100 }: { folder: string; offset?: number; limit?: number },
  ) {
    const root = this.current(folder, owner, 'folder')
    const dir = opendirSync(root.path)
    const files: string[] = []
    try {
      for (let i = 0; ; i++) {
        const entry = dir.readSync()
        if (!entry) break
        if (i >= 2000) throw Error('Use an exchange folder with at most 2,000 entries.')
        if (
          !entry.isFile() ||
          entry.isSymbolicLink() ||
          !/^[^~.][^:\\/]{0,143}\.(txt|md|csv|json|pdf|docx|xlsx)$/i.test(entry.name) ||
          /credential|cookie|secret|password|token|key|auth|config/i.test(entry.name)
        )
          continue
        try {
          const path = join(root.path, entry.name)
          stamp(path, false)
          files.push(path)
        } catch {
          continue
        }
      }
    } finally {
      dir.closeSync()
    }
    return files
      .sort()
      .slice(offset, offset + limit)
      .map((path) => this.add(owner, path, folder))
  }
  has(owner: string, id: string) {
    return this.items.get(id)?.owner === owner
  }
  release(owner: string, id: string) {
    if (!this.has(owner, id)) return
    this.items.delete(id)
    for (const [key, item] of this.items) if (item.parent === id) this.items.delete(key)
  }
  read(owner: string, id: string) {
    const item = this.current(id, owner, 'file')
    const fd = openSync(item.path, 'r')
    try {
      const s = fstatSync(fd, { bigint: true })
      if ([s.dev, s.ino, s.birthtimeNs, s.size, s.mtimeNs].join(':') !== item.identity || s.nlink !== 1n)
        throw Error('Choose the changed document again.')
      const bytes = Buffer.alloc(item.row.bytes)
      if (readSync(fd, bytes) !== bytes.length) throw Error('Incomplete file read.')
      this.current(id, owner, 'file')
      return { name: item.row.name, bytes }
    } finally {
      closeSync(fd)
    }
  }
}
