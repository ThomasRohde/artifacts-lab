import { basename, join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, realpathSync, existsSync } from 'node:fs'
import { mkdir, mkdtemp, open, readFile, unlink, rmdir, stat } from 'node:fs/promises'
import { CapabilityError, stop } from '../contracts/errors'
import { audioFile } from '../shared/audio-file'
import type { MediaHost } from '../devices/media'
import type { Volume } from '../devices/windows'
import type { Request } from './adapter'
import { FileHandles, validateLocation } from './handles'
import { opaque } from './meter'

type Range = { handle: string; startMs: number; endMs: number }
type Recording = Range & { path: string; identity: string; stamp: string }
export function audioSource(files: FileHandles, app: string, item: Range): Recording {
  const { path, identity } = files.get(app, item.handle, false)
  const f = lstatSync(path, { bigint: true })
  if (!audioFile(path) || !f.size || !f.isFile() || f.nlink !== 1n)
    stop('DENIED', 'Select an audio recording.')
  if (item.endMs <= item.startMs || item.endMs - item.startMs > 7200000)
    stop('INVALID', 'Choose a range up to two hours.')
  return { ...item, path, identity, stamp: opaque(identity, String(f.size), String(f.mtimeNs)) }
}
const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex')
export const driveId = (app: string, d: Volume) =>
  opaque('removable', app, d.root, d.serial, d.label, d.total, d.format)
export const driveName = (d: Volume) => (d.label || 'Removable drive') + ' (' + d.root.slice(0, 2) + ')'
export async function resolveVolume(host: MediaHost, app: string, id: string, signal: AbortSignal) {
  const drives = await host.volumes(signal)
  const selected = drives.filter((d) => driveId(app, d) === id)
  if (selected.length !== 1 || !selected[0].writable)
    stop('CHANGED', 'Choose the removable drive again. Check its label and free space.')
  return selected[0]
}
export function audioSegments(folder: string, parts: Range[], segmentSeconds = 1800) {
  if (
    !/^[\p{L}\p{N}][\p{L}\p{N} _()-]{0,63}$/u.test(folder) ||
    folder !== folder.trim() ||
    /^(con|prn|aux|nul|com\d|lpt\d|system|autorun|windows|boot|efi|programdata|program files|users|system volume information)$/i.test(
      folder,
    )
  )
    stop('INVALID', 'Use a new folder name with ordinary letters, numbers and spaces.')
  const segments: { name: string; part: number; startMs: number; endMs: number }[] = []
  let total = 0
  for (const [part, range] of parts.entries()) {
    if (range.endMs <= range.startMs || (total += range.endMs - range.startMs) > 7200000)
      stop('LIMIT', 'Select up to two hours of audio.')
    for (let startMs = range.startMs; startMs < range.endMs;) {
      const endMs = Math.min(startMs + segmentSeconds * 1000, range.endMs)
      // Avoid creating a tiny extra file for MP3 encoder padding.
      const last = range.endMs - endMs < 1000 ? range.endMs : endMs
      if (segments.length >= 240) stop('LIMIT', 'Choose longer tracks or a shorter selection.')
      segments.push({
        name: String(segments.length + 1).padStart(3, '0') + ' ' + folder + '.mp3',
        part,
        startMs,
        endMs: last,
      })
      startMs = last
    }
  }
  return segments
}
export function checkSource(files: FileHandles, app: string, item: Recording) {
  if (audioSource(files, app, item).stamp !== item.stamp)
    stop('CHANGED', 'The original audio changed. Select the file again.')
}
export async function renderAudio(
  r: Request,
  files: FileHandles,
  media: MediaHost,
  item: Recording,
  start: number,
  end: number,
  radius = 0,
) {
  const { caller: c } = r
  const root = r.host.db.policy.storage
  c.signal.throwIfAborted()
  const staging = await mkdtemp(join(root, 'Audio-'))
  const path = join(staging, randomUUID() + '.mp3')
  let created = false,
    wave = false
  try {
    checkSource(files, c.appId, item)
    const dest = await open(path, 'wx')
    created = true
    await dest.close()
    if (radius > 0) {
      const scratch = await open(path + '.wav', 'wx')
      wave = true
      await scratch.close()
    }
    const stopAt = (await media.encode(item.path, path, start, end, c.signal, radius)) ?? end
    if (!Number.isSafeInteger(stopAt) || stopAt <= start || Math.abs(stopAt - end) > radius)
      stop('BAD_RESPONSE')
    c.signal.throwIfAborted()
    checkSource(files, c.appId, item)
    const length = (await stat(path)).size
    if (length < 300 || length > Math.ceil((stopAt - start) / 1000 + 3) * 40000)
      stop('BAD_RESPONSE', 'Check the recording and selected time range.')
    return { bytes: await readFile(path), stopAt }
  } finally {
    if (wave) await unlink(path + '.wav').catch(() => {})
    if (created) await unlink(path).catch(() => {})
    await rmdir(staging).catch(() => {})
  }
}
function folderId(path: string) {
  const stat = lstatSync(path, { bigint: true })
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    realpathSync.native(path).toLowerCase() !== path.toLowerCase()
  )
    stop('CHANGED')
  return stat.dev + '.' + stat.ino
}

export async function exportAudio(r: Request, files: FileHandles, media: MediaHost, items: Recording[]) {
  const { caller: c, input: i } = r,
    { appId: app, signal } = c
  const segments = audioSegments(i.folder, i.parts, i.segmentSeconds)
  const drive = i.drive ? await resolveVolume(media, app, i.drive, signal) : undefined
  let root: string
  if (drive) {
    if (!['FAT', 'FAT32', 'EXFAT', 'NTFS'].includes(drive.format.toUpperCase()))
      stop('UNSUPPORTED', 'Choose a Windows-compatible removable volume.')
    root = drive.root
    const size = segments.reduce(
      (n, x) =>
        n +
        Math.ceil((Math.ceil((x.endMs - x.startMs) / 1000 + 1) * 20000 + 8192) / drive.cluster) *
          drive.cluster,
      0,
    )
    if (drive.available < size + 4 * drive.cluster)
      stop('LIMIT', 'There is not enough free space. Make a shorter selection.')
  } else {
    const path = await r.host.hooks.native(c, 'audioFolder', [])
    if (!path || typeof path !== 'string') stop('CANCELLED')
    validateLocation(r.host.db, path, true)
    root = path
  }
  const folder = join(root, i.folder)
  if (folder.length > 210 || existsSync(folder))
    stop('CONFLICT', 'Choose a new, short folder name. Existing folders are never replaced.')
  const rootId = folderId(root)
  const complete = []
  const lengths = new Map<string, number>()
  for (const item of items) {
    checkSource(files, app, item)
    if (!lengths.has(item.handle))
      lengths.set(item.handle, (await media.info(item.path, signal)).durationMs)
    if (item.endMs > lengths.get(item.handle)! + 100 || item.startMs >= lengths.get(item.handle)!)
      stop('INVALID', 'A range extends past the recording. Refresh the selected book.')
  }
  const current = () => {
    signal.throwIfAborted()
    r.verifySources?.()
    if (folderId(root) !== rootId) stop('CHANGED')
  }
  current()
  if (drive) await resolveVolume(media, app, i.drive, signal)
  current()
  await mkdir(folder, { recursive: false })
  const expected = folderId(folder)
  const verifyFolder = () => {
    current()
    if (folderId(folder) !== expected) stop('CHANGED')
  }
  try {
    let part = -1,
      cursor = 0
    for (const segment of segments) {
      const source = items[segment.part]
      if (part !== segment.part) {
        part = segment.part
        cursor = source.startMs
      }
      verifyFolder()
      const radius = i.preferPauses
        ? Math.max(0, Math.min(3000, source.endMs - segment.endMs - 1000))
        : 0
      const { bytes, stopAt } = await renderAudio(r, files, media, source, cursor, segment.endMs, radius)
      if (drive) {
        const now = await resolveVolume(media, app, i.drive, signal)
        if (now.available < bytes.length + now.cluster) stop('LIMIT')
      }
      verifyFolder()
      const path = join(folder, segment.name)
      const file = await open(path, 'wx')
      try {
        const f = await file.stat({ bigint: true })
        if (!f.isFile() || f.nlink !== 1n) stop('CHANGED')
        verifyFolder()
        await file.writeFile(bytes)
        await file.sync()
      } finally {
        await file.close()
      }
      verifyFolder()
      const checked = await open(path, 'r')
      try {
        const f = await checked.stat()
        if (!f.isFile() || f.size !== bytes.length || f.nlink !== 1) stop('CHANGED')
        if (hash(await checked.readFile()) !== hash(bytes)) stop('FAILED')
      } finally {
        await checked.close()
      }
      complete.push({ ...segment, startMs: cursor, endMs: stopAt, bytes: bytes.length })
      cursor = stopAt
      c.delta(r.key, JSON.stringify({ completed: complete.length, total: segments.length }))
    }
    if (drive) await resolveVolume(media, app, i.drive, signal)
    verifyFolder()
    return {
      folder: i.folder,
      destination: drive ? driveName(drive) : basename(root),
      verified: true,
      files: complete,
    }
  } catch (e) {
    throw new CapabilityError(
      e instanceof CapabilityError ? e.code : 'INTERRUPTED',
      'Stopped after verifying ' +
        complete.length +
        ' of ' +
        segments.length +
        ' tracks. Inspect the new folder before trying again. A partial file may remain.',
    )
  }
}
