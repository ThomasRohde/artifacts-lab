import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { Gateway } from '../src/agents'
import { policyFor } from '../src/core/policy'
import { nativeMode, eligibleModel, includedUsage } from '../src/agents/copilot'
import { developmentRoute, selectedModel, providers, describe, type Agent } from '../src/shared/agent'

test('Windows login stays in Personal and Copilot policy is enforced per named model', () => {
  const personal = policyFor('Personal', tmpdir())
  const work = policyFor(
    'Work',
    tmpdir(),
    JSON.stringify({ providers: ['copilot'], copilotLogin: 'example-work' }),
  )
  assert.equal(nativeMode(personal), 'coding-agent')
  assert.equal(nativeMode(work), 'empty')
  assert.equal(nativeMode({ ...work, copilotKeychain: true }), 'empty')
  assert.equal(nativeMode({ ...work, copilotKeychain: true, copilotPath: 'approved' }), 'coding-agent')
  const model = { id: 'model', provider: { kind: 'copilot' } }
  assert.ok(eligibleModel(model, personal))
  assert.ok(!eligibleModel(model, work))
  for (const p of [personal, work]) {
    assert.ok(eligibleModel({ ...model, policy: { state: 'enabled' } }, p))
    assert.ok(!eligibleModel({ ...model, policy: { state: 'disabled' } }, p))
    assert.ok(!eligibleModel({ ...model, id: 'auto', policy: { state: 'enabled' } }, p))
    assert.ok(
      !eligibleModel({ ...model, provider: { kind: 'custom' }, policy: { state: 'enabled' } }, p),
    )
  }
  const quota = {
    remainingPercentage: 1,
    hasQuota: false,
    usedRequests: 300,
    entitlementRequests: 300,
    resetDate: '2030-07-01T00:00:00Z',
    overageAllowedWithExhaustedQuota: false,
    isUnlimitedEntitlement: false,
  }
  assert.throws(
    () => includedUsage({ premium_interactions: quota }),
    /quota exhausted.*300 of 300 used.*Resets/,
  )
})
test('Studio, host routing and billing agree across all agents without changing runtime or reviving stale models', () => {
  const gateway = new Gateway(tmpdir())
  const settings = {
    preferred: 'claude' as const,
    developmentModels: { claude: 'haiku', copilot: 'code' },
    runtime: { provider: 'codex', model: 'runtime' },
  }
  const agents: Agent[] = providers.map((id) => ({
    id,
    version: 'test',
    auth: 'signed in',
    identity: 'test-' + id,
    detail: '',
    runtime: id === 'codex',
    available: true,
    models: [id + '-main', id === 'copilot' ? 'code' : id === 'claude' ? 'haiku' : 'other'].map(
      (m, i) => ({ name: m, id: m, default: i === 0, efforts: [], images: false }),
    ),
  }))
  for (const a of agents) gateway.agents.set(a.id, a)
  for (const provider of providers) {
    const route = developmentRoute(settings, provider, true)
    const expected = { codex: 'codex-main', claude: 'haiku', agy: 'agy-main', copilot: 'code' }[provider]
    assert.equal(gateway.route(route).model, expected)
    assert.equal(describe(route, agents).model, expected)
    assert.equal(route.review, true)
    assert.ok(!route.keyId && !route.effort && !route.identity)
  }
  assert.equal(developmentRoute(settings).model, 'haiku')
  assert.equal(settings.runtime.model, 'runtime')
  const old = developmentRoute({ ...settings, developmentModels: { claude: 'retired' } })
  assert.equal(selectedModel(gateway.agents.get('claude'), old.model), undefined)
  assert.throws(() => gateway.validate(old), /Model unavailable/)
})

test('Work API sessions require a reviewed model, current key and explicit Studio route', () => {
  const policy = policyFor(
    'Work',
    tmpdir(),
    JSON.stringify({ providers: ['copilot'], copilotLogin: 'example-work' }),
  )
  const key = { id: 'test-id', label: 'Work session key', model: 'gpt-test' }
  const gateway = new Gateway(tmpdir(), policy, {
    record: () => key,
    mark: () => {},
    token: async () => {
      throw Error('no credential needed')
    },
  })
  const request = { provider: 'copilot' as const, model: key.model, keyId: key.id }
  gateway.agents.set('copilot', {
    id: 'copilot',
    version: 'test',
    available: false,
    models: [],
    runtime: false,
    auth: 'Test',
    detail: '',
    issue: 'Quota exhausted',
  })
  assert.throws(() => gateway.validate(request), /blocked/)
  policy.studioApiModel = key.model
  policy.copilotPath = 'approved'
  assert.throws(() => gateway.validate({ provider: 'copilot' }), /Quota exhausted/)
  assert.equal(gateway.apiRecord(), undefined)
  assert.doesNotThrow(() => gateway.validate(request))
  assert.throws(() => gateway.validate(request, true), /blocked/)
  assert.throws(() => gateway.validate({ ...request, keyId: 'older-session' }), /changed/)
  assert.throws(() => gateway.validate({ ...request, model: 'other' }), /blocked/)
  assert.equal(gateway.billing(request).cost, 'Metered API')
})
