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
import { Connectors } from '../src/core/connectors'
import { Broker, type Caller } from '../src/core/broker'
import { Gateway } from '../src/agents'
import { copilotEnv, identity, includedUsage } from '../src/agents/copilot'
import { cleanEnv, redact } from '../src/agents/process'
import { starter } from '../src/shared/project'
import { archive, hashSource, unpack, compile } from '../src/core/build'
import { decode } from '../src/core/prompt'
function setup(t: TestContext, includeGateway = false) {
  // Windows runners can expose TEMP through an alias. Resolve only the test
  // parent so links inside a profile remain visible to the policy checks.
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'artifacts-lab-test-'))
  const policy = policyFor('Personal', dir)
  const db = new Registry(policy)
  const agent = new Gateway(join(dir, 'agents'), policy)
  const connectors = new Connectors(db, includeGateway ? agent : undefined)
  let warnings = 0,
    revocations = 0
  const changes: (string | undefined)[] = []
  const noop = () => {}
  const broker = new Broker(db, connectors, agent, {
    changed: noop,
    approvals: noop,
    attention: () => warnings++,
    native: async () => null,
    storage: noop,
    accessChanged: (id) => changes.push(id),
    shares: (_, r) => {
      if (r) revocations++
    },
  })
  t.after(async () => {
    await connectors.close()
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
  let counter = 0
  function caller(appId: string, preview = false) {
    const abort = new AbortController()
    const caller: Caller = {
      hash: bundle(0).hash,
      appId,
      target: preview ? 'preview' : 'installed',
      windowId: ++counter,
      signal: abort.signal,
      focused: () => true,
      delta: noop,
    }
    return {
      caller,
      abort,
      call: (action: string, ...params: unknown[]) => broker.call(caller, action, params),
    }
  }
  return {
    dir,
    db,
    create,
    broker,
    agent,
    connectors,
    caller,
    changes,
    stats: () => ({ warnings, revocations }),
  }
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
  assert.equal(db.read(id, 'preview', 'a'), 2)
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
test('revoking a shared key ends read and write access without deleting private data', async (t) => {
  const { broker, caller, create, stats } = setup(t)
  const owner = create(),
    target = create(),
    a = caller(owner),
    b = caller(target),
    c = caller(create())
  await a.call('set', 'one', 42)
  assert.equal(await b.call('get', 'one'), null)
  broker.share({ owner, target, key: 'one', write: false })
  const [s] = await b.call('shares')
  assert.equal(await b.call('sharedGet', s.id), 42)
  await assert.rejects(b.call('sharedSet', s.id, 8), /Read-only/)
  await assert.rejects(c.call('sharedGet', s.id), /Access denied/)
  broker.share({ owner, target, key: 'one', write: true })
  await b.call('sharedSet', s.id, 10)
  assert.equal(await a.call('get', 'one'), 10)
  broker.unshare(s.id)
  await assert.rejects(b.call('sharedGet', s.id))
  assert.equal(stats().revocations, 1)
  await assert.rejects(a.call('fs.readFile', 'C:\\Windows'), /Unknown capability/)
})
test('real in-memory MCP, permission denial, preview one-shot, temporary YOLO and a paused background job', async (t) => {
  const { connectors, caller, create, db, broker, stats } = setup(t)
  await connectors.start()
  const id = create(),
    a = caller(id),
    b = caller(id, true)
  const args = ['lab-device', 'vitals', {}]
  let request = a.call('tool', ...args)
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(request, /denied/)
  broker.temporaryGrant(a.caller, true)
  assert.ok((await a.call('tool', ...args)).cores >= 1)
  request = b.call('tool', ...args)
  assert.throws(() => broker.respond(broker.approvals()[0].id, 'allow'))
  broker.respond(broker.approvals()[0].id, 'once')
  assert.ok((await request).totalMB > 0)
  assert.equal(db.count('grant', id), 0)
  request = a.call('schedule', {
    trigger: 'resume',
    name: 'Check load',
    key: 'stats',
    server: args[0],
    tool: args[1],
    args: {},
  })
  broker.respond(broker.approvals()[0].id, 'allow')
  const job = await request
  broker.tick('resume')
  broker.tick('resume')
  assert.equal(stats().warnings, 1)
  assert.equal(broker.approvals().length, 1)
  a.abort.abort()
  assert.equal(broker.yolo().length, 0)
  broker.respond(broker.approvals()[0].id, 'allow')
  for (let n = 0; n < 40 && db.require('job', job).busy; n++) await new Promise((r) => setTimeout(r, 50))
  assert.ok(db.read(id, 'installed', 'stats').cores > 0)
  assert.equal(stats().warnings, 1)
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
    assert.ok((await g.discover()).every((a) => a.auth === 'Policy blocked' && !a.available))
    await assert.rejects(
      g.turn({
        provider: 'codex',
        prompt: 'private',
        images: [],
        system: 'test',
        signal: AbortSignal.timeout(100),
        emit: () => {},
      }),
      /policy/,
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
  assert.throws(() => unpack(archive(starter).replace('New app', 'Other')))
  const bin = resolve('node_modules/@esbuild/win32-x64/esbuild.exe')
  await assert.rejects(
    compile({ ...starter, tsx: 'function App(){return <bad>' }, bin, tmpdir()),
    /ERROR/,
  )
  await assert.rejects(
    compile({ ...starter, tsx: "import fs from 'fs'; function App(){}" }, bin, tmpdir()),
    /imports/i,
  )
  assert.ok((await compile(starter, bin, tmpdir())).js.includes('__mount'))
})
test('preview simulates native actions and explicit review is limited to one operation', async (t) => {
  const { broker, caller, create, db } = setup(t)
  const id = create(),
    a = caller(id, true),
    b = caller(id, true)
  await a.call('copy', 'draft only')
  assert.equal(await a.call('paste'), 'draft only')
  assert.equal(await b.call('paste'), '')
  await a.call('save', 'test.txt', 'file contents')
  assert.deepEqual(await a.call('open'), { name: 'test.txt', text: 'file contents' })
  assert.equal(await b.call('open'), null)
  await b.call('notify', 'Test', 'Preview')
  assert.equal(broker.approvals().length, 0)
  broker.reviewNative(a.caller, true)
  const ask = a.call('paste')
  assert.equal(broker.approvals()[0].onceOnly, true)
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(ask, /Preview only/)
  assert.equal(await a.call('paste'), 'draft only')
  assert.equal(db.count('grant', id), 0)
  broker.reviewNative(a.caller, true)
  a.abort.abort()
  assert.equal(broker.realPreview, undefined)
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
test('local stdio server discovery, clean process environment, grant, reconnect and removal', async (t) => {
  const { db, create, connectors, broker, caller } = setup(t)
  const app = create(),
    client = caller(app)
  await connectors.add('Test only', process.execPath, [resolve('tests/mcp-fixture.mjs')])
  const [server] = db.all('server')
  assert.ok(!server.error, server.error)
  const tool = (await client.call('tools')).find((v: { tool: string }) => v.tool === 'count_words')
  assert.equal(tool.server, server.id)
  const count = () => client.call('tool', server.id, 'count_words', { text: 'offline local server' })
  const result = count()
  broker.respond(broker.approvals()[0].id, 'allow')
  assert.deepEqual(await result, { count: 3, clean: true })
  await connectors.connect(server)
  assert.deepEqual(await count(), { count: 3, clean: true })
  await connectors.remove(server.id)
  await assert.rejects(count, /unavailable/)
  assert.equal(db.count('grant', app), 0)
})
test('Studio installs get everyday actions only, while imported apps, previews and revoked actions ask', async (t) => {
  const { db, create, broker, caller } = setup(t)
  const id = create()
  const a = caller(id),
    other = caller(create()),
    preview = caller(id, true)
  a.caller.activated = other.caller.activated = () => true
  const p = db.require('project', id)
  p.origin = 'studio'
  db.put('project', p)
  await a.call('copy', 'sample')
  assert.ok(broker.allowed(id, 'copy'))
  const fromOther = other.call('copy', 'sample')
  assert.equal(broker.approvals()[0].appId, other.caller.appId)
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(fromOther, /denied/)
  broker.reviewNative(preview.caller, true)
  const fromPreview = preview.call('copy', 'sample')
  assert.throws(() => broker.respond(broker.approvals()[0].id, 'allow'))
  broker.respond(broker.approvals()[0].id, 'once')
  await fromPreview
  broker.revoke(id + ':copy')
  const after = a.call('copy', 'sample')
  broker.respond(broker.approvals()[0].id, 'allow')
  await after
  const read = a.call('paste')
  assert.equal(broker.approvals()[0].action, 'paste')
  db.setPolicy('clipboard', false)
  broker.reconcile()
  assert.equal(broker.approvals().length, 0)
  await assert.rejects(read, /denied/)
  await assert.rejects(a.call('copy', 'sample'), /Blocked/)
  db.setPolicy('clipboard', true)
  await a.call('copy', 'sample')
})
test('real built-in readings can refresh after connection, with per-service revocation and no auto-regrant', async (t) => {
  const { db, create, broker, caller, connectors } = setup(t)
  await connectors.start()
  const id = create(),
    a = caller(id)
  const p = db.require('project', id)
  p.origin = 'studio'
  db.put('project', p)
  a.caller.activated = () => true
  const read = () => a.call('tool', 'lab-device', 'vitals', {})
  assert.ok((await read()).cores > 0)
  const refresh = await a.call('schedule', {
    trigger: 'interval',
    minutes: 1,
    name: 'Refresh',
    key: 'reading',
    server: 'lab-device',
    tool: 'vitals',
    args: {},
  })
  assert.equal(broker.approvals().length, 0)
  assert.ok(broker.allowed(id, 'refresh/lab-device/vitals'))
  await broker.run(refresh)
  assert.ok(db.read(id, 'installed', 'reading').cores > 0)
  broker.revoke(id + ':tool/lab-device/vitals')
  assert.equal(db.require('job', refresh).enabled, false)
  const after = read()
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(after, /denied/)
  await broker.run(refresh)
  assert.equal(broker.approvals()[0].job, refresh)
  assert.throws(() => broker.respond(broker.approvals()[0].id, 'yolo'))
  db.setPolicy('background', false)
  broker.reconcile()
  assert.equal(broker.approvals().length, 0)
  assert.equal(db.require('job', refresh).enabled, false)
  assert.throws(() => broker.manage(refresh, 'toggle'), /Blocked/)
})
test('metered AI requires an explicit confirmation for the selected key, even in YOLO', async (t) => {
  const { db, create, agent, broker, caller } = setup(t)
  const id = create(),
    a = caller(id)
  const p = db.require('project', id)
  const select = (keyId: string) => {
    p.runtime = { provider: 'copilot', keyId, model: 'fixture-model' }
    db.put('project', p)
  }
  select('fixture01')
  let turns = 0
  agent.validate = () => {}
  agent.turn = async () => {
    turns++
    return 'controlled'
  }
  broker.temporaryGrant(a.caller, true)
  const send = () => a.call('ai', 'fake input', 1)
  const request = send()
  const first = broker.approvals()[0]
  assert.ok(!first.yolo && first.metered && first.service?.includes('Metered API'))
  for (const choice of ['yolo', 'allow'] as const) assert.throws(() => broker.respond(first.id, choice))
  assert.equal(turns, 0)
  broker.respond(first.id, 'allowMetered')
  assert.equal(await request, 'controlled')
  assert.equal(await send(), 'controlled')
  assert.ok(!JSON.stringify(db.all('grant')).includes('fake input'))
  select('fixture02')
  const changed = send()
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(changed, /denied/)
  assert.equal(turns, 2)
  db.setPolicy('yolo', false)
  broker.reconcile()
  assert.deepEqual(broker.yolo(), [])
  assert.throws(() => broker.temporaryGrant(a.caller, true), /Blocked/)
})

test('account activity needs separate consent, cannot cross an account binding or inherit refresh', async (t) => {
  const { create, db, caller, agent, broker, changes } = setup(t, true)
  const id = create()
  db.put('project', { ...db.require('project', id), origin: 'studio' })
  const installed = caller(id),
    preview = caller(id, true),
    other = caller(create())
  installed.caller.activated = () => true
  const server = 'lab-codex',
    limits = 'account_rate_limits_read',
    history = 'account_usage_read'
  const read = (tool: string) => installed.call('tool', server, tool, {})
  const access = async (client = installed) =>
    (await client.call('tools')).find((entry: { tool: string }) => entry.tool === history)?.granted
  const requests: string[] = []
  let account = 'a'
  agent.readConnection = async (_signal, _link, _args, activity) => {
    requests.push(activity ? 'history' : 'limits')
    return { binding: account, value: activity ? { days: 10 } : { weekly: 4 } }
  }
  assert.deepEqual(await read(limits), { weekly: 4 })
  assert.equal(await access(), false)
  const denied = read(history)
  assert.equal(broker.approvals()[0].summary, 'Read token activity')
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(denied, /denied/)
  assert.deepEqual(requests, ['limits'])
  await assert.rejects(
    installed.call('tool', server, history, { threadId: 'unavailable' }),
    /no arguments/,
  )
  // No existing history grant, and even a one-shot read must match the limits account.
  account = 'b'
  const mismatch = read(history)
  broker.respond(broker.approvals()[0].id, 'once')
  await assert.rejects(mismatch, /connection has changed/i)
  account = 'a'
  const accepted = read(history)
  broker.respond(broker.approvals()[0].id, 'allow')
  assert.deepEqual(await accepted, { days: 10 })
  assert.equal(await access(), true)
  assert.equal(await access(preview), false)
  assert.equal(await access(other), false)
  assert.deepEqual(requests, ['limits', 'history', 'history'])
  const schedule = installed.call('schedule', {
    key: 'summary',
    name: 'Read account activity',
    trigger: 'interval',
    minutes: 15,
    server,
    tool: history,
    args: {},
  })
  assert.equal(broker.approvals()[0].action, 'refresh/lab-codex/' + history)
  broker.respond(broker.approvals()[0].id, 'deny')
  await assert.rejects(schedule, /denied/)
  assert.equal(db.count('job', id), 0)
  assert.deepEqual(changes, [id, id])
  broker.revoke(id + ':tool/' + server + '/' + history)
  assert.deepEqual(changes, [id, id, id])
  assert.equal(await access(), false)
  assert.ok(broker.allowed(id, 'tool/' + server + '/' + limits))
  assert.throws(() => requireTool(policyFor('Work', db.policy.storage), server, history), /blocked/i)
  db.setPolicy('codexUsage', false)
  broker.reconcile()
  assert.equal(changes.at(-1), undefined)
  assert.equal(await access(), undefined)
  await assert.rejects(read(history), /blocked/i)
  db.setPolicy('codexUsage', true)
})
