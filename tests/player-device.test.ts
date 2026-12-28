import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SwimProtocol,
  decodeFrame,
  packet,
  resolveSongs,
  testedFirmware,
} from '../src/devices/open-swim-protocol'
import type { Link } from '../src/devices/windows'

// Synthetic transport. No captured content or device identifiers.
function bytes(...values: number[]) {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeUInt32LE(v, 4 * i))
  return b
}
function frame(direction: number, key: number, body: Buffer) {
  const payload = Buffer.concat([
    bytes(1, body.length + 32, 2, 4, direction, 3, 4, key, 4, body.length),
    body,
  ])
  let sum = 0
  for (const n of payload) {
    sum ^= n
    for (let i = 0; i < 8; i++) sum = (sum >>> 1) ^ ((sum & 1) * 40961)
  }
  const header = Buffer.alloc(12)
  header.writeUInt16LE(0x5aa5)
  header.writeUInt16LE(payload.length + 4, 2)
  header.writeUInt32LE(257, 4)
  header.writeUInt16LE(payload.length, 8)
  header.writeUInt16LE(65535 ^ sum, 10)
  return Buffer.concat([header, payload])
}
function batch(rows: string[], len: number) {
  const items = rows.map((name, i) => {
    const text = Buffer.from(name)
    const head = Buffer.alloc(len + 2)
    head.writeUIntLE(i + 1, 0, len)
    head.writeUInt16LE(text.length, len)
    return Buffer.concat([head, text])
  })
  return Buffer.concat([Buffer.from([items.length, 0]), ...items])
}
const dir = JSON.stringify({ name: 'Lake', index: '1', deepth: '1', num: '2' })
function simulated() {
  const state = { firmware: testedFirmware, source: 0, broken: false, requests: [] as number[][] }
  let queue: Buffer = Buffer.alloc(0)
  function push(dir: number, key: number, data: Buffer) {
    queue = Buffer.concat([queue, frame(dir, key, data)])
  }
  const link: Link = {
    send(data) {
      const key = data.readUInt32LE(40),
        direction = data.readUInt32LE(28),
        arg = data.length > 52 ? data.readUInt32LE(52) : -1
      state.requests.push([direction, key, arg])
      const reply = (value: Buffer) => push(direction, key | 0x8000, value)
      switch (key) {
        case 2:
          reply(Buffer.from('\0' + state.firmware + '\0'))
          break
        case 0x42:
          reply(bytes(0, 1, 0, 131073, 0))
          break
        case 0x46:
          reply(bytes(0))
          break
        case 0x41:
          reply(bytes(65536, 2))
          push(3, 0x13, batch([dir], 2))
          push(3, 0x14, bytes(0))
          break
        case 0x49:
          reply(bytes(0))
          push(3, 0x05, bytes(1))
          push(3, 0x16, batch(['001 Lake.mp3', state.broken ? '../wrong' : '002 Lake.mp3'], 4))
          push(3, 0x14, bytes(1))
          break
        case 0x1c:
          reply(bytes(state.source << 8))
          break
        case 0x25:
          state.source = arg
          reply(bytes(0))
          break
        case 0x40:
          push(3, 0x06, bytes(state.source ? 255 : 0))
          push(3, 0x11, bytes(0, 2, 0, 0, 0))
          reply(bytes(state.source ? 0 : 65536, 2, 0, 0, 0))
          break
        default:
          throw Error('Unexpected request')
      }
    },
    receive: async (n: number) => {
      assert.ok(n <= queue.length)
      const part = queue.subarray(0, n)
      queue = queue.subarray(n)
      return part
    },
    close: () => {},
  }
  return { state, reader: new SwimProtocol(link), signal: new AbortController().signal }
}
test('device framing rejects partial and corrupted replies', () => {
  const b = frame(2, 0x8040, bytes(0, 7, 0, 0, 0))
  assert.equal(decodeFrame(b.subarray(0, 12), b.subarray(12)).key, 0x8040)
  assert.throws(() => decodeFrame(b.subarray(0, 11), b.subarray(12)))
  b[b.length - 1] ^= 1
  assert.throws(() => decodeFrame(b.subarray(0, 12), b.subarray(12)))
  const read = packet(2, 0x40, 0)
  assert.equal(read.length, 56)
  assert.equal(read.readUInt32LE(52), 0)
})
test('folder membership, independent track status, and safe transfer cleanup', async () => {
  const { state, reader, signal } = simulated()
  const info = await reader.info()
  assert.equal(info.total, 2)
  assert.equal(info.busy, false)
  const songs = await reader.library(info, signal)
  assert.deepEqual(songs[1], { id: 2, folder: 'Lake', name: '002 Lake.mp3' })
  assert.deepEqual(state.requests.slice(-2), [
    [1, 0x46, 1],
    [2, 0x42, -1],
  ])
  const last = await reader.position()
  assert.equal(last.id, 2)
  assert.equal(last.active, false)
  assert.equal(last.recent.length, 0)
  state.source = 1
  const playing = await reader.position()
  assert.equal(playing.active, true)
  assert.equal(playing.recent[0].id, 2)
  state.broken = true
  await assert.rejects(reader.library(info, signal), { code: 'BAD_RESPONSE' })
  assert.deepEqual(state.requests.slice(-2), [
    [1, 0x46, 1],
    [2, 0x42, -1],
  ])
  assert.throws(() => resolveSongs([{ id: 1, text: dir }], []))
  const n = state.requests.length
  await assert.rejects(reader.library({ ...info, busy: true }, signal), { code: 'CONFLICT' })
  assert.equal(state.requests.length, n)
})
test('controls check firmware and source before sending the reviewed state once', async () => {
  const { reader, state, signal } = simulated()
  state.firmware = 'UNVERIFIED'
  await assert.rejects(reader.control('mp3', signal), { code: 'UNSUPPORTED' })
  assert.deepEqual(state.requests, [[2, 2, -1]])
  state.firmware = testedFirmware
  await assert.rejects(reader.control('pause', signal), { code: 'CHANGED' })
  assert.deepEqual(await reader.control('mp3', signal), { source: 'mp3', changed: true })
  assert.deepEqual(await reader.control('mp3', signal), { source: 'mp3', changed: false })
  assert.deepEqual(
    state.requests.filter(([dir]) => dir === 1),
    [[1, 0x25, 1]],
  )
})
