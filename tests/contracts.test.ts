import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { catalogue, contracts, declaration } from '../src/contracts/catalog'
import { validate, safeJSON, checkSchema } from '../src/contracts/schema'
import { declared } from '../src/contracts/manifest'
import { exampleResult } from '../src/core/simulation'
import { starter } from '../src/shared/project'
import { validateManifest } from '../src/core/manifest'
import { antigravityWindows, copilotWindows } from '../src/core/usage'
import { recordTurn } from '../src/core/meter'

test('all registered paths have reviewed host implementations, validated examples and safe simulation', async (t) => {
  const x = platform()
  t.after(x.close)
  const m = starter.manifest
  assert.equal(contracts.length, catalogue.size)
  for (const d of contracts) {
    assert.notEqual(x.broker.inspect(m, 'example', d).reason, 'UNSUPPORTED', d.id)
    validate(d.input, d.example, d.id)
    validate(d.output, exampleResult(d.id, 'Connected'), d.id)
  }
  assert.doesNotMatch(declaration(), /mcp|codexActivity|lab-device|account_rate/)
  assert.throws(() => validateManifest({ ...m, sdkVersion: undefined }), { code: 'VERSION' })
  assert.throws(
    () => validateManifest({ ...m, capabilities: { required: ['unknown.action'], optional: [] } }),
    { code: 'UNSUPPORTED' },
  )
  assert.throws(
    () =>
      validateManifest({
        ...m,
        capabilities: { required: [{ id: 'ai.usage.read', version: 2 }], optional: [] },
      }),
    { code: 'VERSION' },
  )
  assert.equal(declared(m, catalogue.get('ai.usage.read')!), false)
  for (const bad of [{ a: NaN }, JSON.parse('{"__proto__":{}}'), new Date(), { a: () => 1 }])
    assert.throws(() => safeJSON(bad))
  assert.throws(() => checkSchema({ type: 'string', pattern: 'abc' }))
  assert.throws(() => checkSchema({ type: 'string', minLength: 7, maxLength: 4 }))
  assert.throws(() => checkSchema({ type: 'integer', minimum: 4, enum: [2, 4] }))
  assert.throws(() => checkSchema({ type: 'array', minItems: 7, maxItems: 4 }))
  assert.throws(() => checkSchema({ $ref: 'https://example.org' }))
})
test('untrusted callers have no raw tools, unsupported methods or inherited preview access', async (t) => {
  const x = platform()
  t.after(x.close)
  const app = x.install(),
    v = x.view(app)
  await assert.rejects(x.broker.call(v.caller, 'tool', ['lab-device', 'vitals', {}]), {
    code: 'INVALID',
  })
  await assert.rejects(v.request('system.resources.read'), { code: 'DENIED' })
  await assert.rejects(v.request('app.info', { extra: 1 }), { code: 'INVALID' })
  await assert.rejects(v.request('app.unknown'), { code: 'UNSUPPORTED' })
  await v.request('settings.set', { key: 'mode', value: 'dark' })
  x.db.ensurePreview(app)
  const p = x.view(app, 'preview')
  assert.equal(await p.request('settings.get', { key: 'mode' }), null)
  const [src] = await p.request('ai.usage.sources')
  assert.equal(src.account, 'Example account')
  assert.deepEqual(await v.request('ai.usage.sources'), [])
  await assert.rejects(p.request('ai.usage.read', { source: src.id }), { code: 'DENIED' })
})
test('source, app, history, account and policy bind grants separately. Revoke stops an in-flight provider read.', async (t) => {
  const x = platform()
  t.after(x.close)
  const features = { capabilities: { required: ['ai.usage.read'], optional: ['ai.usage.history'] } }
  const app = x.install(features),
    v = x.view(app),
    other = x.view(x.install(features))
  const agent = {
    id: 'codex' as const,
    auth: 'Signed in',
    version: '9',
    available: true,
    detail: '',
    models: [],
    runtime: true,
    identity: 'A',
  }
  x.gateway.agents.set('codex', agent)
  x.gateway.readAllowance = async () => ({
    binding: 'A',
    value: { windows: [{ windowDurationMins: 300, usedPercent: 7, resetsAt: 1923000000 }] },
  })
  const [source] = await v.request('ai.usage.sources')
  const input = { source: source.id }
  await assert.rejects(other.request('ai.usage.read', input), { code: 'CHANGED' })
  const result = v.request('ai.usage.read', input)
  const g = await x.respond()
  assert.equal((await result).windows[0].percent, 7)
  assert.ok(x.broker.allowed(app, g.action))
  const history = v.request('ai.usage.history', input)
  await x.respond('deny')
  await assert.rejects(history, { code: 'DENIED' })
  agent.identity = 'B'
  await assert.rejects(v.request('ai.usage.read', input), { code: 'CHANGED' })
  const [changed] = await v.request('ai.usage.sources')
  assert.notEqual(source.id, changed.id)
  const fresh = v.request('ai.usage.read', { source: changed.id })
  await x.respond('deny')
  await assert.rejects(fresh, { code: 'DENIED' })
  agent.identity = 'A'
  await new Promise((resolve) => setTimeout(resolve, 1810))
  let started!: () => void, finish!: () => void
  const called = new Promise<void>((r) => (started = r))
  const wait = new Promise<void>((r) => (finish = r))
  x.gateway.readAllowance = async () => {
    started()
    await wait
    return { binding: 'A', value: { windows: [] } }
  }
  const second = v.request('ai.usage.read', input)
  await called
  x.broker.revoke(app + ':' + g.action)
  finish()
  await assert.rejects(second, { code: 'DENIED' })
  x.policy.codexUsage = false
  await assert.rejects(v.request('ai.usage.read', input), { code: 'CHANGED' })
  assert.equal(x.db.all('grant').length, 0)
})
test('multiple windows, missing values, reset omissions and local token coverage', async (t) => {
  assert.equal(
    copilotWindows({ chat: { remainingPercentage: 22, tokenBasedBilling: true, usedRequests: 100 } })[0]
      .used,
    undefined,
  )
  assert.deepEqual(copilotWindows({ bad: { remainingPercentage: NaN } }), [])
  const w = antigravityWindows(
    'A\tFive Hour Limit Remaining\t0%\t\nA\tWeekly Limit Remaining\t72%\t2027-01-03T08:00:00Z',
  )
  assert.equal(w[0].resetsAt, undefined)
  assert.equal(w[0].percent, 100)
  assert.equal(w[1].percent, 28)
  const x = platform()
  t.after(x.close)
  const agent = {
    id: 'claude' as const,
    auth: 'Signed in',
    version: '9',
    available: true,
    detail: '',
    models: [],
    runtime: false,
    identity: 'B',
  }
  x.gateway.agents.set('claude', agent)
  const route = { provider: agent.id, identity: agent.identity }
  recordTurn(x.db, route, { kind: 'usage', tokens: 12 })
  recordTurn(x.db, route)
  const view = x.view(x.install({ capabilities: { required: ['ai.usage.history'], optional: [] } }))
  const src = (await view.request('ai.usage.sources')).find((s: any) => s.origin === 'local')
  const read = view.request('ai.usage.history', { source: src.id })
  await x.respond('once')
  const [today] = (await read).days
  assert.equal(today.requests, 2)
  assert.equal('tokens' in today, false)
})
test('profile, cancellation and scoped approval enforcement for actual device resources', async (t) => {
  const x = platform(),
    work = platform('Work')
  t.after(x.close)
  t.after(work.close)
  await x.mcp.start()
  const spec = { capabilities: { required: ['system.resources.read'], optional: [] } }
  const w = work.view(work.install(spec))
  await assert.rejects(w.request('system.resources.read'), { code: 'POLICY' })
  const app = x.install(spec),
    v = x.view(app)
  const reading = v.request('system.resources.read')
  await x.respond('allow')
  assert.ok((await reading).cores >= 1)
  const p = x.view(app, 'preview')
  assert.equal((await p.request('system.resources.read')).loadPercent, 26)
  x.broker.reviewNative(p.caller, true)
  const live = p.request('system.resources.read')
  const a = await x.respond('deny')
  assert.ok(a.onceOnly)
  await assert.rejects(live, { code: 'DENIED' })
  const req = v.request('system.resources.read')
  v.abort.abort()
  await assert.rejects(req, { code: 'CANCELLED' })
})

test('restoring an ordinary window cannot authorize pinning it or taking over the screen', async (t) => {
  const calls: unknown[] = []
  const x = platform('Personal', undefined, {
    native: async (_, method, args) => {
      assert.equal(method, 'window.set')
      calls.push(args[0])
      return null
    },
  })
  t.after(x.close)
  const app = x.install({ capabilities: { required: ['window.set'], optional: [] } })
  x.db.put('project', { ...x.db.require('project', app), access: 'everyday' })
  const v = x.view(app)
  const plain = { alwaysOnTop: false, fullscreen: false }
  const pin = { alwaysOnTop: true, fullscreen: false }
  const full = { alwaysOnTop: false, fullscreen: true }
  await v.request('window.set', plain, 2000)
  assert.equal(x.db.all('grant', app)[0].automatic, true)
  const pinning = v.request('window.set', pin)
  await x.respond('allow')
  await pinning
  const screen = v.request('window.set', full)
  await x.respond('deny')
  await assert.rejects(screen, { code: 'DENIED' })
  await v.request('window.set', pin, 2000)
  const both = v.request('window.set', { alwaysOnTop: true, fullscreen: true })
  await x.respond('deny')
  await assert.rejects(both, { code: 'DENIED' })
  assert.deepEqual(calls, [plain, pin, pin])
})
