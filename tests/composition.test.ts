import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { obj, n, label } from '../src/contracts/schema'
import type { Publication } from '../src/contracts/manifest'
const expense = obj({ month: label, category: label, amount: n, privateNote: label })
const action: Publication = {
  kind: 'action',
  id: 'finance.byMonth',
  title: 'Monthly totals',
  version: 1,
  description: 'Spending in the selected month by category.',
  schema: expense,
  input: obj({ month: label }),
  filter: { field: 'month', parameter: 'month', op: '=' },
  aggregate: { groupBy: 'category', operation: 'sum', field: 'amount' },
  fields: ['month', 'category', 'amount'],
}
const view: Publication = {
  kind: 'dataset',
  id: 'finance.view',
  title: 'Public expenses',
  version: 1,
  description: 'Redacted expenses.',
  schema: expense,
  fields: ['month', 'amount'],
}
const shared: Publication = {
  kind: 'dataset',
  id: 'finance.notes',
  title: 'Shared notes',
  version: 1,
  description: 'Notes on shared expenses.',
  schema: obj({ note: label }),
  writable: true,
}
const publisher = {
  name: 'Spending',
  publishes: [action, view, shared],
  capabilities: { required: ['actions.publish', 'datasets.publish'], optional: [] },
}
const consumer = {
  name: 'Reports',
  capabilities: {
    required: ['actions.invoke', 'datasets.read', 'datasets.write', 'apps.open'],
    optional: [],
  },
}
const rows = [
  { month: '2026-12', amount: 125, category: 'Travel', privateNote: 'owner only' },
  { month: '2026-12', amount: 15, category: 'Travel', privateNote: 'owner only' },
  { month: '2026-11', amount: 500, category: 'Travel', privateNote: 'owner only' },
]
test('published computations and projected views survive close and compatible upgrades only', async (t) => {
  const events: string[] = []
  const x = platform('Personal', undefined, { event: (app, _, event) => events.push(app + event) })
  t.after(x.close)
  const id = x.install(publisher),
    dest = x.install(consumer),
    a = x.view(id),
    b = x.view(dest)
  assert.deepEqual(await b.request('apps.list'), [])
  const write = a.request('actions.publish', { name: action.id, rows })
  await x.respond()
  await write
  const data = a.request('datasets.publish', { name: view.id, rows })
  await x.respond()
  await data
  const [item] = await b.request('actions.list')
  assert.ok(item.provider !== id)
  assert.equal(item.permitted, false)
  await assert.rejects(
    b.request('apps.open', { provider: item.provider, publication: 'private.action' }),
    { code: 'NOT_FOUND' },
  )
  b.caller.activated = () => false
  const launch = b.request('apps.open', { provider: item.provider, publication: action.id })
  assert.equal((await x.respond('once')).onceOnly, true)
  await launch
  const args = { name: action.id, version: 1, input: { month: '2026-12' }, provider: item.provider }
  const quiet = () => x.broker.call(b.caller, 'invoke', ['actions.invoke', args, 102, 12000, true])
  await assert.rejects(quiet(), { code: 'DENIED' })
  assert.equal(x.broker.approvals().length, 0)
  const op = b.request('actions.invoke', args)
  const approval = await x.respond()
  assert.equal(approval.yolo, false)
  const result = await op
  assert.deepEqual(result.rows, [{ group: 'Travel', value: 140 }])
  assert.equal(result.app, 'Spending')
  assert.equal((await b.request('actions.list'))[0].permitted, true)
  assert.equal((await b.request('actions.list'))[0].grant, dest + ':' + approval.action)
  assert.deepEqual((await quiet()).rows, result.rows)
  const dataset = { name: view.id, version: 1, provider: item.provider }
  const read = b.request('datasets.read', {
    ...dataset,
    where: [{ field: 'month', op: '=', value: '2026-12' }],
  })
  await x.respond()
  assert.deepEqual((await read).rows, [
    { month: '2026-12', amount: 125 },
    { month: '2026-12', amount: 15 },
  ])
  await a.request('datasets.publish', { name: view.id, rows: rows.slice(0, 1) })
  assert.ok(events.includes(dest + 'dataset:' + view.id))
  assert.deepEqual(x.broker.publications.info().find((p) => p.id === action.id)?.consumers, [dest])
  assert.ok(!JSON.stringify(x.db.db.prepare('select doc from lab_public').all()).includes('owner only'))
  await assert.rejects(
    b.request('datasets.read', {
      ...dataset,
      where: [{ field: 'privateNote', op: '=', value: 'owner only' }],
    }),
    { code: 'DENIED' },
  )
  await assert.rejects(b.request('datasets.write', { ...dataset, revision: 1, mode: 'replace', rows }), {
    code: 'DENIED',
  })
  await assert.rejects(
    b.request('actions.invoke', { ...args, input: { month: '2026-12', execute: 'send' } }),
    { code: 'INVALID' },
  )
  await assert.rejects(b.request('actions.invoke', { ...args, version: 2 }), { code: 'VERSION' })
  b.caller.chain = [id]
  await assert.rejects(b.request('actions.invoke', args), { code: 'CONFLICT' })
  b.caller.chain = []
  assert.deepEqual(await x.view(dest, 'preview').request('apps.list'), [
    { id: 'example', name: 'Notes', offers: ['notes.recent'] },
  ])
  a.abort.abort()
  assert.deepEqual((await b.request('actions.invoke', args)).rows, result.rows)
  x.install({ ...publisher, description: 'Updated title' }, id)
  assert.deepEqual((await b.request('actions.invoke', args)).rows, result.rows)
  x.broker.revoke(dest + ':' + approval.action)
  await assert.rejects(quiet(), { code: 'DENIED' })
  assert.equal((await b.request('actions.list'))[0].permitted, false)
  const fresh = b.request('actions.invoke', args)
  await x.respond('deny')
  await assert.rejects(fresh, { code: 'DENIED' })
  x.install({ ...publisher, publishes: [{ ...action, version: 2 }, view] }, id)
  x.broker.publications.reconcile(id)
  await assert.rejects(b.request('actions.invoke', args), { code: 'NOT_FOUND' })
  x.broker.publications.withdraw(id, view.id)
  assert.equal(x.db.all('grant', dest).length, 0)
  x.db.archive(id, true)
  assert.deepEqual(await b.request('apps.list'), [])
})
test('write access is separate, revision checked, schema constrained and revocable', async (t) => {
  const x = platform()
  t.after(x.close)
  const owner = x.install(publisher),
    a = x.view(owner),
    b = x.view(x.install(consumer))
  const name = shared.id,
    ref = { name, version: 1 }
  const publish = a.request('datasets.publish', { name, rows: [{ note: 'First' }] })
  const p = await x.respond()
  await publish
  const read = b.request('datasets.read', ref)
  await x.respond()
  await read
  const input = { ...ref, revision: 1, rows: [{ note: 'Second' }], mode: 'append' }
  const write = b.request('datasets.write', input)
  const g = await x.respond()
  assert.ok(g.mayWrite && g.detail.includes('Second'))
  assert.equal((await write).revision, 2)
  await assert.rejects(b.request('datasets.write', input), { code: 'CONFLICT' })
  assert.equal((await b.request('datasets.read', ref)).source, consumer.name)
  x.broker.revoke(owner + ':' + p.action)
  await assert.rejects(b.request('datasets.read', ref), { code: 'NOT_FOUND' })
  x.policy.sharing = false
  x.broker.reconcile()
  await assert.rejects(b.request('datasets.list'), { code: 'POLICY' })
})

test('restoring a snapshot withdraws publications, pauses downstream work including one-time reads, and requires new grants', async (t) => {
  let sent = 0
  const x = platform('Personal', undefined, {
    native: async () => {
      sent++
      return null
    },
  })
  t.after(x.close)
  const owner = x.install({
      ...publisher,
      capabilities: { ...publisher.capabilities, optional: ['data.recover'] },
    }),
    dest = x.install({
      ...consumer,
      background: true,
      capabilities: { ...consumer.capabilities, optional: ['notifications.show'] },
    }),
    a = x.view(owner),
    b = x.view(dest),
    name = shared.id,
    ref = { name, version: 1 }
  const publish = () => a.request('datasets.publish', { name, rows: [{ note: 'Example' }] })
  const p = publish()
  await x.respond()
  await p
  const read = b.request('datasets.read', ref)
  await x.respond()
  await read
  const id = await a.request('data.backup', { name: 'Before review' })
  const flow = x.broker.flows.save(dest, {
    name: 'Read then notify',
    trigger: { type: 'daily', at: '09:00' },
    steps: [
      { id: 'sample', capability: 'datasets.read', input: ref },
      { id: 'notify', capability: 'notifications.show', input: { title: 'Read', body: 'Shared notes' } },
    ],
  })
  const execution = x.broker.flows.start(flow.id, 'manual', 'test-run')
  assert.equal((await x.respond('once')).capability, 'datasets.read')
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(x.broker.approvals()[0]?.capability, 'notifications.show')
  const recover = a.request('data.recover', { id })
  x.broker.respond(x.broker.approvals().find((a) => a.capability === 'data.recover')!.id, 'once')
  await recover
  await x.broker.flows.drain()
  assert.equal(x.db.require('flow', flow.id).enabled, false)
  assert.equal(x.db.require('execution', execution).state, 'Cancelled')
  assert.equal(sent, 0)
  assert.deepEqual(x.broker.approvals(), [])
  assert.deepEqual(x.db.all('grant'), [])
  assert.deepEqual(await b.request('datasets.list'), [])
  const again = publish()
  await x.respond()
  await again
  assert.equal((await b.request('datasets.list'))[0].permitted, false)
})
