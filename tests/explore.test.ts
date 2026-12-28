import test from 'node:test'
import assert from 'node:assert/strict'
import { platform } from './platform'
import { Explorer } from '../src/core/explore'
import { components } from '../src/contracts/components'
import { catalogue, contracts } from '../src/contracts/catalog'
import { scenarios } from '../src/contracts/basics'
import { exampleResult, scenarioError, exampleValue } from '../src/core/simulation'
import { validate } from '../src/contracts/schema'
import { canReadHere } from '../src/shared/explore'
test('all contract fixtures support every named scenario, validate and never call providers', async (t) => {
  const x = platform()
  t.after(x.close)
  const explorer = new Explorer(x.broker)
  for (const c of contracts) {
    for (const scenario of scenarios) {
      if (!scenarioError(scenario)) validate(c.output, exampleResult(c.id, scenario, c.example), c.id)
      else assert.throws(() => exampleResult(c.id, scenario), { code: scenarioError(scenario) })
    }
    assert.equal(
      (
        await explorer.run(
          { key: 'a', id: c.id, input: c.example, scenario: 'Connected', live: false },
          () => true,
        )
      ).live,
      false,
    )
    if (!canReadHere(c.id))
      assert.equal(
        (
          await explorer.run(
            { key: 'b', id: c.id, input: c.example, scenario: 'Connected', live: true },
            () => true,
          )
        ).code,
        'DENIED',
      )
  }
  assert.equal(x.db.all('activity').length, 0)
  assert.equal(components.length, 47)
  const trial = explorer.run(
    { id: 'ai.usage.read', input: { source: 'x' }, key: 'slow', scenario: 'Slow response', live: false },
    () => true,
  )
  explorer.cancel('slow')
  assert.equal((await trial).code, 'CANCELLED')
  assert.throws(() => exampleValue({ type: 'array', minItems: 500000000, items: { type: 'string' } }))
  const ids = ['calendar.events.read', 'tasks.list']
  const id = explorer.draft(ids)
  assert.equal(x.db.require('project', id).queue.length, 0)
  assert.ok(ids.every((i) => x.db.require('project', id).input.text.includes(i)))
  assert.throws(() => explorer.draft(['unknown.thing']))
})
test('Explorer real calls are one-off confirmed reads and respect policy. Simulation never implies a live grant.', async (t) => {
  const x = platform()
  t.after(x.close)
  const ex = new Explorer(x.broker)
  const id = 'system.resources.read',
    d = catalogue.get(id)!
  const input = { id, input: d.example, key: 'one', scenario: 'Connected', live: true }
  await x.mcp.start()
  assert.equal((await ex.run(input, () => false)).code, 'DENIED')
  const request = ex.run(input, () => true)
  const a = await x.respond('once')
  assert.ok(a.onceOnly && a.preview && !a.yolo)
  const r = await request
  assert.equal(r.code, undefined, r.error)
  assert.ok((r.value as any).cores > 0)
  assert.equal(x.db.all('grant').length, 0)
  const deny = ex.run(input, () => true)
  await x.respond('deny')
  assert.equal((await deny).code, 'DENIED')
  x.policy.device = false
  assert.equal((await ex.run(input, () => true)).code, 'POLICY')
})
test('setting a scenario only affects this preview and a reset cannot transfer grants', async (t) => {
  const x = platform()
  t.after(x.close)
  const id = x.install({
    capabilities: { required: ['ai.usage.read'], optional: ['connections.connect'] },
  })
  const p = x.view(id, 'preview')
  for (const mode of [
    'Sign-in expired',
    'Quota exhausted',
    'Policy blocked',
    'Permission denied',
    'Offline',
    'Invalid response',
    'Interrupted workflow',
  ]) {
    x.broker.setScenario(id, mode)
    assert.equal(await p.request('testing.scenario'), mode)
    await assert.rejects(p.request('ai.usage.read', { source: 'example' }), {
      code: scenarioError(mode),
    })
  }
  x.broker.setScenario(id, 'Multiple accounts')
  assert.equal((await p.request('connections.list', { capability: 'ai.usage.read' })).length, 2)
  assert.equal((await p.request('ai.usage.sources')).length, 2)
  assert.equal(await x.view(id).request('testing.scenario'), null)
  assert.equal((await x.view(id).request('ai.usage.sources')).length, 0)
  assert.equal(x.broker.approvals().length, 0)
})
