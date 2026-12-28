import test from 'node:test'
import assert from 'node:assert/strict'
import { embedLocal, verifyModel } from '../src/core/local-embeddings'
import { platform } from './platform'
test('verified offline model embeds related English text without lexical matches and supports cancellation', async () => {
  const batch = await embedLocal(
    [
      'How much money do I owe?',
      'The outstanding invoice balance totals 750 euros.',
      'The racing car finished the final lap.',
      'Wild birds migrate to warmer forests.',
      'Automobile competition',
      'habitats for feathered wildlife',
    ],
    new AbortController().signal,
  )
  const scores = (index: number) =>
    batch.vectors.slice(1, 4).map((v) => v.reduce((n, x, i) => n + x * batch.vectors[index][i], 0))
  assert.deepEqual(
    [0, 4, 5].map((i) => scores(i).indexOf(Math.max(...scores(i)))),
    [0, 1, 2],
  )
  assert.ok(batch.vectors.every((v) => v.length === 256 && Math.abs(Math.hypot(...v) - 1) < 1e-6))
  assert.throws(() => verifyModel(Buffer.alloc(100)), { code: 'UNAVAILABLE' })
  await assert.rejects(embedLocal(['English'], AbortSignal.abort()), { name: 'AbortError' })
  await assert.rejects(embedLocal(['    '], new AbortController().signal), { code: 'INVALID' })
})
test('embeddings default to the local model on Personal even with a key, work offline, and never retry with an external route', async (t) => {
  const p = platform('Personal', undefined, {
    credentials: {
      list: () => [{ kind: 'media', id: 'synthetic', label: 'Example' }],
      read: async () => {
        throw Error('Never use a stored key implicitly')
      },
      verified: () => {},
    },
    transport: async () => {
      throw Error('No external access allowed')
    },
  })
  t.after(p.close)
  const v = p.view(p.install({ capabilities: { required: ['ai.embeddings.create'], optional: [] } }))
  const id = 'ai.embeddings.create'
  const call = v.request(id, { texts: ['A medical appointment'], maxCostUSD: 0, localOnly: true })
  const approval = await p.respond()
  assert.ok(!approval.metered && !approval.yolo)
  const r = await call
  assert.equal(r.vectors[0].length, 256)
  const local = (await v.request('ai.models.list')).find((a: any) => a.local)
  assert.equal(local.verified, true)
  assert.equal(local.provider, 'This PC')
  const remote = (await v.request('ai.models.list')).find(
    (a: any) => !a.local && a.operations.includes(id),
  )
  assert.ok(remote)
  await assert.rejects(v.request(id, { route: remote.id, texts: ['No transfer'], localOnly: true }), {
    code: 'UNAVAILABLE',
  })
  await assert.rejects(v.request(id, { route: 'missing', texts: ['A new promise'] }), {
    code: 'CHANGED',
  })
  await assert.rejects(v.request(id, { destinations: ['Example'], texts: ['An example'] }), {
    code: 'DENIED',
  })
  p.db.policy.externalAI = false
  const other = await v.request(id, { texts: ['Doctor visit'] })
  assert.equal(other.space, r.space)
})
