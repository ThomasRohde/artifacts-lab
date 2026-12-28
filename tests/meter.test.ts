import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { claudeReading } from '../src/agents/claude'
import { initMetrics, recordTurn, observedDays, meterKey } from '../src/core/meter'

test('complete client estimates stay separate from actual bills and incomplete days have no projected total', async (t) => {
  const x = platform()
  t.after(x.close)
  const s = { provider: 'claude' as const, identity: 'signed' }
  const usage = {
    input_tokens: 10,
    output_tokens: 8,
    cache_read_input_tokens: 100,
    cache_creation_input_tokens: 0,
  }
  const reading = claudeReading(usage, 0.01124)
  assert.equal(reading?.tokens, 118)
  assert.equal(claudeReading({ ...usage, input_tokens: undefined }, 0.1), undefined)
  assert.equal(claudeReading(usage, Number.NaN)?.estimatedCostUSD, undefined)
  recordTurn(x.db, s, reading)
  recordTurn(x.db, s, reading)
  x.gateway.agents.set('claude', {
    id: 'claude',
    auth: 'signed in',
    identity: 'signed',
    version: '1',
    available: true,
    detail: '',
    runtime: false,
    models: [],
  })
  const v = x.view(x.install({ capabilities: { required: ['ai.usage.history'], optional: [] } }))
  const source = (await v.request('ai.usage.sources')).find(
    (a: { origin: string }) => a.origin === 'local',
  )
  const history = () => v.request('ai.usage.history', { source: source.id })
  const request = history()
  await x.respond()
  const day = (await request).days[0]
  assert.equal(day.requests, 2)
  assert.equal(day.tokens, 236)
  assert.equal(day.estimatedCostUSD, 0.02248)
  assert.equal(day.cost, undefined)
  recordTurn(x.db, s)
  const incomplete = (await history()).days[0]
  assert.equal(incomplete.requests, 3)
  assert.equal(incomplete.tokens, undefined)
  assert.equal(incomplete.estimatedCostUSD, undefined)
})

test('BYOK activity requires the same key and works independently of a native CLI login', async (t) => {
  const x = platform()
  t.after(x.close)
  const key = { id: 'fixture-account-api', model: 'test', label: 'Studio' }
  x.gateway.apiRecord = () => key
  x.gateway.observe?.({ provider: 'copilot', keyId: key.id }, { kind: 'usage', tokens: 114 })
  const v = x.view(x.install({ capabilities: { required: ['ai.usage.history'], optional: [] } }))
  const [src] = await v.request('ai.usage.sources')
  assert.equal(src.origin, 'local')
  assert.equal(src.billing, 'Metered API')
  assert.ok(!JSON.stringify(src).includes(key.id))
  const result = v.request('ai.usage.history', { source: src.id })
  await x.respond()
  assert.equal((await result).days[0].tokens, 114)
  key.id = 'different'
  x.broker.refreshConnections()
  assert.deepEqual(await v.request('ai.usage.sources'), [])
  await assert.rejects(v.request('ai.usage.history', { source: src.id }), { code: 'CHANGED' })
  assert.equal(x.db.all('grant').length, 0)
})

test('an earlier 2.0 database keeps its observed totals through the meter change', async (t) => {
  const x = platform()
  t.after(x.close)
  const a = { provider: 'codex' as const, identity: 'Test' }
  x.db.db.exec(
    'DROP TABLE ai_meter; CREATE TABLE ai_meter(account TEXT NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL, tokens INTEGER, reports INTEGER NOT NULL, PRIMARY KEY(account,day))',
  )
  x.db.db.prepare("INSERT INTO ai_meter VALUES(?,date('now'),1,12,1)").run(meterKey(a))
  initMetrics(x.db)
  initMetrics(x.db)
  recordTurn(x.db, a, { kind: 'usage', tokens: 10 })
  const [day] = observedDays(x.db, meterKey(a), '2020-01-01')
  assert.equal(day.tokens, 22)
  assert.equal(day.estimatedCostUSD, undefined)
})
