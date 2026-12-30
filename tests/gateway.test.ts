import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { validate } from '../src/contracts/schema'
import { archive, unpack } from '../src/core/build'
import { serviceHints } from '../src/core/prompt'
import assert from 'node:assert/strict'
import { sample, fixture, tool } from './gateway-support'
import { surface, inputOf } from '../src/contracts/surface'
import { EventStore } from '../src/gateway/store'
import { DatabaseSync } from 'node:sqlite'
import { Router } from '../src/gateway/router'

test('Gateway rejects undeclared, open-ended, ambiguous and impure contracts', () => {
  for (const item of [
    { handler: 'run' },
    { name: '..' },
    { version: -1 },
    { kind: 'query' },
    { inputSchema: { type: 'object', additionalProperties: true } },
    { handler: 'append', sql: 'no' },
    { source: 'unknown' },
    { notify: [{ topic: 'snapshot' }] },
  ]) {
    assert.throws(() =>
      surface.parse({
        ...sample,
        capabilities: sample.capabilities.map((c, i) => (!i ? { ...c, ...item } : c)),
      }),
    )
  }
  assert.throws(() =>
    surface.parse({ ...sample, capabilities: [...sample.capabilities, sample.capabilities[0]] }),
  )
})
test('authorized discovery follows stable IDs, changing the surface withdraws access and removed apps disappear', async (t) => {
  const f = fixture()
  t.after(f.close)
  const r = f.client('cli', ['summary']),
    router = f.router
  await assert.rejects(router.call(r, { op: 'apps' }))
  router.register(r)
  assert.deepEqual(
    router.list(r)[0].capabilities.map((c) => c.name),
    ['summary'],
  )
  await assert.rejects(router.call(r, { op: 'emit', app: f.app, name: 'activity', input: tool }))
  const twin = f.install()
  r.grants.push(router.grant(twin, 'summary'))
  await assert.rejects(router.call(r, { op: 'query', app: 'observatory', name: 'summary' }), /Several/)
  f.install('New title', sample, f.app)
  assert.equal((await router.call(r, { op: 'query', app: f.app, name: 'summary' })).count, 0)
  f.install('New title', { ...sample, retentionDays: 50 }, f.app)
  await assert.rejects(router.call(r, { op: 'query', app: f.app, name: 'summary' }))
  f.db.archive(twin, true)
  assert.equal(router.list(r).length, 0)
})
test('one committed receipt, bounded replay, atomic failure, retention and scoped subscriptions', async (t) => {
  const f = fixture()
  t.after(f.close)
  const r = f.client('cli', ['summary', 'activity', 'changed', 'save', 'notes', 'events']),
    router = f.router
  router.register(r)
  const q = { op: 'emit', app: f.app, name: 'activity', input: tool, meta: { id: 'test1' } }
  assert.equal((await router.call(r, q)).duplicate, false)
  assert.equal((await router.call(r, q)).duplicate, true)
  await assert.rejects(router.call(r, { ...q, input: { ...tool, agent: 'Build' } }))
  await assert.rejects(router.call(r, { ...q, profile: 'Work' }))
  await assert.rejects(router.call(r, { ...q, input: { ...tool, private: 'forbidden' } }))
  await assert.rejects(router.call(r, { ...q, input: { ...tool, agent: 'x'.repeat(540000) } }))
  await assert.rejects(
    router.call(r, {
      op: 'batch',
      name: 'activity',
      app: f.app,
      batch: [{ input: tool }, { input: {} }],
    }),
  )
  assert.equal((await router.call(r, { op: 'query', name: 'summary', app: f.app })).count, 1)
  const page = await router.call(r, { op: 'subscribe', app: f.app, name: 'changed' })
  assert.equal(page.items.length, 1)
  assert.equal(
    (await router.call(r, { op: 'subscribe', app: f.app, name: 'changed', cursor: page.cursor })).items
      .length,
    0,
  )
  assert.equal(page.items[0].cause, 'test1')
  assert.equal(page.items[0].data.source, 'activity')
  const act = {
    op: 'invoke',
    name: 'save',
    app: f.app,
    input: { label: 'a', note: 'one' },
    meta: { id: 'one' },
  }
  await router.call(r, act)
  await router.call(r, { ...act, input: { label: 'a', note: 'two' }, meta: { id: 'two' } })
  assert.equal((await router.call(r, act)).duplicate, true)
  assert.equal(
    (await router.call(r, { op: 'query', name: 'notes', app: f.app })).items[0].data.note,
    'two',
  )
  router.store.trim(f.app, 2, 2)
  assert.equal(router.store.size(f.app).rows, 2)
  router.store.trim(f.app, 2, 2, Date.now() + 3 * 86400000)
  assert.equal(router.store.size(f.app).rows, 0)
  assert.equal(f.db.all('activity').filter((x) => x.title === 'activity').length, 0)
})
test('a concurrent revocation, expired approval or aborted review cannot authorize a write', async (t) => {
  const f = fixture()
  t.after(f.close)
  const r = f.client()
  r.grants[1].mode = 'ask'
  const router = f.router
  router.register(r)
  router.review = async () => {
    router.revoke(r.id)
    return 'always'
  }
  const q = { op: 'emit', app: f.app, name: 'activity', input: tool }
  await assert.rejects(router.call(r, q))
  const next = f.client()
  next.grants[1].mode = 'ask'
  router.register(next)
  const ctrl = new AbortController()
  router.review = async () => {
    ctrl.abort()
    return 'once'
  }
  await assert.rejects(router.call(next, q, ctrl.signal))
  next.expires = Date.now() - 1
  await assert.rejects(router.call(next, q))
  assert.equal(router.store.size(f.app).rows, 0)
})
test('simultaneous Work and Personal clients have disjoint service, policy, history and preview stores', async (t) => {
  const a = fixture(),
    b = fixture(
      'Work',
      JSON.stringify({
        background: true,
        gateway: { clients: ['cli'], capabilities: ['activity', 'summary'], collection: true },
      }),
    ),
    off = fixture('Work')
  t.after(a.close)
  t.after(b.close)
  t.after(off.close)
  const ra = a.client(),
    rb = b.client()
  a.router.register(ra)
  b.router.register(rb)
  assert.throws(() => off.router.register(off.client()))
  assert.throws(() => b.router.register(b.client('mcp')))
  assert.throws(() => b.router.register(b.client('http')))
  assert.throws(() => b.router.register(b.client('cli', ['save'])))
  const write = { op: 'emit', app: a.app, name: 'activity', input: tool }
  await a.router.call(ra, write)
  await assert.rejects(b.router.call(ra, write))
  await assert.rejects(b.router.call(rb, write))
  await assert.rejects(a.router.call(rb, { op: 'apps' }))
  await b.router.call(rb, { ...write, app: b.app, input: { ...tool, tool: 'Work tool' } })
  const preview = new Router(a.db, new EventStore(new DatabaseSync(':memory:')))
  preview.services.set(a.app, a.router.service(a.app))
  assert.equal(preview.owner(a.app, { op: 'query', name: 'summary' }).count, 0)
  preview.store.db.close()
  assert.equal(a.router.owner(a.app, { op: 'query', name: 'events' }).items[0].data.tool, 'Shell')
  assert.equal(b.router.owner(b.app, { op: 'query', name: 'events' }).items[0].data.tool, 'Work tool')
  assert.equal(b.router.days(b.router.service(b.app)), 7)
})

import { GatewayActivity } from '../src/gateway/activity'
test('delivery stays compact, interrupted hooks and queue pressure are actionable and recover without nagging', (t) => {
  const f = fixture()
  t.after(f.close)
  const m = f.router.metrics(f.app)
  const one = { enabled: true, installed: true, status: 'Receiving', queued: 0, dead: 0, full: false }
  const activity = new GatewayActivity(f.router, () => [one])
  const issues = () => f.db.activity.current()
  m.delivered = 1000
  activity.update()
  m.delivered = 1421
  activity.update()
  assert.equal(issues().length, 0)
  const rows = f.db.db.prepare("select * from timeline where stream='background'").all()
  assert.equal(rows.length, 1)
  assert.match(String(rows[0].item), /1,421 delivered/)
  one.installed = false
  activity.update()
  const issue = issues()[0]
  assert.equal(issue.appId, f.app)
  assert.equal(issue.action, 'Review Gateway')
  assert.match(issue.title, /hooks need repair/)
  f.db.activity.change(issue.id, 'dismissed')
  const resumed = new GatewayActivity(f.router, () => [one])
  resumed.update()
  assert.equal(issues().length, 0)
  one.installed = true
  one.queued = 215
  resumed.update()
  assert.match(issues()[0].title, /delivery queue/)
  one.queued = 0
  resumed.update()
  assert.equal(issues().length, 0)
  one.installed = false
  resumed.update()
  assert.equal(issues().length, 1)
  f.router.settings.enabled = false
  resumed.update()
  assert.equal(issues().length, 0)
})

test('stable replay identity, reverse-order duration pairing and scoped updates', async (t) => {
  const f = fixture()
  t.after(f.close)
  const { router, app } = f
  const a = f.client('cli', ['activity', 'save', 'notes', 'events']),
    b = f.client('cli', ['save', 'notes'])
  a.grants.forEach((g) => {
    g.repository = 'a'
  })
  b.grants.forEach((g) => {
    g.repository = 'b'
  })
  router.register(a)
  router.register(b)
  const now = Date.now()
  const input = { ...tool, operation: 'task1' }
  const after = { op: 'emit', name: 'activity', app, input, meta: { id: 'post', at: now } }
  await router.call(a, after)
  await router.call(a, {
    ...after,
    input: { ...input, phase: 'PreToolUse' },
    meta: { id: 'pre', at: now - 120 },
  })
  const history = await router.call(a, { app, op: 'query', name: 'events' })
  assert.equal(history.items[1].data.durationMs, 120)
  assert.equal(
    (await router.call(a, { ...after, input: Object.fromEntries(Object.entries(input).reverse()) }))
      .duplicate,
    true,
  )
  await assert.rejects(router.call(a, { ...after, input: { ...input, durationMs: 120 } }), /fresh event/)
  await assert.rejects(
    router.call(a, { ...after, meta: { ...after.meta, cause: 'new' } }),
    /fresh event/,
  )
  const save = { op: 'invoke', app, name: 'save', input: { label: 'priority', note: 'alpha' } }
  await router.call(a, save)
  await router.call(b, { ...save, input: { ...save.input, note: 'beta' } })
  const read = { op: 'query', app, name: 'notes' }
  assert.equal((await router.call(a, read)).items[0].data.note, 'alpha')
  assert.equal((await router.call(b, read)).items[0].data.note, 'beta')
  assert.equal((await router.call(a, { ...read, input: { repository: 'b' } })).items.length, 0)
  const hidden = f.install('Hidden', {
    ...sample,
    capabilities: sample.capabilities.map((c) => ({ ...c, discoverable: false })),
  })
  assert.throws(() => router.grant(hidden, 'activity'))
  assert.equal(router.owner(hidden, { op: 'query', name: 'summary' }).count, 0)
})
test('disconnected names belong only to retained history in the owning app', (t) => {
  const f = fixture()
  t.after(f.close)
  const { router, app } = f
  const store = router.store,
    service = router.service(app)
  const write = (repo: string) =>
    store.write(service, service.spec.capabilities[0], { id: 'producer', repository: repo }, tool)
  write('one')
  write('one')
  write('two')
  for (const id of ['one', 'two', 'empty']) store.rememberRepository(app, id, 'Same name')
  const reopened = new EventStore(f.db.db)
  assert.deepEqual(reopened.repositoryNames(app), { one: 'Same name', two: 'Same name' })
  assert.deepEqual(reopened.repositoryNames(f.install()), {})
  // The fixture also publishes a notification for each observation.
  reopened.trim(app, reopened.size(app).rows - 1, 30)
  assert.equal(reopened.repositoryNames(app).one, 'Same name')
  reopened.clear(app, { repository: 'one' })
  assert.deepEqual(reopened.repositoryNames(app), { two: 'Same name' })
  reopened.trim(app, 100, 1, Date.now() + 2 * 86400000)
  assert.deepEqual(reopened.repositoryNames(app), {})
})
test('retention is effective during incremental cleanup, including subscriptions', async (t) => {
  const f = fixture()
  t.after(f.close)
  const { router, app } = f,
    r = f.client('cli', ['activity', 'changed', 'summary'])
  router.register(r)
  const s = router.service(app),
    source = s.spec.capabilities[0]
  router.store.atomic(() => {
    for (let i = 0; i < 600; i++) router.store.write(s, source, { id: r.id }, tool)
  })
  f.db.db.prepare('UPDATE gw_events SET received=? WHERE app=?').run(Date.now() - 40 * 86400000, app)
  router.sweep()
  assert.ok(router.store.size(app).rows > 0)
  assert.equal((await router.call(r, { app, name: 'summary', op: 'query' })).count, 0)
  assert.deepEqual((await router.call(r, { app, name: 'changed', op: 'subscribe' })).items, [])
  router.sweep()
  assert.equal(router.store.size(app).rows, 0)
})

test('parameterized lookups require the right scalar and apply exact values as data', async (t) => {
  const f = fixture()
  t.after(f.close)
  const find = {
    name: 'find',
    kind: 'query',
    handler: 'latest',
    source: 'save',
    title: 'Find a note',
    description: 'By label',
    version: 1,
    findBy: [{ field: 'label', parameter: 'key', type: 'string' }],
  }
  const spec = surface.parse({ ...sample, capabilities: [...sample.capabilities, find] })
  for (const param of [
    { parameter: 'session' },
    { field: 'other' },
    { type: 'boolean' },
    { parameter: 'constructor' },
  ]) {
    assert.throws(() =>
      surface.parse({
        ...sample,
        capabilities: [...sample.capabilities, { ...find, findBy: [{ ...find.findBy[0], ...param }] }],
      }),
    )
  }
  const app = f.install('Lookups', spec),
    r = f.client('cli', ['find', 'save'], app)
  f.router.register(r)
  const query = { op: 'query', app, name: 'find' }
  await assert.rejects(f.router.call(r, query))
  await assert.rejects(f.router.call(r, { ...query, input: { key: 42 } }))
  for (const label of ["Ann's list", "Ann's list 2"])
    await f.router.call(r, { app, name: 'save', op: 'invoke', input: { label, note: 'For ' + label } })
  const read = await f.router.call(r, { ...query, input: { key: "Ann's list" } })
  assert.deepEqual(
    read.items.map((v: { data: { label: string } }) => v.data.label),
    ["Ann's list"],
  )
})

test('Studio hints, the guide and the example events validate with the shipped parser', () => {
  const guide = readFileSync('docs/programmable-apps.md', 'utf8')
  const declaration = guide.split('```json')[1].split('```')[0]
  const hints = serviceHints.split('\n').find((l) => l.startsWith('{"version"'))!
  for (const raw of [declaration, hints]) {
    const service = surface.parse(JSON.parse(raw))
    assert(service.capabilities.some((c) => c.kind === 'event'))
  }
  for (const [name, operation] of [
    ['journal', 'build.finished'],
    ['pulse', 'development.event'],
  ]) {
    const read = (file: string) =>
      readFileSync('apps/' + name + '/' + file, 'utf8').replaceAll('\r\n', '\n')
    const manifest = JSON.parse(read('manifest.json'))
    const pkg = readFileSync('examples/gateway/' + manifest.name + '.artifact.json', 'utf8').replaceAll(
      '\r\n',
      '\n',
    )
    assert.equal(pkg, archive({ manifest, tsx: read('app.tsx'), css: read('styles.css') }))
    const spec = surface.parse(unpack(pkg).manifest.gateway)
    const source = spec.capabilities.find((c) => c.name === operation)!
    validate(
      inputOf(source),
      JSON.parse(readFileSync('examples/gateway/' + operation + '.json', 'utf8')),
    )
  }
})

test('Work permits only administratively named services and cannot elevate collection or export', async (t) => {
  const f = fixture(
    'Work',
    JSON.stringify({
      background: true,
      gateway: {
        clients: ['cli', 'http', 'mcp', 'repository'],
        capabilities: ['summary', 'activity', 'download'],
        retentionDays: 3,
      },
    }),
  )
  t.after(f.close)
  for (const kind of ['http', 'mcp', 'repository'] as const) assert.equal(f.router.allowed(kind), false)
  assert.equal(f.router.days(f.router.service(f.app)), 3)
  const sibling = f.install('Similar name', sample)
  f.db.policy.gateway!.capabilities = [f.app + '/summary', 'activity', 'download']
  assert.throws(() => f.router.register(f.client('cli', ['summary'], sibling)))
  const read = f.client('cli', ['summary'])
  f.router.register(read)
  assert.equal((await f.router.call(read, { op: 'query', app: f.app, name: 'summary' })).count, 0)
  assert.throws(() => f.router.register(f.client('cli', ['activity'])))
  assert.throws(() => f.router.owner(f.app, { op: 'emit', name: 'activity', input: tool }))
  const spec = surface.parse({
    ...sample,
    capabilities: [
      ...sample.capabilities,
      {
        name: 'download',
        version: 1,
        title: 'Report',
        description: 'Summary',
        kind: 'action',
        handler: 'report',
        source: 'activity',
        sensitivity: 'sensitive',
      },
    ],
  })
  f.install('Updated', spec, f.app)
  f.router.sync()
  assert.throws(() => f.router.register(f.client('cli', ['download'])))
  assert.throws(() => f.router.owner(f.app, { op: 'invoke', name: 'download' }))
})
