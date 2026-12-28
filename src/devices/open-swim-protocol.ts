// Observed OpenSwim Pro FEF0 protocol. Bound every read and validate the whole catalogue
// before publishing it. There are deliberately no pairing, file or order-table writes.
import { stop } from '../contracts/errors'
import type { Link } from './windows'

function verify(ok: unknown): asserts ok {
  if (!ok) stop('BAD_RESPONSE', 'The headset returned incomplete data. Refresh to try again.')
}
function checksum(bytes: Uint8Array) {
  let n = 0
  for (const byte of bytes) {
    n ^= byte
    for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xa001 : 0)
  }
  return n ^ 0xffff
}
function words(...values: number[]) {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeUInt32LE(v, 4 * i))
  return b
}
export function packet(direction: 1 | 2, key: number, ...args: number[]) {
  const data = words(...args)
  const body = Buffer.concat([
    words(1, 32 + data.length, 2, 4, direction, 3, 4, key, 4, data.length),
    data,
  ])
  const header = Buffer.alloc(12)
  header.writeUInt16LE(0x5aa5)
  header.writeUInt16LE(body.length + 4, 2)
  header.writeUInt32LE(1, 4)
  header.writeUInt16LE(body.length, 8)
  header.writeUInt16LE(checksum(body), 10)
  return Buffer.concat([header, body])
}
export function decodeFrame(header: Buffer, body: Buffer) {
  verify(
    header.length === 12 &&
      body.length >= 40 &&
      body.length <= 16384 &&
      header.readUInt16LE(0) === 0x5aa5 &&
      header.readUInt16LE(2) === body.length + 4 &&
      header.readUInt32LE(4) === 257 &&
      header.readUInt16LE(8) === body.length &&
      header.readUInt16LE(10) === checksum(body),
  )
  const direction = body.readUInt32LE(16),
    key = body.readUInt32LE(28)
  verify(
    [1, 2, 3].includes(direction) &&
      body
        .subarray(0, 40)
        .equals(words(1, body.length - 8, 2, 4, direction, 3, 4, key, 4, body.length - 40)),
  )
  return { direction, key, data: body.subarray(40) }
}
export function catalogueInfo(data: Buffer) {
  verify(data.length === 20)
  const [present, order, busy, scan] = [
    data.readUInt16LE(0),
    data.readUInt16LE(2),
    data.readUInt16LE(12),
    data[16],
  ]
  verify([present, order, busy, scan].every((x) => x === 0 || x === 1))
  return {
    present: !present,
    ordered: !order,
    version: data.readUInt16LE(4),
    busy: !busy,
    scanning: !!scan,
    total: data.readUInt16LE(14),
  }
}
type Row = { id: number; text: string }
function batch(bytes: Buffer, folders: boolean, start: number, remaining: number) {
  verify(bytes.length >= 2)
  const count = bytes.readUInt16LE(0),
    width = folders ? 2 : 4
  verify(count > 0 && count <= remaining)
  let pos = 2
  const rows: Row[] = []
  for (let n = 0; n < count; n++) {
    verify(pos + width + 2 <= bytes.length)
    const id = bytes.readUIntLE(pos, width),
      length = bytes.readUInt16LE(pos + width)
    pos += width + 2
    verify(id === start + n && length > 0 && length <= 2048 && pos + length <= bytes.length)
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(pos, pos + length))
    rows.push({ id, text })
    pos += length
  }
  verify(pos === bytes.length || (pos + 2 === bytes.length && bytes.readUInt16LE(pos) === start + count))
  return rows
}
export type Song = { id: number; name: string; folder: string }
function valid(text: unknown): asserts text is string {
  verify(
    typeof text === 'string' &&
      text.length > 0 &&
      text.length <= 255 &&
      !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069/\\]/.test(text),
  )
}
export function resolveSongs(folders: Row[], files: Row[]): Song[] {
  const stack: string[] = [],
    songs = new Map<number, Song>()
  for (const item of folders) {
    const row = JSON.parse(item.text)
    valid(row.name)
    for (const key of ['index', 'num', 'deepth'])
      verify(typeof row[key] === 'string' && /^\d{1,8}$/.test(row[key]))
    const depth = Number(row.deepth),
      first = Number(row.index),
      n = Number(row.num)
    verify(
      depth > 0 &&
        depth <= 16 &&
        depth <= stack.length + 1 &&
        (!n || (first >= 1 && first + n <= files.length + 1)),
    )
    stack.splice(depth - 1, stack.length, row.name)
    const folder = stack.slice(stack[0] === 'C' ? 1 : 0).join('/')
    verify(folder.length <= 1024)
    for (let i = first; i < first + n; i++) {
      const file = files[i - 1]
      valid(file.text)
      verify(file.id === i && !songs.has(i))
      songs.set(i, { id: i, name: file.text, folder })
    }
  }
  verify(songs.size === files.length)
  return files.map((row) => songs.get(row.id)!)
}
export const testedFirmware = 'SEALU_R_26_20260330'
export class SwimProtocol {
  private activity: boolean | null = null
  private eventId = 0
  private recent: { id: number; at: number }[] = []
  private sequence = 0
  constructor(readonly link: Link) {}
  private async next(deadline: number) {
    const h = await this.link.receive(12, deadline)
    verify(h.length === 12)
    const n = h.readUInt16LE(8)
    verify(n >= 40 && n <= 16384)
    const frame = decodeFrame(h, await this.link.receive(n, deadline))
    if (frame.direction === 3) {
      const { key, data } = frame
      if (key === 0x06 && data.length === 4) {
        this.activity = data[0] === 255 ? true : data[0] === 0 ? false : null
        this.eventId = 0
      }
      if (key === 0x0c) {
        this.activity = null
        this.eventId = 0
      }
      if (key === 0x11 && data.length === 20) {
        this.eventId = data.readUInt32LE(4)
        if (this.eventId && this.activity === true) {
          this.recent = [...this.recent.slice(-31), { id: this.eventId, at: Date.now() }]
          this.sequence++
        }
      }
      if (key === 0x15) stop('CONFLICT', 'A different transfer is in progress.')
    }
    return frame
  }
  private async send(direction: 1 | 2, key: number, ...args: number[]) {
    this.link.send(packet(direction, key, ...args))
    const end = Date.now() + 4800
    for (let n = 0; n < 64; n++) {
      const frame = await this.next(end)
      if (frame.direction === direction && frame.key === (key | 0x8000)) return frame.data
      verify(frame.direction === 3 && ![0x13, 0x14, 0x16].includes(frame.key))
    }
    return stop('LIMIT')
  }
  async firmware() {
    const data = await this.send(2, 2)
    verify(data.length >= 3 && data.length <= 128 && !data[0] && data.at(-1) === 0)
    const value = data.subarray(1, -1).toString('utf8')
    verify(/^[a-zA-Z0-9._ -]+$/.test(value))
    return value
  }
  async field(key: 3 | 7 | 8 | 0x1c | 0x1d) {
    const data = await this.send(2, key)
    verify(data.length >= 4 && data.length <= 8 && data[0] === 0)
    return data[1]
  }
  async source() {
    const n = await this.field(0x1c)
    return n === 1 ? 'mp3' : n === 0 ? 'bluetooth' : 'unknown'
  }
  async position() {
    const data = await this.send(2, 0x40, 0)
    verify(data.length === 20)
    const id = data.readUInt32LE(4)
    const active = this.activity === true && !!id && this.eventId === id && data.readUInt32LE(0) === 0
    return { id, active, recent: this.recent, sequence: this.sequence }
  }
  async info() {
    return catalogueInfo(await this.send(2, 0x42))
  }
  private async page(folders: boolean, count: number, signal: AbortSignal) {
    const rows: Row[] = [],
      key = folders ? 0x41 : 0x49,
      limit = folders ? 20 : 50
    let expected = folders ? 0 : count
    for (let page = 0; page < 170; page++) {
      signal.throwIfAborted()
      const start = rows.length + 1
      const ack = await this.send(1, key, start, limit, 0)
      if (folders) {
        verify(ack.length === 8 && !ack.readUInt16LE(0) && ack.readUInt16LE(4) === count)
        const total = ack.readUInt16LE(2)
        verify(total >= 1 && total <= 1024 && (!expected || expected === total))
        expected = total
      } else verify(ack.equals(words(0)))
      const deadline = Date.now() + 6000
      let ended = false
      for (let n = 0; n < 100; n++) {
        const f = await this.next(deadline)
        verify(f.direction === 3)
        if (f.key === 0x14) {
          verify(f.data.equals(words(folders ? 0 : 1)))
          ended = true
          break
        }
        if (![0x13, 0x14, 0x15, 0x16].includes(f.key)) continue
        verify(f.key === (folders ? 0x13 : 0x16))
        rows.push(
          ...batch(
            f.data,
            folders,
            rows.length + 1,
            Math.min(expected - rows.length, limit + start - 1 - rows.length),
          ),
        )
      }
      verify(ended && rows.length >= start)
      if (rows.length === expected) return rows
    }
    return stop('LIMIT', 'This library is too large to read in one session.')
  }
  async library(before: ReturnType<typeof catalogueInfo>, signal: AbortSignal) {
    if (before.busy || before.scanning)
      return stop('CONFLICT', 'Wait for the headset to finish indexing.')
    if (!before.total) return []
    verify(before.present && before.total <= 8000)
    signal.throwIfAborted()
    verify((await this.send(1, 0x46, 0)).equals(words(0)))
    // Only end transfers we opened. Even cancellation must first leave the device idle.
    let result: Song[]
    try {
      const folders = await this.page(true, before.total, signal)
      const files = await this.page(false, before.total, signal)
      result = resolveSongs(folders, files)
    } finally {
      verify((await this.send(1, 0x46, 1)).equals(words(0)))
      const after = await this.info()
      if (JSON.stringify(before) !== JSON.stringify(after))
        stop('CHANGED', 'The library changed. Refresh when indexing finishes.')
    }
    return result
  }
  async control(action: string, signal: AbortSignal) {
    if (!['mp3', 'bluetooth', 'pause'].includes(action)) stop('INVALID')
    if ((await this.firmware()) !== testedFirmware)
      stop('UNSUPPORTED', 'Controls need a verified headset firmware.')
    const info = await this.info()
    if (info.busy || info.scanning) stop('CONFLICT', 'Wait for the headset to finish indexing.')
    const source = await this.source()
    if (source === 'unknown' || (action === 'pause' && source !== 'mp3'))
      stop('CHANGED', 'Pause is only available in MP3 mode.')
    if (source === action) return { source, changed: false }
    signal.throwIfAborted()
    const reply =
      action === 'pause' ? await this.send(1, 4) : await this.send(1, 0x25, action === 'mp3' ? 1 : 0)
    verify(reply.equals(words(0)))
    if (action === 'pause') {
      this.activity = false
      this.eventId = 0
    }
    const current = await this.source()
    if (current !== (action === 'pause' ? 'mp3' : action))
      stop('CHANGED', 'Refresh before trying another control.')
    return { source: current, changed: true }
  }
}
