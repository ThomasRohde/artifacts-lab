import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { Registry } from '../src/core/registry'
import { StudioService } from '../src/core/studio'
import { sessions } from '../src/core/sessions'
import { Gateway } from '../src/agents'
import { policyFor } from '../src/core/policy'
import { accountReview, type AgentSettings, type Turn } from '../src/shared/agent'
import { hashSource } from '../src/core/build'
import { automaticPreview, privateUpdate, type MigrationPlan } from '../src/shared/migration'
import { starter } from '../src/shared/project'
import { emptyDraft, type Message } from '../src/shared/types'

const prior = 'ChatGPT · 1234abcd'
const full = prior + ' · 123456abcdef'
const saved: AgentSettings = {
  provider: 'codex',
  identity: prior,
  model: 'gpt-test',
  effort: 'high',
  review: true,
}
function harness(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-sessions-'))
  const db = new Registry(policyFor('Personal', dir))
  const gateway = new Gateway(join(dir, 'Agents'), db.policy)
  gateway.agents.set('codex', {
    id: 'codex',
    identity: full,
    available: true,
    version: 'local',
    auth: 'ChatGPT',
    runtime: true,
    detail: '',
    models: [{ id: 'gpt-test', name: 'test', images: true, efforts: ['high'], default: true }],
  })
  const calls: Omit<Turn, 'cwd'>[] = []
  gateway.turn = async (t) => {
    gateway.validate(t)
    calls.push(t)
    return 'Reply for ' + calls.length
  }
  const noop = () => {}
  const studio = new StudioService(db, gateway, {
    compiler: resolve('node_modules/@esbuild/win32-x64/esbuild.exe'),
    cwd: dir,
    dir: resolve('src/sdk'),
    check: async () => [],
    changed: noop,
    stream: noop,
    capture: async () => undefined,
    refresh: async () => {},
  })
  const idle = async () => {
    for (let i = 0; i < 200 && studio.busy; i++) await new Promise((r) => setTimeout(r, 10))
    assert.equal(studio.busy, false)
  }
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const p = db.add('Original private instructions', saved, 'studio')
  const id = p.id
  const hash = hashSource(starter)
  db.publishDraft(id, { hash, source: starter, js: '/*fixture*/' }, 'First build')
  db.release(id, hash)
  const last: Message = {
    id: randomUUID(),
    appId: id,
    at: 1,
    stage: 'failure',
    provider: 'codex',
    request: { id: randomUUID(), text: 'Try this change', media: [], route: saved },
    response: 'Failed',
    events: [],
  }
  db.put('message', last)
  const get = () => db.require('project', id)
  const start = (account?: string, restore?: string) =>
    studio.changeSession({ id, from: id, action: 'new', account, restore })
  return { db, gateway, studio, calls, idle, get, id, last, start, dir, hash }
}
test('An older Codex label needs the displayed workspace. A fresh chat carries no history or automatic retries.', async (t) => {
  const { db, gateway, studio, calls, idle, get, id, last, start, hash } = harness(t)
  assert.equal(accountReview(saved, gateway.agents.get('codex')), 'workspace')
  assert.throws(() => gateway.validate(saved), /workspace/)
  const text = 'My draft'
  studio.persist(id, { text, media: [] })
  assert.throws(() => studio.send(id, { text, media: [] }), /workspace/)
  assert.equal(get().input.text, text)
  assert.throws(() => start(), /signed-in/)
  assert.throws(() => start('not-confirmed'), /signed-in/)
  assert.throws(() => start(full, randomUUID()), /previous request/)
  assert.equal(db.count('session', id), 0)
  start(full)
  const fresh = get()
  const session = fresh.sessionId!
  assert.ok(session && session !== id)
  assert.deepEqual(fresh.settings, { ...saved, identity: full })
  assert.deepEqual(fresh.input, emptyDraft())
  assert.equal(fresh.draftHash, hash)
  assert.equal(fresh.installed?.hash, hash)
  assert.equal(db.conversationCount(id, session), 0)
  assert.equal(db.conversationCount(id, id), 1)
  assert.equal(calls.length, 0)
  assert.throws(() => studio.send(id, { text: 'stale', media: [] }, id), /session changed/)
  assert.throws(() => studio.persist(id, { text: 'stale', media: [] }, id), /session changed/)
  studio.send(id, { text: 'Fresh question', media: [] }, session)
  await idle()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].identity, full)
  assert.match(calls[0].prompt, /Fresh question/)
  assert.doesNotMatch(calls[0].prompt, /Original private instructions|Try this change|My draft/)
  assert.equal(db.conversationCount(id, session), 1)
  const previous = sessions(db, id)[1]
  assert.equal(previous.latestFailure, last.id)
  assert.ok(previous.draft)
  studio.changeSession({ id, from: session, action: 'resume', session: id })
  assert.equal(get().input.text, text)
  assert.equal(get().settings.identity, prior)
  start(full, last.id)
  assert.deepEqual(get().input, { text: last.request.text, media: [] })
  assert.equal(calls.length, 1)
  assert.equal(db.get('message', last.id)?.stage, 'failure')
  studio.reviewTurn({ id, session: get().sessionId, turn: last.id })
  assert.equal(get().sessionId, id)
  assert.equal(get().input.text, text)
  start(full, 'draft')
  assert.equal(get().input.text, text)
  assert.equal(calls.length, 1)
})
test('a successful turn in another session cannot close a paused queue or send its prompts', async (t) => {
  const { db, studio, get, id, calls, start, idle } = harness(t)
  const item = { id: randomUUID(), text: 'Review me', media: [], route: saved }
  db.put('project', { ...get(), paused: true, queue: [item] })
  studio.queue({ id, action: 'resume' })
  const incident = db.activity.current()[0]
  assert.equal(incident.session, id)
  assert.equal(incident.action, 'Review queue')
  start(full)
  const fresh = get().sessionId!
  studio.send(id, { text: 'New request', media: [] }, fresh)
  await idle()
  assert.deepEqual(db.activity.current(), [incident])
  studio.changeSession({ id, action: 'resume', from: fresh, session: incident.session })
  assert.equal(get().paused, true)
  assert.equal(calls.length, 1)
  studio.queue({ id, session: id, action: 'remove', item: item.id })
  assert.deepEqual(db.activity.current(), [])
  assert.equal(calls.length, 1)
})

test('Switching conversations preserves paused items, scoped attachments and history across restarts', async (t) => {
  const { db, studio, get, id, dir, calls, start, idle } = harness(t)
  const file = db.attach({
    name: 'Note.txt',
    mime: 'text/plain',
    data: Buffer.from('local').toString('base64'),
  })
  const draft = { text: 'Private draft', media: [file] }
  const p = get()
  p.settings = { ...saved, identity: full }
  p.paused = true
  p.queue = [{ ...draft, id: randomUUID(), route: p.settings }]
  p.input = draft
  db.put('project', p)
  for (let n = 0; n < 24; n++)
    db.put('message', {
      appId: id,
      id: randomUUID(),
      at: 10 + n,
      stage: 'complete',
      provider: 'codex',
      request: { text: 'A-only ' + n, media: [], id: randomUUID() },
      response: 'A-only',
      events: [],
    })
  start()
  const fresh = get().sessionId!
  assert.deepEqual(get().queue, [])
  assert.equal(get().paused, false)
  db.collect(true)
  assert.equal(db.media(file.hash).name, file.name)
  studio.send(id, { text: 'B-only first', media: [] }, fresh)
  await idle()
  assert.doesNotMatch(calls[0].prompt, /A-only/)
  studio.send(id, { text: 'B-only second', media: [] }, fresh)
  await idle()
  assert.match(calls[1].prompt, /B-only first/)
  assert.doesNotMatch(calls[1].prompt, /A-only/)
  studio.changeSession({ id, action: 'resume', from: fresh, session: id })
  assert.ok(get().paused)
  assert.deepEqual(get().input, draft)
  assert.deepEqual(get().queue, p.queue)
  assert.equal(db.conversationCount(id, id), 25)
  assert.equal(db.conversation(id, id, 1)[0].request.text, 'A-only 23')
  assert.equal(calls.length, 2)
  const after = new Registry(policyFor('Personal', dir))
  try {
    assert.equal(sessions(after, id).length, 2)
    assert.equal(after.conversationCount(id, fresh), 2)
    assert.ok(after.require('project', id).paused)
    assert.equal(after.media(file.hash).name, file.name)
  } finally {
    after.close()
  }
})
test('Switching is atomic and refuses active work, other apps, cross-profile IDs and unreviewed account changes', (t) => {
  const { db, gateway, studio, get, id, dir, start } = harness(t)
  const other = db.add('Other app', { provider: 'codex' })
  studio.changeSession({ id: other.id, from: other.id, action: 'new' })
  assert.throws(
    () => studio.changeSession({ id, from: id, session: other.id, action: 'resume' }),
    /another app/,
  )
  const work = new Registry(policyFor('Work', dir))
  try {
    assert.throws(() => sessions(work, id), /this profile/)
  } finally {
    work.close()
  }
  assert.ok(db.get('session', other.id))
  for (const extra of [{ active: randomUUID() }, { handover: saved }, { archived: true }]) {
    const original = get()
    db.put('project', { ...original, ...extra })
    assert.throws(() => start(full), /Finish/)
    db.put('project', original)
  }
  db.policy.handover = false
  assert.throws(() => start(full), /Blocked/)
  db.policy.handover = true
  const agent = gateway.agents.get('codex')!
  agent.identity = 'ChatGPT · 9999abcd · 111111111111'
  assert.equal(accountReview(saved, agent), 'changed')
  assert.throws(() => start(full), /signed-in/)
  assert.deepEqual(get().settings, saved)
  assert.equal(db.count('session', id), 0)
  const p = get()
  p.settings = { provider: 'copilot', keyId: randomUUID(), model: 'key-model' }
  db.put('project', p)
  start()
  assert.deepEqual(get().settings, p.settings)
  assert.throws(() => gateway.validate(get().settings), /key or model changed/)
})

test('Only an unchanged private Personal app can prepare a preview automatically', (t) => {
  const { get, hash } = harness(t)
  const p = get()
  p.upgrade = {
    at: Date.now(),
    source: hash,
    installed: p.installed,
    data: 'test',
    keys: 1,
    preview: 'test',
    previewKeys: 0,
    grants: 0,
    shares: 0,
    jobs: 0,
  }
  const plan: MigrationPlan = {
    source: starter,
    changes: [],
    review: [],
    checks: [],
    counts: { changes: 0, review: 0 },
  }
  assert.equal(automaticPreview(p, plan, 'Personal'), true)
  assert.equal(automaticPreview(p, plan, 'Work'), false)
  for (const block of [
    { draftHash: 'changed' },
    { active: 'busy' },
    { failed: 'build' },
    { upgrade: { ...p.upgrade, restored: true } },
    { upgrade: { ...p.upgrade, accepted: 1 } },
    { queue: [{ text: 'queued', media: [], id: randomUUID() }] },
  ]) {
    assert.equal(automaticPreview({ ...p, ...block }, plan, 'Personal'), false)
  }
  assert.equal(automaticPreview(p, { ...plan, review: ['approval'] }, 'Personal'), false)
  assert.equal(automaticPreview(p, { ...plan, checks: ['type error'] }, 'Personal'), false)
  assert.equal(
    automaticPreview(
      p,
      {
        ...plan,
        source: {
          ...starter,
          manifest: { ...starter.manifest, dataVersion: starter.manifest.dataVersion + 1 },
        },
      },
      'Personal',
    ),
    false,
  )
})

test('installing a successful build resolves build errors and leaves automation issues intact', (t) => {
  const { db, id, hash } = harness(t)
  const prior = db.log('error', 'Local build failed', '', id)
  const run = db.log('error', 'Automation paused', '', id, { facts: { source: 'flow', flow: 'job' } })
  assert.equal(db.activity.current().length, 2)
  db.release(id, hash)
  assert.deepEqual(
    db.activity.current().map((x) => x.id),
    [run.id],
  )
  assert.equal(db.require('activity', prior.id).kind, 'error')
})

test('Update & open rejects stale work and restores both pointers if installation fails', (t) => {
  const { db } = harness(t)
  const { id } = db.add('Private', saved, 'studio')
  const old = {
    ...starter,
    manifest: { ...starter.manifest, sdkVersion: undefined, capabilities: undefined },
  }
  const original = hashSource(old)
  const oldDraft = db.publishDraft(id, { hash: original, source: old, js: '' }, 'First draft')
  oldDraft.installed = { hash: original, manifest: old.manifest, at: 1, version: 4 }
  db.put('project', oldDraft)
  db.protectLegacy(id)
  const get = () => db.require('project', id)
  const p = get()
  const plan: MigrationPlan = {
    source: starter,
    counts: { changes: 0, review: 0 },
    changes: [],
    review: [],
    checks: [],
  }
  const request = { id, original, version: 4 }
  const b = { hash: hashSource(starter), source: starter, js: '/* fixture */' }
  const apply = () => db.installPrivateUpdate(request, plan, b)
  assert.ok(privateUpdate(p, plan, 'Personal'))
  assert.equal(privateUpdate(p, plan, 'Work'), false)
  for (const change of [{ grants: 1 }, { jobs: 1 }, { shares: 1 }, { restored: true }]) {
    assert.equal(privateUpdate({ ...p, upgrade: { ...p.upgrade!, ...change } }, plan, 'Personal'), false)
  }
  assert.equal(
    privateUpdate(
      p,
      {
        ...plan,
        source: {
          ...starter,
          manifest: { ...starter.manifest, capabilities: { required: [], optional: ['runtime.ai'] } },
        },
      },
      'Personal',
    ),
    false,
  )
  assert.equal(
    privateUpdate(
      p,
      {
        ...plan,
        source: {
          ...starter,
          manifest: { ...starter.manifest, dependencies: [{ id: 'sample', version: 1 }] },
        },
      },
      'Personal',
    ),
    false,
  )
  const versions = db.all('version', id)
  db.put('project', { ...p, queue: [{ text: 'new', media: [], id: randomUUID() }] })
  assert.throws(apply, /changed/)
  assert.equal(get().queue[0].text, 'new')
  db.put('project', { ...p, draftHash: 'edited' })
  assert.throws(apply, /changed/)
  assert.equal(get().draftHash, 'edited')
  db.put('project', p)
  assert.throws(
    () => db.installPrivateUpdate(request, plan, { ...b, source: { ...starter, css: 'different' } }),
    /changed/,
  )
  db.db.exec(
    "CREATE TEMP TRIGGER fail_install BEFORE INSERT ON records WHEN NEW.kind='version' AND json_extract(NEW.value,'$.kind')='release' BEGIN SELECT RAISE(ABORT,'simulated failure'); END",
  )
  assert.throws(apply, /simulated failure/)
  assert.deepEqual(get(), p)
  assert.deepEqual(db.all('version', id), versions)
  db.db.exec('DROP TRIGGER fail_install')
  const installed = apply()
  assert.equal(installed.installed!.version, 5)
  assert.equal(installed.draftHash, b.hash)
  assert.equal(installed.upgrade!.reviewed, b.hash)
  assert.equal(hashSource(db.checkOriginal(id)), original)
  assert.throws(apply, /changed/)
})
