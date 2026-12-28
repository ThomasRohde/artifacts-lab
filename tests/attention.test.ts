import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Registry } from '../src/core/registry'
import { Notices } from '../src/core/notices'
import { ActivityLog } from '../src/core/activity'
import { bool, obj } from '../src/contracts/schema'
import { CapabilityError, type Code } from '../src/contracts/errors'
import { diagnosticText } from '../src/shared/activity'
import type { DeviceDriver } from '../src/devices/driver'
import { platform } from './platform'

test('broker binds monitoring to the paired endpoint, handles cancellation and escalates only repeated quiet failures', async (t) => {
  let outcome: Code | undefined,
    endpoint = 'left',
    before = false
  const driver: DeviceDriver = {
    feature: 'sensor',
    revision: '1',
    stop() {},
    operations: [
      { name: 'Status', access: 'read', description: 'Status', input: obj({ 'refresh?': bool }) },
    ],
    async identify() {
      if (before) throw new CapabilityError('OFFLINE')
      return endpoint
    },
    async run() {
      if (outcome) throw new CapabilityError(outcome, 'sensitive fixture')
      return { reading: 3 }
    },
  }
  const x = platform('Personal', undefined, { devices: [driver] })
  t.after(x.close)
  const app = x.install({ capabilities: { required: ['devices.list', 'devices.read'], optional: [] } })
  const v = x.view(app),
    { activity } = x.db
  const [device] = await v.request('devices.list')
  const check = (quiet = true) =>
    x.broker.invoke({ ...v.caller, ifGranted: quiet }, 'devices.read', {
      device: device.id,
      input: quiet ? {} : { refresh: true },
    })
  await assert.rejects(check(), { code: 'DENIED' })
  assert.equal(activity.current().length, 0)
  const first = check(false)
  const approval = await x.respond()
  await first
  assert.equal(activity.current([approval])[0].severity, 'approval')
  assert.throws(() => activity.change(approval.id, 'dismissed'))
  outcome = 'CANCELLED'
  await assert.rejects(check(false), { code: 'CANCELLED' })
  assert.equal(activity.current().length, 0)
  assert.equal(activity.page({ view: 'diagnostics', outcome: 'Cancelled' }).items.length, 1)
  outcome = 'OFFLINE'
  for (let n = 0; n < 2; n++) await assert.rejects(check(), { code: 'OFFLINE' })
  assert.equal(activity.current().length, 0)
  await assert.rejects(check(), { code: 'OFFLINE' })
  const incident = activity.current()[0]
  assert.equal(incident.count, 3)
  assert.equal(incident.severity, 'warning')
  assert.equal(incident.title, 'Device unavailable')
  activity.change(incident.id, 'seen')
  assert.equal(activity.current()[0].seen, true)
  outcome = undefined
  await v.request('devices.list')
  endpoint = 'right'
  const other = check(false)
  await x.respond()
  await other
  assert.equal(activity.current()[0].id, incident.id)
  endpoint = 'left'
  await check(false)
  assert.equal(activity.current().length, 0)
  const rows = activity.page({ view: 'background' }).items
  assert.equal(rows.find((i) => i.code === 'OFFLINE')?.count, 3)
  assert.equal(rows.find((i) => i.code === 'OFFLINE')?.state, 'resolved')
  assert.ok(!JSON.stringify(rows).includes('sensitive fixture'))
  before = true
  await assert.rejects(check(false), { code: 'OFFLINE' })
  assert.equal(activity.current().length, 1)
  before = false
  await check()
  assert.equal(activity.current().length, 0)
})

test('native picker cancellation preserves the nullable guest result and cannot resolve an earlier failure', async (t) => {
  let fail = true
  const x = platform('Personal', undefined, {
    native: async (_caller, action) => {
      if (fail) throw new CapabilityError('FAILED')
      return action === 'files.save' ? false : null
    },
  })
  t.after(x.close)
  const app = x.install({
    capabilities: { required: ['files.pick', 'files.folder.pick', 'files.save'], optional: [] },
  })
  const v = x.view(app)
  await assert.rejects(v.request('files.pick'), { code: 'FAILED' })
  const incident = x.db.activity.current()[0]
  assert.equal(incident.capability, 'files.pick')
  fail = false
  assert.equal(await v.request('files.pick'), null)
  assert.equal(await v.request('files.folder.pick'), null)
  assert.equal(await v.request('files.save', { name: 'example.txt', text: 'sample' }), false)
  assert.deepEqual(x.db.activity.current(), [incident])
  assert.equal(x.db.activity.page({ view: 'diagnostics', outcome: 'Cancelled' }).items.length, 3)
})

test('old cancelled reads, recovered failures and superseded builds reconcile once, without rewriting raw events', async (t) => {
  const x = platform()
  t.after(x.close)
  const app = x.install(),
    reg = x.db,
    db = reg.db
  const log = (kind: 'error' | 'done', title: string, detail: string, at: number) => {
    const item = { id: randomUUID(), appId: app, kind, title, detail, at }
    db.prepare("INSERT INTO records VALUES('activity',?,?,?,?)").run(
      item.id,
      app,
      at,
      JSON.stringify(item),
    )
    return item.id
  }
  const at = reg.require('project', app).installed!.at
  log('error', 'Local build failed', 'Old error', at - 1)
  const id = log('error', 'Read a device', 'devices.read · CANCELLED', at)
  log('error', 'Read a device', 'devices.read · OFFLINE', at + 1)
  log('done', 'Read a device', 'devices.read', at + 2)
  log('error', 'Read a file', 'files.read · NOT_FOUND', at + 3)
  db.exec("DELETE FROM timeline;DELETE FROM attention;DELETE FROM settings WHERE id='history-format'")
  reg.atomic(() => reg.activity.migrate())
  assert.equal(reg.require('activity', id).kind, 'error')
  assert.equal(reg.activity.latest().find((v) => v.id === id)?.kind, 'info')
  assert.deepEqual(
    reg.activity.current().map((i) => i.title),
    ['File access required'],
  )
  reg.activity.change(reg.activity.current()[0].id, 'dismissed')
  reg.activity.migrate()
  assert.deepEqual(reg.activity.current(), [])
})

test('upgrading a paused v2 failure imports one actionable item and leaves idle schedules untouched', async (t) => {
  const x = platform()
  t.after(x.close)
  const app = x.install()
  const flow = {
    id: randomUUID(),
    appId: app,
    enabled: false,
    at: Date.now(),
    hash: 'test',
    name: 'Fixture',
    key: 'test',
    steps: [],
    trigger: { type: 'resume' } as const,
  }
  x.db.put('flow', { ...flow, issue: 'fixture private text' })
  x.db.put('flow', { ...flow, id: randomUUID() })
  x.db.db.exec(
    "DELETE FROM timeline;DELETE FROM attention;DELETE FROM settings WHERE id='history-format'",
  )
  const restart = new Registry(x.policy)
  try {
    assert.equal(restart.activity.current().length, 1)
    assert.equal(restart.activity.current()[0].flow, flow.id)
    assert.equal(
      restart.all('flow').every((f) => !f.enabled),
      true,
    )
    assert.ok(!JSON.stringify(restart.activity.current()).includes('fixture private text'))
  } finally {
    restart.close()
  }
})

test('restarts keep acknowledgement, hidden incidents and open issues scoped to the owning profile', async (t) => {
  const x = platform(),
    other = platform('Work')
  t.after(x.close)
  t.after(other.close)
  const app = x.install()
  const reg = x.db
  const report = (scope: string, code?: Code) =>
    reg.log(code ? 'error' : 'done', 'Source', '', '' + app, {
      facts: { source: 'capability', capability: 'files.read', scope, code },
    })
  const a = report('a', 'NOT_FOUND'),
    b = report('b', 'NOT_FOUND')
  reg.activity.change(b.id, 'seen')
  assert.equal(reg.activity.current().length, 2)
  assert.deepEqual(other.db.activity.page({ view: 'diagnostics', appId: app }).items, [])
  assert.throws(() => other.db.activity.change(a.id, 'dismissed'))
  const restart = new Registry(x.policy)
  assert.equal(restart.activity.current().find((i) => i.id === b.id)?.seen, true)
  restart.activity.change(b.id, 'dismissed')
  restart.close()
  assert.equal(reg.require('activity', b.id).kind, 'error')
  report('b', 'NOT_FOUND')
  assert.deepEqual(
    reg.activity.current().map((i) => i.id),
    [a.id],
  )
  assert.equal(
    reg.activity.page({ view: 'diagnostics', type: 'Files' }).items.some((i) => i.state === 'dismissed'),
    true,
  )
  reg.activity.change(b.id, 'open')
  report('a')
  report('unrelated')
  assert.deepEqual(
    reg.activity.current().map((i) => i.id),
    [b.id],
  )
  report('b')
  assert.deepEqual(reg.activity.current(), [])
  assert.throws(() => reg.activity.change(b.id, 'open'))
  const next = report('b', 'NOT_FOUND')
  assert.notEqual(next.id, b.id)
  assert.equal(reg.activity.current()[0].count, 1)
  assert.deepEqual(other.db.activity.current(), [])
  reg.archive(app, true)
  assert.deepEqual(reg.activity.current(), [])
  assert.deepEqual(reg.activity.page({ view: 'diagnostics' }).items, [])
})

test('bounded history, independent audit capacity, safe copies and search over cold pages', async (t) => {
  const x = platform()
  t.after(x.close)
  const app = x.install({ name: 'Atlas' }),
    db = x.db
  const now = Date.now(),
    secret = 'fixture-do-not-include@example.invalid'
  const issue = db.log('error', 'Application error', secret, app)
  db.log('info', 'App log', secret, app)
  db.log('info', 'Permission saved', secret, app, {
    facts: { source: 'permission', capability: 'files.read' },
  })
  const start = performance.now()
  db.atomic(() => {
    for (let i = 0; i < 12200; i++)
      db.put('activity', {
        id: randomUUID(),
        appId: app,
        title: 'Devices',
        kind: 'done',
        at: now + i,
        detail: 'devices.list',
      })
    db.activity.prune()
  })
  const inserted = performance.now()
  const background = db.activity.page({ view: 'background' })
  assert.equal(background.items.length, 1)
  assert.equal(background.items[0].count, 12000)
  const group = background.items[0].group
  assert.ok(group)
  const a = db.activity.page({ view: 'diagnostics', group }),
    b = db.activity.page({ view: 'diagnostics', group, page: 1 })
  assert.equal(a.items.length, 20)
  assert.equal(a.more, true)
  assert.equal(new Set([...a.items, ...b.items].map((x) => x.id)).size, 40)
  const last = db.activity.page({ view: 'diagnostics', group, page: 599 })
  assert.equal(last.items.length, 20)
  assert.equal(last.more, false)
  assert.equal(
    db.activity.page({
      view: 'diagnostics',
      type: 'Devices',
      appId: app,
      search: 'ATLAS',
      since: now + 12190,
      until: now + 12200,
      outcome: 'Successful',
    }).items.length,
    10,
  )
  const audit = db.activity.page({ view: 'diagnostics', search: 'permission saved' })
  assert.equal(audit.items.length, 1)
  assert.equal(db.activity.page({ view: 'diagnostics', search: secret }).items.length, 0)
  const visible = db.activity.page({ view: 'diagnostics', type: 'Applications' })
  assert.ok(
    !JSON.stringify([audit, visible, visible.items.map(diagnosticText), db.activity.current()]).includes(
      secret,
    ),
  )
  assert.throws(() => db.activity.page({ view: 'diagnostics', page: -1 }))
  assert.throws(() => db.activity.page({ view: 'diagnostics', page: 100000 }))
  assert.throws(() => db.activity.page({ view: 'recent', search: 'a'.repeat(121) }))
  assert.equal(db.activity.latest().length, 40)
  const queryMs = Math.round(performance.now() - inserted)
  t.diagnostic(
    '12,200 events · write ' +
      Math.round(inserted - start) +
      ' ms · all page and filter checks ' +
      queryMs +
      ' ms',
  )
  assert.ok(queryMs < 3000)
  db.activity.prune(now + 91 * 86400000)
  assert.equal(db.activity.page({ view: 'diagnostics' }).items.length, 0)
  assert.equal(db.activity.current()[0].id, issue.id)
})

test('the issue projection and the journal roll back together', async (t) => {
  const x = platform()
  t.after(x.close)
  const { db } = x
  assert.throws(() =>
    db.atomic(() => {
      db.log('error', 'Application error')
      throw Error('abort')
    }),
  )
  const log = new ActivityLog(db.db)
  assert.deepEqual(log.current(), [])
  assert.deepEqual(log.page({ view: 'diagnostics' }).items, [])
})

test('Windows notices skip old history, coalesce bursts, respect preferences and withdraw on review or recovery', async (t) => {
  const x = platform()
  t.after(x.close)
  const db = x.db
  db.log('error', 'Application error')
  const sink = new Notices(db.activity.current()),
    notices: string[] = [],
    closed: string[] = []
  const update = (now: number, on = true) =>
    sink.update(
      db.activity.current(),
      on,
      (issue) => {
        notices.push(issue.id)
        return () => {
          closed.push(issue.id)
        }
      },
      now,
    )
  update(0)
  assert.equal(notices.length, 0)
  const fail = (flow: string) =>
    db.log('error', 'Automation paused', '', undefined, { facts: { source: 'flow', flow } })
  const run = fail('first')
  update(1000)
  fail('first')
  fail('second')
  update(1001)
  update(7000)
  assert.deepEqual(notices, [run.id])
  db.activity.change(run.id, 'seen')
  update(7100)
  assert.deepEqual(closed, [run.id])
  const next = fail('next')
  update(8000)
  db.log('done', 'Complete', '', undefined, { facts: { source: 'flow', flow: 'next' } })
  update(9000)
  assert.deepEqual(closed, [run.id, next.id])
  fail('third')
  update(15000)
  fail('fourth')
  update(22000)
  assert.equal(notices.length, 3)
  fail('disabled')
  update(100000, false)
  update(101000, true)
  assert.equal(closed.length, 3)
  assert.equal(notices.length, 3)
})

test('app reports require consent and can only resolve their own fixed slot, never host errors or other apps', async (t) => {
  const x = platform()
  t.after(x.close)
  const fields = { capabilities: { required: ['app.attention'], optional: [] } }
  const a = x.install(fields),
    v = x.view(a),
    b = x.install(fields),
    w = x.view(b)
  const report = (reason: string, active = true) => v.request('app.attention', { reason, active })
  await assert.rejects(report('fake system request'), { code: 'INVALID' })
  await assert.rejects(
    v.request('app.attention', { reason: 'sync', active: true, title: 'Fake approval' }),
    { code: 'INVALID' },
  )
  const declined = report('sync')
  await x.respond('deny')
  await assert.rejects(declined, { code: 'DENIED' })
  assert.equal(x.db.activity.current().length, 0)
  const request = report('sync')
  const allow = await x.respond()
  assert.equal(allow.yolo, false)
  await request
  await report('sync')
  assert.equal(x.db.activity.current()[0].title, 'Sync incomplete')
  assert.equal(x.db.activity.current()[0].count, 1)
  await w.request('app.attention', { reason: 'sync', active: false })
  await x.view(a, 'preview').request('app.attention', { reason: 'sync', active: false })
  assert.equal(x.db.activity.current().length, 1)
  const host = x.db.log('error', 'Application error', '', a)
  const another = report('device')
  await x.respond('once')
  await another
  assert.equal(x.db.activity.current().length, 3)
  x.broker.revoke(a + ':' + allow.action)
  assert.deepEqual(
    x.db.activity
      .current()
      .map((i) => i.title)
      .sort(),
    ['App error', 'Check device'],
  )
  await report('device', false)
  assert.deepEqual(
    x.db.activity.current().map((i) => i.id),
    [host.id],
  )
})

test('many distinct failures stay bounded without hiding access events or closing the first incident', async (t) => {
  const x = platform()
  t.after(x.close)
  const app = x.install()
  x.db.atomic(() => {
    for (let n = 0; n < 200; n++)
      x.db.log('error', 'File access', '', app, {
        facts: { source: 'capability', capability: 'files.read', scope: String(n), code: 'NOT_FOUND' },
      })
  })
  const live = x.db.activity.current()
  assert.equal(live.length, 49)
  // Reaching the threshold on an existing quiet streak must obey the same cap.
  for (let n = 0; n < 3; n++)
    x.db.log('error', 'Reading device', '', app, {
      facts: {
        source: 'capability',
        capability: 'devices.read',
        scope: 'sensor',
        code: 'OFFLINE',
        quiet: true,
      },
    })
  assert.equal(x.db.activity.current().length, 49)
  assert.equal(x.db.activity.current().find((i) => i.action === 'Diagnostics')?.count, 153)
  assert.equal(live.find((i) => i.action === 'Diagnostics')?.count, 152)
  x.db.log('info', 'Denied', '', app, { facts: { source: 'permission', capability: 'files.read' } })
  assert.equal(x.db.activity.page({ view: 'diagnostics', type: 'Permissions' }).items.length, 1)
  assert.equal(x.db.activity.page({ view: 'diagnostics', type: 'Files', page: 9 }).items.length, 20)
})
