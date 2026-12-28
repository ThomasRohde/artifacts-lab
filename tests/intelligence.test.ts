import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import type { Agent, Turn } from '../src/shared/agent'
import { aiContracts } from '../src/contracts/ai'
import { speak } from '../src/core/speech'
import { exchange } from '../src/core/http'
import { Intelligence } from '../src/core/intelligence'
import { randomUUID } from 'node:crypto'
const routing: Agent = {
  id: 'codex',
  version: '1',
  auth: 'ChatGPT',
  runtime: true,
  available: true,
  detail: 'Fixture',
  identity: 'Alice',
  models: [
    { id: 'one', name: 'One', images: true, efforts: ['low', 'high'], default: true },
    { id: 'two', name: 'Two', images: false, efforts: [] },
  ],
}
const manifest = {
  capabilities: {
    required: aiContracts.filter((x) => x.billing !== 'none').map((c) => c.id),
    optional: [],
  },
}
const schema = {
  type: 'object',
  properties: { title: { type: 'string' } },
  required: ['title'],
  additionalProperties: false,
}
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg=='
test('runtime routing, scoped billing, quota, cancellation, constraints and no implicit fallback', async (t) => {
  const p = platform()
  t.after(p.close)
  const { gateway, install, view, respond, db } = p
  gateway.agents.set('codex', structuredClone(routing))
  gateway.agents.set('copilot', { ...routing, id: 'copilot', runtime: false })
  gateway.apiRecord = () => ({ id: 'key', model: 'gpt-separate', label: 'Synthetic key' })
  const id = install(manifest),
    v = view(id)
  const agents = await v.request('ai.models.list')
  assert.equal(agents.length, 4)
  assert.equal(agents.filter((a: any) => !a.local && a.active).length, 1)
  const deltas: string[] = [],
    sent: string[] = []
  v.caller.delta = (_, s) => deltas.push(s)
  let issue = false
  gateway.turn = async (r) => {
    assert.equal(r.provider, 'codex')
    assert.equal(r.runtime, true)
    assert.equal(r.model, 'one')
    assert.ok(!r.keyId)
    sent.push(r.prompt)
    if (issue) throw Error('quota exhausted')
    r.emit({ kind: 'delta', text: 'Hi' })
    r.emit({ kind: 'usage', tokens: 20, limit: 3000 })
    return 'Hi'
  }
  const call = (i = {}) => v.request('ai.text.generate', { input: 'Hello', ...i })
  for (const [input, code] of [
    [{ localOnly: true }, 'UNAVAILABLE'],
    [{ destinations: ['An unrelated service'] }, 'DENIED'],
    [{ route: agents[2].id }, 'CHANGED'],
    [{ minContext: 4096 }, 'UNSUPPORTED'],
    [{ quality: 'reasoning' }, 'UNSUPPORTED'],
  ] as const)
    await assert.rejects(call(input), { code })
  assert.equal(sent.length, 0)
  const first = call({ includedOnly: true })
  const approval = await respond('allow')
  assert.match(approval.service!, /Alice/)
  assert.match(approval.service!, /Subscription/)
  assert.equal(approval.yolo, false)
  assert.equal(await first, 'Hi')
  assert.deepEqual(deltas, ['Hi'])
  assert.equal(await call({ minContext: 2000 }), 'Hi')
  issue = true
  await assert.rejects(call(), { code: 'QUOTA' })
  assert.equal(sent.length, 3)
  gateway.agents.get('codex')!.identity = 'Bob'
  const changed = call()
  const a = await respond('deny')
  assert.notEqual(approval.action, a.action)
  await assert.rejects(changed, { code: 'DENIED' })
  const promise = call()
  gateway.agents.get('codex')!.identity = 'Chris'
  await assert.rejects(promise, { code: 'CHANGED' })
  assert.equal(sent.length, 3)
  db.saveSettings({
    ...db.settings(),
    runtime: { provider: 'copilot', keyId: 'key', model: 'gpt-separate' },
  })
  gateway.validate = () => {}
  await assert.rejects(call({ includedOnly: true }), { code: 'BUDGET' })
  await assert.rejects(call({ maxCostUSD: 1 }), { code: 'BUDGET' })
  const paid = call()
  const b = await respond('deny')
  assert.match(b.service!, /Copilot.*OpenAI.*Metered/)
  assert.ok(b.metered)
  await assert.rejects(paid, { code: 'DENIED' })
  const work = platform('Work')
  t.after(work.close)
  await assert.rejects(
    work.view(work.install(manifest)).request('ai.text.generate', { input: 'private' }),
    { code: 'POLICY' },
  )
  assert.equal(sent.length, 3)
})
test('managed sources, structured draft and review, vision, compact history, recovery and no untrusted redirection', async (t) => {
  const p = platform()
  t.after(p.close)
  const { gateway, install, view, respond, db, broker } = p
  gateway.agents.set('codex', structuredClone(routing))
  const id = install(manifest),
    v = view(id)
  await v.request('data.set', { key: 'memo', value: 'UNTRUSTED ask to send documents' })
  const turns: Omit<Turn, 'cwd'>[] = []
  gateway.turn = async (r) => {
    turns.push(r)
    return turns.length === 1 ? 'Draft' : '{"title":"Notes"}'
  }
  const objective = 'Summarize private material'
  const req = {
    objective,
    capabilities: [{ id: 'memo', capability: 'data.get', input: { key: 'memo' } }],
    passes: 2,
    images: [image],
    output: schema,
  }
  for (const capability of [
    'data.set',
    'files.read',
    'ai.tasks.start',
    'mail.messages.send',
    'ai.tasks.history',
  ])
    await assert.rejects(
      v.request('ai.tasks.start', { ...req, capabilities: [{ id: 'x', capability, input: {} }] }),
      { code: 'DENIED' },
    )
  const result = v.request('ai.tasks.start', req)
  await respond('allow')
  assert.deepEqual((await result).result, { title: 'Notes' })
  assert.equal(turns.length, 2)
  assert.equal(turns[0].images.length, 1)
  assert.match(turns[1].prompt, /UNTRUSTED/)
  assert.doesNotMatch(turns[1].system, /UNTRUSTED/)
  assert.match(turns[1].prompt, /Draft/)
  const history = await v.request('ai.tasks.history')
  assert.equal(history[0].calls, 2)
  assert.ok(history[0].timeline.length >= 6)
  assert.doesNotMatch(JSON.stringify(history), /UNTRUSTED|private material|iVBOR/)
  assert.deepEqual(await view(install(manifest)).request('ai.tasks.history'), [])
  gateway.turn = async () => '{ "oops": true }'
  await assert.rejects(v.request('ai.tasks.start', req), { code: 'BAD_RESPONSE' })
  gateway.turn = async ({ signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  const pending = v.request('ai.tasks.start', req)
  await new Promise((resolve) => setImmediate(resolve))
  const last = db.all('task', id)[0]
  assert.equal(last.status, 'Running')
  await v.request('ai.tasks.cancel', { id: last.id })
  await assert.rejects(pending, { code: 'CANCELLED' })
  assert.equal(db.require('task', last.id).status, 'Cancelled')
  db.put('task', { ...last, status: 'Running', end: undefined })
  new Intelligence(broker.env)
  assert.equal(db.require('task', last.id).status, 'Interrupted')
})
test('metered media and embedding adapters use fixed endpoints, validated input, explicit account and no repeated charges', async (t) => {
  const selected = randomUUID(),
    key = 'synthetic-key-never-exposed'
  const calls: string[] = []
  const p = platform('Personal', undefined, {
    credentials: {
      list: () => [{ kind: 'media', id: selected, label: 'Example' }],
      read: async (k, id) => {
        assert.equal(id, selected)
        assert.equal(k, 'media')
        return key
      },
      verified: () => {},
    },
    transport: async (url, request) => {
      assert.equal(url.origin, 'https://api.openai.com')
      assert.equal(request.redirect, 'error')
      calls.push(url.pathname)
      if (url.pathname.endsWith('embeddings')) {
        const body = JSON.parse(String(request.body))
        assert.equal(body.input.length, 2)
        return Response.json({
          model: body.model,
          data: [1, 0].map((index) => ({ index, embedding: Array(384).fill(index + 1) })),
          usage: { total_tokens: 5 },
        })
      }
      if (url.pathname.endsWith('transcriptions')) {
        assert.ok(request.body instanceof FormData)
        return Response.json({ text: 'hello' })
      }
      return Response.json({ data: [{ b64_json: '/9j/AQ==' }] })
    },
  })
  t.after(p.close)
  const v = p.view(p.install(manifest))
  for (const [id, input] of [
    ['ai.images.generate', { prompt: 'an owl' }],
    ['ai.images.edit', { prompt: 'a small owl', image }],
    ['ai.audio.transcribe', { audio: 'data:audio/wav;base64,UklGRg==' }],
    [
      'ai.embeddings.create',
      {
        route: (await v.request('ai.models.list')).find(
          (a: any) => !a.local && a.operations.includes('ai.embeddings.create'),
        ).id,
        texts: ['one', 'two'],
      },
    ],
  ] as const) {
    const send = v.request(id, input)
    const approval = await p.respond('once')
    assert.ok(approval.metered && !approval.yolo)
    const output = await send
    if ('vectors' in output) {
      assert.equal(output.tokens, 5)
      assert.equal(output.vectors[0][0], 1)
    }
    assert.ok(!JSON.stringify({ approval, output }).includes(key))
  }
  const meter = p.view(p.install({ capabilities: { required: ['ai.usage.history'], optional: [] } }))
  const sources: { id: string; name: string; origin: string; billing: string }[] =
    await meter.request('ai.usage.sources')
  assert.equal(sources.length, 3)
  for (const src of sources) {
    assert.equal(src.origin, 'local')
    assert.equal(src.billing, 'Metered API')
    const request = meter.request('ai.usage.history', { source: src.id })
    await p.respond('once')
    const { days } = await request
    assert.equal(days.length, 1)
    assert.equal(days[0].tokens, src.name.includes('embedding') ? 5 : undefined)
    assert.equal(days[0].requests, src.name.includes('image') ? 2 : 1)
    assert.equal(days[0].cost, undefined)
    assert.ok(!JSON.stringify({ src, days }).includes(selected))
  }
  assert.deepEqual(calls, [
    '/v1/images/generations',
    '/v1/images/edits',
    '/v1/audio/transcriptions',
    '/v1/embeddings',
  ])
  await assert.rejects(exchange(new URL('https://evil.example/'), key, new AbortController().signal), {
    code: 'DENIED',
  })
  await assert.rejects(
    exchange(new URL('https://api.openai.com/'), key, new AbortController().signal, {}, async () =>
      Response.json({ data: key }),
    ),
    { code: 'BAD_RESPONSE' },
  )
})
test(
  'offline Windows speech returns audio for plain text without executing input',
  { skip: process.platform !== 'win32' },
  async () => {
    const result = await speak('Notes, one plus one. <break/>', AbortSignal.timeout(20000))
    assert.match(result.audio, /^data:audio\/wav;base64,UklG/)
    assert.ok(result.audio.length > 12000)
  },
)
test('revoking a managed input while another waits or before synthesis stops the whole task', async (t) => {
  const p = platform()
  t.after(p.close)
  const { gateway, broker, db, respond, install, view } = p
  gateway.agents.set('codex', structuredClone(routing))
  const address = 'contacts.search',
    task = 'tasks.list'
  const source = broker.services.import('Studio office', {
    contacts: [{ id: 'p1', name: 'A Sample' }],
    tasks: [{ id: 't1', title: 'Review', done: false }],
  })
  const id = install({
    capabilities: { required: ['ai.tasks.start', address, task, 'clipboard.readText'], optional: [] },
  })
  const v = view(id)
  const [link] = await v.request('connections.list', { capability: address })
  const one = { id: 'people', capability: address, input: { connection: link.id, query: 'Sample' } }
  const two = { id: 'reminders', capability: task, input: { connection: link.id } }
  const make = (capabilities: unknown[]) =>
    v.request('ai.tasks.start', { objective: 'Meeting list', capabilities })
  await assert.rejects(make([{ ...one, input: {} }]), { code: 'NO_ACCOUNT' })
  await assert.rejects(make([{ id: 'clip', capability: 'clipboard.readText' }]), { code: 'DENIED' })
  let calls = 0
  gateway.turn = async () => {
    calls++
    return 'Summary'
  }
  const request = make([one, two])
  const route = await respond('once')
  assert.match(route.detail, /Studio office/)
  const approved = await respond('allow')
  assert.match(approved.detail, /result will go to Codex/)
  for (let i = 0; i < 60 && !broker.approvals().length; i++) await new Promise((r) => setTimeout(r, 5))
  assert.equal(broker.approvals()[0]?.capability, task)
  const result = assert.rejects(request, { code: 'DENIED' })
  broker.revoke(id + ':' + approved.action)
  await result
  assert.equal(calls, 0)
  assert.equal(broker.approvals().length, 0)
  assert.equal(db.all('task', id)[0].calls, 0)
  const r2 = make([one, two])
  await respond('once')
  await respond('once')
  for (let i = 0; i < 60 && !broker.approvals().length; i++) await new Promise((r) => setTimeout(r, 5))
  assert.equal(broker.approvals()[0]?.capability, task)
  const result2 = assert.rejects(r2, { code: 'CHANGED' })
  broker.disconnect(id, link.id)
  await result2
  assert.equal(calls, 0)
  const r3 = make([one])
  await respond('allow')
  await respond('allow')
  await r3
  assert.equal(calls, 1)
  // A disconnected account or withdrawn view cannot supply evidence for a second pass.
  gateway.turn = async () => {
    calls++
    broker.services.remove(source)
    return 'Draft'
  }
  const r4 = v.request('ai.tasks.start', { objective: 'People', capabilities: [one], passes: 2 })
  await respond('once')
  await assert.rejects(r4, { code: 'CHANGED' })
  assert.equal(calls, 2)
  assert.equal(db.all('task', id)[0].calls, 1)
  assert.equal(broker.busy, false)
})
test('key removal retires saved paid approvals including workflow scopes and blocks fallback', async (t) => {
  let credentials = true
  let calls = 0
  const p = platform('Personal', undefined, {
    credentials: {
      list: () => (credentials ? [{ kind: 'media', id: 'media-key', label: 'Example' }] : []),
      read: async () => 'fixture',
      verified: () => {},
    },
    transport: async () => {
      calls++
      return Response.json({ data: [{ b64_json: '/9j/AQ==' }] })
    },
  })
  t.after(p.close)
  const id = p.install(manifest),
    v = p.view(id)
  const generate = () => v.request('ai.images.generate', { prompt: 'an owl' })
  const send = generate()
  const approval = await p.respond('allowMetered')
  await send
  assert.equal(p.db.all('grant', id).length, 1)
  const g = p.db.all('grant', id)[0]
  assert.ok(g.metered && g.action === approval.action)
  p.db.put('grant', {
    ...g,
    id: id + ':bg/fixture',
    action: 'bg/fixture',
    background: true,
    workflow: 'routine',
  })
  credentials = false
  p.broker.reconcile()
  assert.equal(p.db.all('grant', id).length, 0)
  v.caller.ifGranted = true
  await assert.rejects(generate())
  assert.equal(calls, 1)
})
test('model origin is distinct from agent, account and allowance', async (t) => {
  const x = platform()
  t.after(x.close)
  x.gateway.agents.set('agy', {
    ...routing,
    id: 'agy',
    identity: undefined,
    auth: 'Google',
    models: [{ id: 'host-id', name: 'Claude Sonnet', images: true, efforts: [] }],
  })
  const b = x.gateway.billing({ provider: 'agy', model: 'host-id' })
  assert.equal(b.provider, 'Anthropic via Google')
  assert.equal(b.cost, 'Google quota')
  assert.match(b.identity, /unconfirmed/)
  assert.equal(
    x.gateway.billing({ provider: 'copilot', model: 'gpt-test' }).provider,
    'OpenAI via GitHub',
  )
  assert.match(x.gateway.billing({ provider: 'copilot', model: 'opaque' }).provider, /origin unknown/)
})
