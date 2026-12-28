import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { obj, n, label } from '../src/contracts/schema'
import { createAPI } from '../src/sdk/api'
test('full-text ranking is local to the selected app, scope and collection', async (t) => {
  const x = platform()
  t.after(x.close)
  const owner = x.install()
  const a = x.view(owner)
  const set = 'reports'
  const read = () => a.request('search.text', { collection: set, query: 'ink press', limit: 2 })
  await a.request('data.import', {
    collection: set,
    rows: [
      { id: 'one', value: { note: 'Café INK press' } },
      { id: 'two', value: { note: 'The ink on the press. Ink + ink.' } },
      { id: 'three', value: { note: 'Only press. Press press press.' } },
    ],
  })
  const base = await read()
  assert.deepEqual(
    base.map((m: { id: string; score: number }) => [m.id, m.score]),
    [
      ['two', 4],
      ['one', 2],
    ],
  )
  for (const [view, name] of [
    [a, 'elsewhere'],
    [x.view(owner, 'preview'), set],
    [x.view(x.install()), set],
  ] as const) {
    await view.request('data.import', {
      collection: name,
      rows: [
        { id: 'one', value: { note: 'ink press '.repeat(80) } },
        { id: 'extra', value: { note: 'ink press '.repeat(80) } },
      ],
    })
  }
  assert.deepEqual(await read(), base)
  assert.equal((await a.request('search.text', { collection: set, query: 'cafe' }))[0].id, 'one')
  await a.request('data.transaction', {
    changes: [
      { op: 'delete', collection: set, id: 'two' },
      { op: 'patch', collection: set, id: 'one', value: { note: 'white paper' } },
    ],
  })
  assert.deepEqual(await read(), [])
})
const collection = 'expenses',
  schema = obj({ amount: n, category: label, date: label })
const spec = { version: 1, schema, indexes: ['category', 'date'] }
const initial = { amount: 125, category: 'Transport', date: '2026-12-28' }
test('typed collections, indexes, grouping, atomic changes, subscriptions and stable pages', async (t) => {
  const updates: string[] = []
  const x = platform('Personal', undefined, { storage: (_, __, k) => updates.push(k) })
  t.after(x.close)
  const id = x.install({ collections: { expenses: spec } }),
    { caller, request } = x.view(id)
  const api = createAPI({
    env: { name: 'Demo', theme: 'light', preview: false, version: 1 },
    request: async (id, input, n) => ({ value: await x.broker.invoke(caller, id, input, n) }),
    watch: () => () => {},
    cancel: () => {},
  })
  const expenses = api.data.collection<typeof initial>(collection)
  const a = await expenses.insert(initial)
  assert.equal(updates[0], 'collection:expenses')
  await expenses.insert({ ...initial, amount: 200 })
  await expenses.insert({ ...initial, amount: 10, date: '2026-10-28' })
  await expenses.insert({ ...initial, amount: 20, category: 'Food' })
  assert.deepEqual(await expenses.where('date', '>=', '2026-12-01').groupBy('category').sum('amount'), [
    { group: 'Food', value: 20 },
    { group: 'Transport', value: 325 },
  ])
  assert.equal(
    (await expenses.where('category', '=', 'Transport').orderBy('amount', true).page(1)).rows[0].value
      .amount,
    200,
  )
  assert.equal((await expenses.orderBy('amount').page(2)).next, 2)
  assert.equal((await expenses.orderBy('amount').page(2, 2)).next, undefined)
  await assert.rejects(
    request('data.transaction', {
      changes: [
        { collection, op: 'delete', id: a },
        { collection, op: 'insert', value: { amount: 'oops' } },
      ],
    }),
    { code: 'INVALID' },
  )
  assert.equal((await expenses.all()).length, 4)
  await expenses.patch(a, { amount: 126 }, 1)
  await assert.rejects(expenses.remove(a, 1), { code: 'CONFLICT' })
  await assert.rejects(request('data.query', { collection, orderBy: "id' OR 1=1" }), { code: 'INVALID' })
  assert.equal(x.db.db.prepare('select count(*) n from lab_keys').get()?.n, 8)
  assert.equal((await x.view(id, 'preview').request('data.query', { collection })).total, 0)
})
test('real FTS5, cosine retrieval, invalidation, cache expiry, backup and cross-app denial', async (t) => {
  const x = platform()
  t.after(x.close)
  const manifest = { capabilities: { required: ['data.recover'], optional: [] } }
  const owner = x.install(manifest),
    { request } = x.view(owner)
  const rows = [
    { id: 'one', value: initial },
    { id: 'two', value: { ...initial, category: 'Sailing' } },
  ]
  await request('data.import', { collection, rows })
  assert.equal((await request('search.text', { collection, query: 'Transport' }))[0].id, 'one')
  const index = { collection, space: 'model-1', vector: [0.02, 0.83] }
  await request('search.index', { ...index, id: 'two' })
  await request('search.index', { ...index, id: 'one', vector: [1, 0] })
  assert.equal((await request('search.semantic', index))[0].id, 'two')
  await request('cache.set', { key: 'x', value: 22, seconds: 10 })
  assert.equal(await request('cache.get', { key: 'x' }), 22)
  x.db.db.exec('UPDATE lab_cache SET expiry=0')
  assert.equal(await request('cache.get', { key: 'x' }), null)
  const id = await request('data.backup', { name: 'Two items' })
  await request('data.transaction', {
    changes: [{ op: 'patch', collection, id: 'two', value: { category: 'Reading' } }],
  })
  assert.equal((await request('search.semantic', index)).length, 1)
  const other = x.view(x.install(manifest))
  assert.equal((await other.request('search.text', { collection, query: 'Transport' })).length, 0)
  const wrong = other.request('data.recover', { id })
  await x.respond('once')
  await assert.rejects(wrong)
  const recover = request('data.recover', { id })
  await x.respond('once')
  await recover
  assert.equal((await request('search.semantic', index))[0].id, 'two')
  assert.equal((await request('data.export', { collection })).rows[1].value.category, 'Sailing')
  assert.equal((await request('data.backups')).length, 2)
})
test('schema evolution validates existing rows, restores a failed migration, retains a recovery point on success', async (t) => {
  const x = platform()
  t.after(x.close)
  const id = x.install({ capabilities: { required: ['data.migrate'], optional: [] } })
  const { request } = x.view(id)
  await request('data.define', { collection, ...spec })
  await request('data.import', { collection, rows: [{ value: initial }] })
  const migration = {
    collection,
    from: 1,
    version: 2,
    schema: obj({ total: n, tag: label, currency: label }),
    rename: { amount: 'total', category: 'tag' },
    drop: ['date'],
  }
  const pending = request('data.migrate', migration)
  await x.respond('once')
  await assert.rejects(pending, { code: 'INVALID' })
  assert.equal((await request('data.query', { collection })).rows[0].value.amount, 125)
  const retry = request('data.migrate', { ...migration, defaults: { currency: 'DKK' } })
  await x.respond('once')
  assert.equal(await retry, 1)
  assert.deepEqual((await request('data.query', { collection })).rows[0].value, {
    total: 125,
    tag: 'Transport',
    currency: 'DKK',
  })
  assert.equal((await request('data.backups')).length, 1)
})
