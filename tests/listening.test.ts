import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdtempSync,
  realpathSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { obj, one, bool } from '../src/contracts/schema'
import { audioSegments, driveId, resolveVolume } from '../src/core/audio-transfer'
import { type DeviceDriver } from '../src/devices/driver'
import { type MediaHost, type MediaSession } from '../src/devices/media'
import { type Volume } from '../src/devices/windows'
import { platform } from './platform'
import type { Tool } from '../src/shared/types'

const fields = {
  capabilities: {
    required: [
      'devices.list',
      'devices.command',
      'devices.read',
      'audio.pick',
      'audio.preview',
      'audio.export',
      'files.removable',
      'media.current',
      'media.seek',
    ],
    optional: [],
  },
}

function radio() {
  const state = { id: 'A', seen: 0, run: 0, stop: 0 }
  const driver: DeviceDriver = {
    feature: 'audio.example',
    revision: '1',
    operations: [
      { access: 'read', name: 'Read player', description: 'Status', input: obj({ 'refresh?': bool }) },
      {
        access: 'command',
        name: 'Control player',
        description: 'Control',
        input: obj({ action: one('pause', 'next') }),
        review: (v) => 'Send ' + v.action,
      },
    ],
    identify: async () => {
      state.seen++
      return state.id
    },
    run: async (id, op, input) => {
      assert.equal(id, state.id)
      state.run++
      return op.access === 'read' ? { ok: true } : input
    },
    stop: () => {
      state.stop++
    },
  }
  return { state, driver }
}
test('a saved reading is bound to the app, operation and paired device and is revocable', async (t) => {
  const { state, driver } = radio()
  const x = platform('Personal', undefined, { devices: [driver] })
  t.after(x.close)
  const app = x.install(fields),
    v = x.view(app)
  const [sensor, command] = await v.request('devices.list')
  assert.equal(sensor.feature, driver.feature)
  assert.equal(command.access, 'command')
  const ask = { device: sensor.id, input: {} }
  const quiet = () => x.broker.invoke({ ...v.caller, ifGranted: true }, 'devices.read', ask)
  await assert.rejects(quiet(), { code: 'DENIED' })
  assert.equal(state.seen, 0)
  assert.equal(state.run, 0)
  await assert.rejects(v.request('devices.read', { device: command.id, input: { action: 'pause' } }))
  await assert.rejects(v.request('devices.read', { ...ask, input: { action: 'next' } }))
  assert.equal(state.run, 0)
  const pending = v.request('devices.read', { ...ask, input: { refresh: true } })
  const a = await x.respond()
  assert.equal(a.onceOnly, false)
  assert.deepEqual(await pending, { ok: true })
  assert.deepEqual(await quiet(), { ok: true })
  const other = x.view(x.install(fields))
  await assert.rejects(other.request('devices.read', ask))
  assert.equal(state.run, 2)
  state.id = 'B'
  await assert.rejects(quiet(), { code: 'DENIED' })
  state.id = 'A'
  assert.deepEqual(await quiet(), { ok: true })
  const grant = x.db.all('grant', app).find((g) => g.capability === 'devices.read')!
  x.broker.revoke(grant.id)
  assert.equal(state.stop, 1)
  await assert.rejects(quiet(), { code: 'DENIED' })
  assert.equal(state.run, 3)
  assert.equal(x.broker.approvals().length, 0)
})
test('playback controls require a distinct decision for each command', async (t) => {
  const { state, driver } = radio()
  const x = platform('Personal', undefined, { devices: [driver] })
  t.after(x.close)
  const v = x.view(x.install(fields))
  const [, command] = await v.request('devices.list')
  const send = (action: string) =>
    v.request('devices.command', { device: command.id, input: { action } })
  const first = send('pause')
  const a = await x.respond('allow')
  assert.match(a.detail, /Send pause/)
  assert.deepEqual(await first, { action: 'pause' })
  assert.deepEqual(await send('pause'), { action: 'pause' })
  const next = send('next')
  await x.respond('deny')
  await assert.rejects(next, { code: 'DENIED' })
  await assert.rejects(send('raw'))
  assert.equal(state.run, 2)
})
const item: MediaSession = {
  id: 'native',
  source: 'Web player',
  title: 'A new story',
  artist: 'Reader',
  paused: true,
  canSeek: true,
  positionMs: 12000,
  durationMs: 600000,
}
function media(overrides: Partial<MediaHost> = {}): MediaHost {
  return {
    volumes: async () => [],
    current: async () => ({ ...item }),
    seek: async () => ({ accepted: true, verified: false }),
    info: async () => ({
      title: 'Track',
      album: 'Book',
      author: 'Author',
      number: 1,
      durationMs: 60500,
    }),
    encode: async (_path, dest, start) => {
      writeFileSync(dest, Buffer.alloc(500, start % 253))
    },
    ...overrides,
  }
}
test('an empty audio picker leaves a cancellation record without raising an issue', async (t) => {
  const x = platform('Personal', undefined, { media: media(), native: async () => [] })
  t.after(x.close)
  const v = x.view(x.install(fields))
  assert.deepEqual(await v.request('audio.pick'), [])
  assert.deepEqual(x.db.activity.current(), [])
  assert.equal(
    x.db.activity.page({ view: 'diagnostics', outcome: 'Cancelled' }).items[0].capability,
    'audio.pick',
  )
})

test('player seeks require a paused current item, same window, exact position and fresh confirmation', async (t) => {
  let moved = 0
  const host = media({
    seek: async (p, to) => {
      assert.deepEqual(p, item)
      assert.equal(to, 20000)
      moved++
      return { accepted: true, verified: false }
    },
  })
  const x = platform('Personal', undefined, { media: host })
  t.after(x.close)
  const app = x.install(fields),
    v = x.view(app)
  const pending = v.request('media.current')
  await x.respond('once')
  const read = await pending
  assert.notEqual(read.id, item.id)
  const move = { session: read.id, fromMs: item.positionMs, toMs: 20000 }
  await assert.rejects(v.request('media.seek', { ...move, fromMs: 0 }), { code: 'CHANGED' })
  await assert.rejects(v.request('media.seek', { ...move, toMs: item.durationMs }), { code: 'INVALID' })
  await assert.rejects(x.view(app).request('media.seek', move), { code: 'CHANGED' })
  const rejected = v.request('media.seek', move)
  await x.respond('deny')
  await assert.rejects(rejected, { code: 'DENIED' })
  assert.equal(moved, 0)
  const seek = v.request('media.seek', move)
  const a = await x.respond('once')
  assert.ok(a.onceOnly)
  assert.match(a.detail, /00:00:12 to 00:00:20/)
  assert.deepEqual(await seek, { accepted: true, verified: false })
  await assert.rejects(v.request('media.seek', move), { code: 'CHANGED' })
  assert.equal(moved, 1)
  host.current = async () => ({ ...item, paused: false })
  const playing = v.request('media.current')
  await x.respond('once')
  const r = await playing
  await assert.rejects(v.request('media.seek', { ...move, session: r.id }), { code: 'INVALID' })
})
test('Work and simulated previews never touch a personal player, file picker or device', async (t) => {
  for (const profile of ['Work', 'Personal'] as const) {
    const { driver, state } = radio()
    let calls = 0
    const host = media({
      current: async () => {
        calls++
        return item
      },
    })
    const x = platform(profile, undefined, {
      devices: [driver],
      media: host,
      native: async () => {
        calls++
        return []
      },
    })
    t.after(x.close)
    const v = x.view(x.install(fields), profile === 'Work' ? 'installed' : 'preview')
    for (const id of ['audio.pick', 'media.current', 'devices.list']) {
      if (profile === 'Work' && id === 'devices.list') assert.deepEqual(await v.request(id), [])
      else if (profile === 'Work') await assert.rejects(v.request(id), { code: 'POLICY' })
      else await v.request(id)
    }
    assert.equal(calls + state.run + state.seen, 0)
    assert.equal(x.broker.approvals().length, 0)
  }
})

test('audio delivery bounds track ranges, rejects reserved names and handles short final frames', () => {
  const range = { handle: 'a', startMs: 7400, endMs: 127455 }
  assert.deepEqual(
    audioSegments('Lake', [range], 60).map((x) => [x.name, x.startMs, x.endMs]),
    [
      ['001 Lake.mp3', 7400, 67400],
      ['002 Lake.mp3', 67400, 127455],
    ],
  )
  for (const name of [
    '../lake',
    'CON',
    'System',
    'Lake.',
    'C:\\path',
    'USB:1',
    'folder ',
    '/',
    '<>',
    'System Volume Information',
  ]) {
    assert.throws(() => audioSegments(name, [range], 60))
  }
  assert.throws(() => audioSegments('Safe', [{ ...range, endMs: 7207500 }]))
  assert.throws(() => audioSegments('Safe', [{ ...range, endMs: range.startMs }]))
  assert.equal(audioSegments('Safe', [{ handle: 'h', startMs: 0, endMs: 7200000 }], 30).length, 240)
})
test('new audio folders, separate grants, progress, no overwrite and no source changes during review', async (t) => {
  let inputs: string[] = [],
    destination = ''
  const x = platform('Personal', undefined, {
    media: media(),
    native: async (_c, op) => (op === 'audioFolder' ? destination : inputs),
  })
  t.after(x.close)
  const app = x.install(fields),
    v = x.view(app)
  destination = mkdtempSync(join(realpathSync.native(process.cwd()), 'lab-audio-'))
  t.after(() => rmSync(destination, { recursive: true, force: true }))
  const source = join(destination, 'Story.mp3')
  writeFileSync(source, Buffer.alloc(2700, 17))
  inputs = [source]
  const [picked] = await v.request('audio.pick')
  assert.equal(picked.name, 'Story.mp3')
  assert.equal(picked.usable, true)
  const part = { handle: picked.id, startMs: 500, endMs: 60500 }
  const job = { folder: 'Book', parts: [part], segmentSeconds: 30 }
  const quiet = () => x.broker.invoke({ ...v.caller, ifGranted: true }, 'audio.preview', part)
  await assert.rejects(quiet(), { code: 'DENIED' })
  const read = v.request('audio.preview', part)
  await x.respond('allow')
  assert.equal(Buffer.from(await read, 'base64').length, 500)
  assert.equal(Buffer.from(await quiet(), 'base64').length, 500)
  await assert.rejects(x.view(x.install(fields)).request('audio.preview', part), { code: 'DENIED' })
  await assert.rejects(v.request('audio.export', { ...job, folder: '..' }))
  const refused = v.request('audio.export', job)
  await x.respond('deny')
  await assert.rejects(refused, { code: 'DENIED' })
  assert(!existsSync(join(destination, 'Book')))
  const steps: number[] = []
  v.caller.delta = (_key, s) => steps.push(JSON.parse(s).completed)
  const transfer = v.request('audio.export', job)
  const a = await x.respond('once')
  assert.ok(a.onceOnly)
  const result = await transfer
  assert.deepEqual(steps, [1, 2])
  assert.equal(result.verified, true)
  assert.equal(result.files[1].startMs, 30500)
  const directory = join(destination, 'Book')
  assert.deepEqual(readdirSync(directory).sort(), ['001 Book.mp3', '002 Book.mp3'])
  const again = v.request('audio.export', job)
  await x.respond('once')
  await assert.rejects(again, { code: 'CONFLICT' })
  assert.deepEqual(readFileSync(join(directory, '001 Book.mp3')), Buffer.alloc(500, 500 % 253))
  const changed = v.request('audio.export', { ...job, folder: 'New' })
  for (let n = 0; n < 100 && !x.broker.approvals().length; n++)
    await new Promise((resolve) => setTimeout(resolve, 5))
  writeFileSync(source, Buffer.alloc(2701))
  await assert.rejects(x.respond('once'), { code: 'CHANGED' })
  await assert.rejects(changed, { code: 'DENIED' })
  assert(!existsSync(join(destination, 'New')))
})
test('a volume identifier is app-specific and rejects removal, replacement and duplicate matches', async () => {
  const volume: Volume = {
    root: 'X:\\',
    serial: 1,
    format: 'FAT32',
    label: 'Player',
    total: 5000000,
    available: 3000000,
    writable: true,
    cluster: 4096,
  }
  const id = driveId('a', volume),
    s = new AbortController().signal
  assert.notEqual(id, driveId('b', volume))
  for (const list of [
    [],
    [volume, volume],
    [{ ...volume, serial: 2 }],
    [{ ...volume, writable: false }],
  ]) {
    await assert.rejects(resolveVolume(media({ volumes: async () => list }), 'a', id, s), {
      code: 'CHANGED',
    })
  }
  const ok = await resolveVolume(
    media({ volumes: async () => [{ ...volume, available: 1500000 }] }),
    'a',
    id,
    s,
  )
  assert.equal(ok.available, 1500000)
})

test('only an explicitly reviewed local reader with no input is eligible for saved sensor access', async (t) => {
  const x = platform()
  t.after(x.close)
  const tool: Tool = {
    server: 'local-sensor',
    tool: 'sensor',
    inputSchema: obj({}),
    source: 'local',
    description: 'Status',
    readOnly: true,
  }
  Object.defineProperty(x.mcp, 'tools', { get: () => [tool] })
  x.db.put('server', {
    id: tool.server,
    name: 'Test source',
    command: process.execPath,
    args: [],
    enabled: true,
  })
  const spec = {
    title: 'Monitor',
    description: 'Read the current state',
    server: tool.server,
    operation: tool.tool,
    type: 'device' as const,
    reading: true,
    input: obj({}),
    output: obj({ on: bool }),
  }
  tool.readOnly = false
  assert.throws(() => x.broker.services.map(spec))
  tool.readOnly = true
  tool.source = 'codex'
  assert.throws(() => x.broker.services.map(spec))
  tool.source = 'local'
  tool.inputSchema = obj({ 'on?': bool })
  assert.throws(() => x.broker.services.map(spec))
  tool.inputSchema = obj({})
  assert.throws(() => x.broker.services.map({ ...spec, input: obj({ on: bool }) }))
  x.broker.services.map(spec)
  let calls = 0
  x.mcp.invoke = async () => {
    calls++
    return { on: true }
  }
  const v = x.view(x.install(fields))
  const [sensor] = await v.request('devices.list')
  assert.equal(sensor.access, 'read')
  const ask = { device: sensor.id, input: {} }
  const response = v.request('devices.read', ask)
  const a = await x.respond()
  assert(!a.yolo && !a.onceOnly)
  assert.deepEqual(await response, { on: true })
  await assert.rejects(v.request('devices.read', { ...ask, input: { on: false } }))
  assert.deepEqual(await x.broker.invoke({ ...v.caller, ifGranted: true }, 'devices.read', ask), {
    on: true,
  })
  tool.readOnly = false
  await assert.rejects(v.request('devices.read', ask), { code: 'CHANGED' })
  assert.equal(calls, 2)
})
test('adjusted audio cuts remain contiguous across input files without spilling outside the reviewed ranges', async (t) => {
  const dir = mkdtempSync(join(realpathSync.native(process.cwd()), 'lab-audio-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const inputs = ['opening.mp3', 'ending.mp3'].map((file) => join(dir, file))
  for (const path of inputs) writeFileSync(path, Buffer.alloc(500))
  const seen: number[][] = []
  const x = platform('Personal', undefined, {
    media: media({
      encode: async (_source, dest, start, end, _signal, radius = 0) => {
        const cut = radius ? end - 1500 : end
        seen.push([start, cut])
        writeFileSync(dest, Buffer.alloc(500))
        return cut
      },
    }),
    native: async (_c, op) => (op === 'audioFolder' ? dir : inputs),
  })
  t.after(x.close)
  const v = x.view(x.install(fields))
  const files = await v.request('audio.pick')
  const parts = files.map((f: { id: string }) => ({ handle: f.id, startMs: 500, endMs: 60500 }))
  const job = v.request('audio.export', {
    folder: 'Breaks',
    parts,
    segmentSeconds: 30,
    preferPauses: true,
  })
  await x.respond('once')
  const result = await job
  assert.deepEqual(seen, [
    [500, 29000],
    [29000, 60500],
    [500, 29000],
    [29000, 60500],
  ])
  assert.deepEqual(
    result.files.map((f: { startMs: number; endMs: number }) => [f.startMs, f.endMs]),
    seen,
  )
  assert(!readdirSync(x.policy.storage).some((f) => f.startsWith('Audio-')))
})
