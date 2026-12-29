import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectSource } from '../src/core/semantic'
import { starter } from '../src/shared/project'
import { catalogueContext, developmentRules, lookupRequest } from '../src/core/prompt'
import { resolve } from 'node:path'
const inspect = (text: string, required: string[] = []) =>
  inspectSource({
    ...starter,
    manifest: { ...starter.manifest, capabilities: { required, optional: [] } },
    tsx: text + '\nfunction App(){return <h1>Test</h1>}',
  })
test('real TypeScript, React, SDK signatures, declaration, identity and typed recovery checks', async () => {
  const good = await inspect(
    'async function count(){ const value=await lab.data.get<number>("number");return (value??0)+1 }',
  )
  assert.deepEqual(good.errors, [])
  assert.deepEqual(good.uses, ['data.get'])
  for (const [text, match, required] of [
    ['lab.magic.makeItSo()', /does not exist/, []],
    ['lab.data.set(34,false)', /not assignable/, []],
    ['const n:number=lab.data.get("key")', /not assignable/, []],
    ['const bad=<UI.Gauge value="ten"/>', /not assignable/, []],
    ['const x = lab.capabilities.describe("sms.fabricated")', /Unknown capability/, []],
    ['const {show}=lab.notifications; show({title:"Hi",body:"!"})', /Add notifications.show/, []],
    ['lab.notifications.show({title:"",body:""})', /title/, ['notifications.show']],
    [
      'lab.automations.schedule({name:"x",trigger:{type:"manual"},steps:[{id:"s",capability:"files.pick"}]})',
      /background/,
      ['automations.schedule'],
    ],
    ['fetch("https://example.org")', /Use the Lab SDK/, []],
    ['// @ts-ignore\nlab.hack()', /Remove type suppressions/, []],
    ['lab.connections.list("not.real")', /Unknown capability/, []],
  ] as const) {
    const r = await inspect(text, [...required])
    assert.match(r.errors.join(' '), match, text + ': ' + r.errors.join(' '))
  }
  const unhandled = await inspect('lab.notifications.show({title:"Hi",body:"!"})', [
    'notifications.show',
  ])
  assert.equal(unhandled.errors.length, 0)
  assert.ok(unhandled.warnings.length)
  const handled = await inspect(
    'lab.notifications.show({title:"Hi",body:"!"}).catch(e=>console.log(e.recovery))',
    ['notifications.show'],
  )
  assert.equal(handled.warnings.length, 0)
})
test('reference is selected from contracts, excludes sensitive state, permits one additional documentation request', () => {
  const state = {
    id: 'ai.usage.read',
    blocked: false,
    available: true,
    account: 'DO_NOT_LEAK',
    choices: [{ label: 'FAKE_ACCOUNT_X' }],
  }
  const a = catalogueContext(resolve('dist'), 'Track my quota with charts', starter, [state])
  assert.ok(a.selected.includes(state.id))
  assert.match(a.reference, /lab\.ai\.usage\.current/)
  assert.doesNotMatch(a.reference, /DO_NOT_LEAK|FAKE_ACCOUNT_X|lab\.jobs|lab\.usage\.codex|lab\.mcp/i)
  const b = catalogueContext(resolve('dist'), 'Write a grocery list', starter, [state])
  assert.ok(!b.selected.includes(state.id))
  assert.ok(!developmentRules(b.reference, false, false).includes('<<<reference>>>'))
  const extra = lookupRequest('<<<reference>>>\ndocuments.extract, notifications.show\n<<<end>>>')
  assert.deepEqual(extra, ['documents.extract', 'notifications.show'])
  const c = catalogueContext(resolve('dist'), 'Write a grocery list', starter, [state], extra)
  assert.ok(c.selected.includes('documents.extract'))
})

test('programmable service brief retrieves the host-managed manifest and SDK operations', () => {
  const s = catalogueContext(
    resolve('dist'),
    'Build a dashboard that receives tool execution events from Codex, stores them locally, displays daily activity and exposes a query allowing another agent to retrieve a development summary.',
    starter,
  )
  for (const op of ['query', 'history', 'inspect', 'configure'])
    assert.ok(s.selected.includes('gateway.' + op))
  assert.match(s.reference, /manifest\.gateway/)
  assert.match(s.reference, /"preset":"development"/)
  assert.match(s.reference, /findBy/)
  const lookup = catalogueContext(resolve('dist'), 'add a release notes panel', starter, [], ['gateway'])
  assert.match(lookup.reference, /gateway\.consume/)
})
