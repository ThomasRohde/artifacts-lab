import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Registry, dayMs } from '../src/core/registry'
import {
  checkExchange,
  exchangeFolder,
  policyFor,
  requireOption,
  requireProvider,
  requireTool,
} from '../src/core/policy'
import { platform } from './platform'
import { obj, str, count, bool } from '../src/contracts/schema'
import { Gateway } from '../src/agents'
import { copilotEnv, identity, includedUsage } from '../src/agents/copilot'
import { cleanEnv, redact } from '../src/agents/process'
import { starter } from '../src/shared/project'
import { archive, hashSource, unpack, compile } from '../src/core/build'
import { decode } from '../src/core/prompt'
function setup(t: TestContext) {
  // Windows runners can expose TEMP through an alias. Resolve only the test
  // parent so links inside a profile remain visible to the policy checks.
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'artifacts-lab-test-'))
  const policy = policyFor('Personal', dir)
  const db = new Registry(policy)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  function create() {
    const p = db.add('Demo', { provider: 'codex' })
    const b = bundle(0)
    db.publishDraft(p.id, b, 'Initial')
    db.release(p.id, b.hash)
    return p.id
  }
  return { dir, db, create }
}
function bundle(n: number, schema = 1) {
  const source = { ...starter, manifest: { ...starter.manifest, name: 'App ' + n, dataVersion: schema } }
  return { source, hash: hashSource(source), js: '/* fixture */' }
}
test('interrupted update leaves the last installed source and database intact', (t) => {
  const { db, create } = setup(t),
    id = create(),
    b = bundle(1)
  db.write(id, 'installed', 'note', 'one')
  db.publishDraft(id, b, 'Change')
  assert.throws(
    () =>
      db.release(id, b.hash, undefined, false, () => {
        throw Error('shortcuts failed')
      }),
    /shortcuts/,
  )
  assert.equal(db.require('project', id).installed?.hash, bundle(0).hash)
  assert.equal(db.read(id, 'installed', 'note'), 'one')
  assert.equal(db.all('version', id).filter((v) => v.kind === 'release').length, 0)
})
test('compatible rollback keeps new data, incompatible rollback needs confirmation and restores matching backup', (t) => {
  const { db, create } = setup(t),
    id = create()
  db.write(id, 'installed', 'note', 'old')
  db.publishDraft(id, bundle(1), 'Change')
  db.release(id, bundle(1).hash)
  const prev = db.all('version', id).find((v) => v.kind === 'release')!
  db.write(id, 'installed', 'note', 'latest')
  db.release(id, prev.hash, prev.id)
  assert.equal(db.read(id, 'installed', 'note'), 'latest')
  const next = bundle(2, 2)
  db.publishDraft(id, next, 'Schema')
  assert.throws(() => db.release(id, next.hash), /Storage versions/)
  db.release(id, next.hash, undefined, true)
  const match = db.all('version', id).find((v) => v.kind === 'release')!
  assert.equal(db.read(id, 'installed', 'note'), null)
  db.write(id, 'installed', 'note', 'incompatible')
  assert.throws(() => db.release(id, match.hash, match.id), /Storage versions/)
  assert.equal(db.read(id, 'installed', 'note'), 'incompatible')
  db.release(id, match.hash, match.id, true)
  assert.equal(db.read(id, 'installed', 'note'), 'latest')
})
test('preview isolated, seven-day expiry, 30-day releases and auto checkpoints, manual retention', (t) => {
  const { db, create } = setup(t),
    id = create()
  db.write(id, 'installed', 'a', 2)
  db.ensurePreview(id)
  assert.equal(db.read(id, 'preview', 'a'), null)
  db.write(id, 'preview', 'a', 3)
  assert.equal(db.read(id, 'installed', 'a'), 2)
  db.purge(Date.now() + 8 * dayMs)
  assert.equal(db.read(id, 'preview', 'a'), null)
  const keep = db.checkpoint(db.require('project', id), 'Hold', true)
  for (const i of [1, 2]) {
    db.publishDraft(id, bundle(i), 'Build')
    db.release(id, bundle(i).hash)
  }
  db.restoreDraft(id, keep.id)
  assert.equal(db.all('version', id).length, 7)
  db.purge(Date.now() + 31 * dayMs)
  assert.equal(db.all('version', id).length, 2)
  assert.equal(db.all('version', id).find((v) => v.kind === 'release')?.hash, bundle(1).hash)
  assert.ok(db.get('version', keep.id))
})
// Shared snapshot grants and revocation now live in composition.test.ts.
test('real in-memory device adapter, permission denial, preview one-shot, temporary YOLO and a paused background workflow', async (t) => {
  const x = platform()
  t.after(x.close)
  await x.mcp.start()
  const cap = 'system.resources.read',
    app = x.install({
      background: true,
      capabilities: { required: [cap, 'automations.schedule'], optional: [] },
    })
  const a = x.view(app),
    b = x.view(app, 'preview')
  const ask = a.request(cap)
  await x.respond('deny')
  await assert.rejects(ask, { code: 'DENIED' })
  x.broker.temporaryGrant(a.caller, true)
  assert.ok((await a.request(cap)).cores >= 1)
  x.broker.reviewNative(b.caller, true)
  const live = b.request(cap)
  assert.throws(() => x.broker.respond(x.broker.approvals()[0].id, 'allow'))
  await x.respond('once')
  assert.ok((await live).totalMB > 0)
  assert.equal(x.db.count('grant', app), 0)
  const req = a.request('automations.schedule', {
    name: 'Check load',
    trigger: { type: 'resume' },
    steps: [
      { id: 'check', capability: cap, input: {} },
      { id: 'save', capability: 'data.set', input: { key: 'stats', value: { $ref: 'check' } } },
    ],
  })
  const created = await x.respond()
  assert.ok(!created.yolo)
  const job = await req
  x.broker.tick('resume')
  x.broker.tick('resume')
  const approval = await x.respond()
  assert.ok(approval.background && !approval.yolo)
  a.abort.abort()
  assert.equal(x.broker.yolo().length, 0)
  await x.broker.flows.drain()
  assert.equal(x.db.activity.current(x.broker.approvals()).length, 0)
  assert.equal(x.db.all('execution', app).length, 1)
  assert.ok(x.db.read(app, 'installed', 'stats').cores > 0)
  x.broker.revoke(app + ':' + approval.action)
  assert.equal(x.db.require('flow', job.id).enabled, false)
})
test('work profile refuses ambient users, account mismatch, unapproved providers, tools and package sources', async (t) => {
  const { db, dir, create } = setup(t)
  const id = create(),
    p = db.require('project', id)
  p.queue.push({ id: '1', text: 'private', media: [] })
  db.put('project', p)
  const work = policyFor('Work', dir)
  const other = new Registry(work)
  try {
    assert.equal(other.all('project').length, 0)
    assert.equal(other.settings().preferred, 'copilot')
    assert.throws(() => other.require('project', id))
    for (const key of [
      'localPackages',
      'attachments',
      'sharing',
      'background',
      'yolo',
      'handover',
      'customMcp',
      'nativeFiles',
    ] as const)
      assert.throws(() => requireOption(work, key))
    assert.throws(() => requireTool(work, 'lab-device', 'vitals'))
    assert.throws(() => requireProvider(work, 'copilot'))
    const g = new Gateway(join(dir, 'work-agents'), work)
    assert.ok((await g.discover()).every((a) => a.auth === 'Disabled in this library' && !a.available))
    await assert.rejects(
      g.turn({
        provider: 'codex',
        prompt: 'private',
        images: [],
        system: 'test',
        signal: AbortSignal.timeout(100),
        emit: () => {},
      }),
      /disabled in this library\. No credentials were loaded/,
    )
    assert.equal(db.require('project', id).queue[0].text, 'private')
    const restricted = policyFor(
      'Work',
      dir,
      JSON.stringify({
        providers: ['copilot'],
        copilotLogin: 'example-work',
        tools: ['lab-device/vitals'],
      }),
    )
    assert.equal(
      identity({ login: 'example-work', authType: 'user', isAuthenticated: true }, restricted),
      'example-work@github.com',
    )
    for (const authType of ['env', 'gh-cli', 'api-key', 'token'])
      assert.throws(() =>
        identity({ login: 'example-work', authType, isAuthenticated: true }, restricted),
      )
    assert.throws(() =>
      identity({ login: 'personal', authType: 'user', isAuthenticated: true }, restricted),
    )
    assert.throws(() => requireProvider(restricted, 'copilot', true))
    assert.throws(() => requireProvider(restricted, 'claude'))
    requireTool(restricted, 'lab-device', 'vitals')
    assert.throws(() => requireTool(restricted, 'lab-device', 'write'))
    assert.equal(policyFor('Work', dir, '{broken').managed, false)
  } finally {
    other.close()
  }
})
test('provider environment redaction, invalid delivery, controlled transform and tampered package', async () => {
  assert.ok(Object.keys(cleanEnv()).every((k) => !/token|key|proxy|electron|node_options/i.test(k)))
  assert.ok(!redact('Bearer secret1234').includes('secret1234'))
  assert.throws(() => decode('<<<app.tsx>>>\nwrong', starter), /Incomplete/)
  const fenced = [
    'Generated three files.',
    '**manifest.json**',
    '```json',
    JSON.stringify(starter.manifest),
    '```',
    '### app.tsx',
    '```tsx',
    'function App(){return <h1>Test</h1>}',
    '```',
    '`styles.css`',
    '```css',
    'h1 {color:red}',
    '```',
  ].join('\n')
  assert.match(decode(fenced, starter).source!.tsx, /Test/)
  assert.equal(decode(fenced.slice(0, -2), starter).source, undefined)
  assert.equal(decode(fenced.replace('styles.css', 'app.tsx'), starter).source, undefined)
  assert.equal(decode(fenced.replace('styles.css', 'pc/task.ps1'), starter).source, undefined)
  assert.throws(() => unpack(archive(starter).replace('New app', 'Other')))
  const bin = resolve('node_modules/@esbuild/win32-x64/esbuild.exe')
  await assert.rejects(
    compile({ ...starter, tsx: 'function App(){return <bad>' }, bin, tmpdir()),
    /TypeScript validation/,
  )
  await assert.rejects(
    compile({ ...starter, tsx: "import fs from 'fs'; function App(){}" }, bin, tmpdir()),
    /imports/i,
  )
  assert.ok((await compile(starter, bin, tmpdir())).js.includes('__mount'))
})
test('preview simulates file, clipboard and notification effects and explicit review is limited to one operation', async (t) => {
  let effects = 0
  const x = platform('Personal', undefined, {
    native: async () => {
      effects++
      return null
    },
  })
  t.after(x.close)
  const app = x.install({
    capabilities: {
      required: [
        'clipboard.writeText',
        'clipboard.readText',
        'files.save',
        'files.pick',
        'files.read',
        'notifications.show',
      ],
      optional: [],
    },
  })
  const a = x.view(app, 'preview'),
    b = x.view(app, 'preview')
  await a.request('clipboard.writeText', { text: 'draft only' })
  assert.equal(await a.request('clipboard.readText'), 'draft only')
  assert.equal(await b.request('clipboard.readText'), '')
  await a.request('files.save', { name: 'test.txt', text: 'file contents' })
  const doc = await a.request('files.pick')
  assert.match(doc.name, /Workshop/)
  const body = await a.request('files.read', { handle: doc.id })
  assert.ok(body && body !== 'file contents')
  await b.request('notifications.show', { title: 'Test', body: 'Preview' })
  assert.deepEqual(x.broker.approvals(), [])
  x.broker.reviewNative(a.caller, true)
  const ask = a.request('clipboard.readText')
  assert.ok((await x.respond('deny')).onceOnly)
  await assert.rejects(ask, { code: 'DENIED' })
  assert.equal(await a.request('clipboard.readText'), 'draft only')
  assert.equal(x.db.count('grant', app), 0)
  x.broker.reviewNative(a.caller, true)
  a.abort.abort()
  assert.equal(x.broker.realPreview, undefined)
  assert.equal(effects, 0)
})
test('native Copilot refuses unknown allowance, overage exposure or exhaustion without calling a model', () => {
  const snapshot = {
    remainingPercentage: 20,
    isUnlimitedEntitlement: false,
    overageAllowedWithExhaustedQuota: false,
  }
  includedUsage({ premium_interactions: snapshot })
  assert.throws(() => includedUsage({ chat: snapshot }), /could not confirm/)
  assert.throws(
    () => includedUsage({ premium_interactions: { ...snapshot, remainingPercentage: 0 } }),
    /quota exhausted/,
  )
  assert.throws(
    () => includedUsage({ credits: { ...snapshot, overageAllowedWithExhaustedQuota: true } }),
    /Paid Copilot/,
  )
  assert.throws(
    () =>
      includedUsage({
        credits: snapshot,
        premium_interactions: { ...snapshot, remainingPercentage: 0 },
      }),
    /exhausted/,
  )
  includedUsage({ credits: { ...snapshot, isUnlimitedEntitlement: true, remainingPercentage: 0 } })
})
test('Personal key and account routes cannot bleed into Work or survive replacement', (t) => {
  const { dir } = setup(t)
  const key = { id: 'synthetic', model: 'gpt-5.4', label: 'Fixture' }
  const route = { provider: 'copilot' as const, keyId: key.id, model: key.model }
  const cli = {
    id: 'copilot' as const,
    auth: 'Signed in',
    version: '1',
    available: false,
    authorized: true,
    issue: 'Copilot quota exhausted',
    identity: 'test@github.com',
    models: [],
    runtime: false,
    detail: '',
  }
  const personal = new Gateway(join(dir, 'p'), policyFor('Personal', dir), {
    record: () => key,
    token: async () => {
      throw Error('should not be called')
    },
    mark: () => {},
  })
  personal.agents.set('copilot', cli)
  assert.throws(() => personal.validate({ provider: 'copilot' }), /quota exhausted/)
  assert.equal(personal.billing(route).provider, 'OpenAI')
  assert.equal(personal.billing(route).agent, 'GitHub Copilot')
  assert.equal(personal.billing(route).cost, 'Metered API')
  assert.equal(personal.billing({ provider: 'codex' }).cost, 'Subscription')
  personal.validate(route, true)
  assert.throws(() => personal.validate({ ...route, model: 'other' }), /changed/)
  key.id = 'replaced'
  assert.throws(() => personal.validate(route), /changed/)
  const work = new Gateway(
    join(dir, 'w'),
    policyFor('Work', dir, JSON.stringify({ providers: ['copilot'], copilotLogin: 'example-work' })),
  )
  work.agents.set('copilot', { ...cli, available: true, identity: 'example-work@github.com' })
  assert.throws(() => work.validate(route), /blocked/)
  assert.throws(() => work.validate({ provider: 'copilot', identity: cli.identity }), /account changed/)
  assert.throws(() => work.validate({ provider: 'copilot' }, true), /Runtime AI/)
})
test('approved Work packages and Copilot processes use only Work folders', (t) => {
  const { dir } = setup(t)
  const policy = policyFor(
    'Work',
    dir,
    JSON.stringify({ providers: ['copilot'], copilotLogin: 'example-work', localPackages: true }),
  )
  const exchange = exchangeFolder(policy)!
  checkExchange(policy, join(exchange, 'test.artifact.json'))
  assert.throws(() => checkExchange(policy, join(dir, 'test.artifact.json')), /Exchange/)
  assert.throws(
    () => checkExchange(policy, join(dir, 'Profiles', 'Personal', 'test.artifact.json')),
    /Exchange/,
  )
  const alias = join(dir, 'linked-work')
  symlinkSync(policy.storage, alias, 'junction')
  assert.throws(() => exchangeFolder({ ...policy, storage: alias }), /directory links/)
  const env = copilotEnv(join(policy.storage, 'Sessions'), policy)
  for (const name of [
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'HOME',
    'COPILOT_HOME',
    'COPILOT_CACHE_HOME',
    'GH_CONFIG_DIR',
    'TEMP',
    'TMP',
  ])
    assert.ok(env[name].startsWith(policy.storage))
  assert.equal(env.COPILOT_TELEMETRY_DISABLED, 'true')
  assert.ok(!env.GITHUB_TOKEN && !env.OPENAI_API_KEY)
})
test('local stdio server discovery, clean process environment, scoped mapping, reconnect and removal', async (t) => {
  const x = platform()
  t.after(x.close)
  const v = x.view(x.install({ capabilities: { required: ['services.invoke'], optional: [] } }))
  await x.mcp.add('Test only', process.execPath, [resolve('tests/mcp-fixture.mjs')])
  const [server] = x.db.all('server')
  assert.ok(!server.error, server.error)
  assert.deepEqual(await v.request('services.list'), [])
  x.broker.services.map({
    title: 'Words',
    description: 'Count words',
    server: server.id,
    operation: 'count_words',
    type: 'service',
    input: obj({ text: str }),
    output: obj({ count, clean: bool }),
  })
  const [entry] = await v.request('services.list')
  assert.equal(entry.name, 'Words')
  assert.ok(!JSON.stringify(entry).includes(server.id))
  const read = () =>
    v.request('services.invoke', { action: entry.id, input: { text: 'offline local server' } })
  for (const reconnect of [false, true]) {
    if (reconnect) await x.mcp.connect(server)
    const req = read()
    const approval = await x.respond('once')
    assert.ok(approval.onceOnly && !approval.yolo)
    assert.deepEqual(await req, { count: 3, clean: true })
  }
  await x.mcp.remove(server.id)
  await assert.rejects(read, { code: 'CHANGED' })
  assert.equal(x.db.count('grant', v.caller.appId), 0)
})
test('Studio installs get everyday actions only, while imported apps, previews and revoked actions ask', async (t) => {
  const x = platform()
  t.after(x.close)
  const cap = 'clipboard.writeText',
    spec = { capabilities: { required: [cap, 'clipboard.readText'], optional: [] } }
  const id = x.install(spec),
    a = x.view(id),
    other = x.view(x.install(spec)),
    preview = x.view(id, 'preview')
  x.db.put('project', { ...x.db.require('project', id), origin: 'studio' })
  const copy = (target = a) => target.request(cap, { text: 'sample' })
  await copy()
  const [g] = x.db.all('grant', id)
  assert.ok(g.automatic && x.broker.allowed(id, g.action))
  const denied = copy(other)
  assert.equal((await x.respond('deny')).appId, other.caller.appId)
  await assert.rejects(denied, { code: 'DENIED' })
  x.broker.reviewNative(preview.caller, true)
  const fromPreview = copy(preview)
  assert.throws(() => x.broker.respond(x.broker.approvals()[0].id, 'allow'))
  await x.respond('once')
  await fromPreview
  x.broker.revoke(g.id)
  const after = copy()
  await x.respond('allow')
  await after
  const read = a.request('clipboard.readText')
  assert.equal(x.broker.approvals()[0].capability, 'clipboard.readText')
  x.db.setPolicy('clipboard', false)
  x.broker.reconcile()
  assert.equal(x.broker.approvals().length, 0)
  await assert.rejects(read, { code: 'CHANGED' })
  await assert.rejects(copy(), { code: 'POLICY' })
  x.db.setPolicy('clipboard', true)
  await copy()
})
test('automatic device grants respect revoke, with distinct background approval and policy interruption', async (t) => {
  const x = platform()
  t.after(x.close)
  await x.mcp.start()
  const cap = 'system.resources.read',
    id = x.install({
      background: true,
      capabilities: { required: [cap, 'automations.schedule'], optional: [] },
    })
  x.db.put('project', { ...x.db.require('project', id), origin: 'studio' })
  const v = x.view(id)
  assert.ok((await v.request(cap)).cores > 0)
  const [device] = x.db.all('grant', id)
  assert.ok(device.automatic)
  const req = v.request('automations.schedule', {
    name: 'Refresh',
    trigger: { type: 'interval', minutes: 1 },
    steps: [{ id: 'sample', capability: cap, input: {} }],
  })
  await x.respond()
  const job = await req
  x.broker.revoke(device.id)
  const after = v.request(cap)
  await x.respond('deny')
  await assert.rejects(after, { code: 'DENIED' })
  x.broker.flows.control(job.id, 'run')
  for (let n = 0; n < 40 && !x.broker.approvals().length; n++) await new Promise((r) => setTimeout(r, 5))
  const [pending] = x.broker.approvals()
  assert.ok(pending.background)
  assert.throws(() => x.broker.respond(pending.id, 'yolo'))
  x.db.setPolicy('background', false)
  x.broker.reconcile()
  await x.broker.flows.drain()
  assert.equal(x.broker.approvals().length, 0)
  assert.equal(x.db.require('flow', job.id).enabled, false)
  assert.throws(() => x.broker.flows.control(job.id, 'resume'))
})
test('metered AI requires an explicit confirmation for the selected key, even in YOLO', async (t) => {
  const key = { id: 'fixture01', model: 'fixture-model', label: 'Test key' }
  const x = platform(
    'Personal',
    undefined,
    {},
    {
      record: () => key,
      token: async () => {
        throw Error('No paid calls')
      },
      mark: () => {},
    },
  )
  t.after(x.close)
  const { gateway: agent, db, broker } = x
  const id = x.install({ capabilities: { required: ['ai.text.generate'], optional: [] } }),
    a = x.view(id)
  agent.agents.set('copilot', {
    id: 'copilot',
    auth: 'Signed in',
    version: '9',
    available: true,
    detail: 'Fixture',
    models: [],
    runtime: false,
    identity: 'A',
  })
  const select = (keyId: string) => {
    key.id = keyId
    db.put('project', {
      ...db.require('project', id),
      runtime: { provider: 'copilot', keyId, model: 'fixture-model' },
    })
  }
  select('fixture01')
  let turns = 0
  agent.turn = async (r) => {
    assert.equal(r.keyId, 'fixture01')
    turns++
    return 'controlled'
  }
  broker.temporaryGrant(a.caller, true)
  const send = () => a.request('ai.text.generate', { input: 'fake input' })
  const request = send()
  await new Promise((r) => setImmediate(r))
  const [first] = broker.approvals()
  assert.ok(!first.yolo && first.metered && first.service?.includes('Metered API'))
  for (const choice of ['yolo', 'allow'] as const) assert.throws(() => broker.respond(first.id, choice))
  assert.equal(turns, 0)
  await x.respond('allowMetered')
  assert.equal(await request, 'controlled')
  assert.equal(await send(), 'controlled')
  assert.ok(!JSON.stringify(db.all('grant')).includes('fake input'))
  select('fixture02')
  const changed = send()
  await x.respond('deny')
  await assert.rejects(changed, { code: 'DENIED' })
  assert.equal(turns, 2)
  db.setPolicy('yolo', false)
  broker.reconcile()
  assert.deepEqual(broker.yolo(), [])
  assert.throws(() => broker.temporaryGrant(a.caller, true), /Blocked/)
})
test('account activity needs separate consent, cannot cross an account binding or inherit refresh', async (t) => {
  const changes: (string | undefined)[] = []
  const x = platform('Personal', undefined, { accessChanged: (id) => changes.push(id) })
  t.after(x.close)
  const { gateway, broker, db } = x
  const cap = 'ai.usage.history'
  const app = x.install({
    background: true,
    capabilities: { required: ['ai.usage.read', cap, 'automations.schedule'], optional: [] },
  })
  const a = x.view(app)
  let binding = 'a'
  const requests: string[] = []
  gateway.agents.set('codex', {
    id: 'codex',
    auth: 'Signed in',
    version: '9',
    available: true,
    detail: 'Fixture',
    models: [],
    runtime: true,
    identity: 'A',
  })
  gateway.readAllowance = async (_provider, _id, _signal, history) => {
    requests.push(history ? 'history' : 'limits')
    return {
      binding,
      value: history
        ? { summary: { lifetimeTokens: 99 }, dailyUsageBuckets: [] }
        : { windows: [{ windowDurationMins: 10080, usedPercent: 4, resetsAt: 1923000000 }] },
    }
  }
  const [{ id: source }] = await a.request('ai.usage.sources')
  const limits = a.request('ai.usage.read', { source })
  const consent = await x.respond()
  assert.equal((await limits).windows[0].percent, 4)
  const read = () => a.request(cap, { source })
  const denied = read()
  await x.respond('deny')
  await assert.rejects(denied, { code: 'DENIED' })
  assert.deepEqual(requests, ['limits'])
  await assert.rejects(a.request(cap, { source, threadId: 'unavailable' }), { code: 'INVALID' })
  binding = 'b'
  const mismatch = read()
  await x.respond('once')
  await assert.rejects(mismatch, { code: 'CHANGED' })
  await new Promise((r) => setTimeout(r, 1810))
  binding = 'a'
  const accepted = read()
  const history = await x.respond()
  assert.equal((await accepted).lifetimeTokens, 99)
  assert.ok(broker.allowed(app, history.action))
  assert.deepEqual(requests, ['limits', 'history', 'history'])
  const schedule = a.request('automations.schedule', {
    name: 'Read account activity',
    trigger: { type: 'interval', minutes: 15 },
    steps: [{ id: 'summary', capability: cap, input: { source } }],
  })
  await x.respond('deny')
  await assert.rejects(schedule, { code: 'DENIED' })
  assert.equal(db.count('flow', app), 0)
  assert.deepEqual(changes, [app, app])
  broker.revoke(app + ':' + history.action)
  assert.deepEqual(changes, [app, app, app])
  assert.ok(!broker.allowed(app, history.action) && broker.allowed(app, consent.action))
  assert.throws(
    () => requireTool(policyFor('Work', db.policy.storage), 'lab-codex', 'account_usage_read'),
    /This tool is disabled in this library\./,
  )
  db.setPolicy('codexUsage', false)
  broker.reconcile()
  assert.equal(changes.at(-1), undefined)
  await assert.rejects(read(), { code: 'CHANGED' })
})
