import { browserWork } from './work-fixture.mjs'
import { desktop, isolated, until, delay } from './electron.mjs'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compile, unpack } from '../src/core/build.ts'
import { resolve } from 'node:path'
const root = isolated('profiles', { fresh: true })
const db = new Registry(policyFor('Personal', root))
const p = db.add('A private personal draft', { provider: 'codex' })
const example = unpack(readFileSync('examples/v2/Lookout.artifact.json', 'utf8'))
const bundle = await compile(example, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
db.publishDraft(p.id, bundle, 'Isolated workflow')
db.release(p.id, bundle.hash)
db.write(p.id, 'installed', 'record', 'Personal only')
db.log('info', 'Personal log', 'Visible to Personal', p.id)
db.close()
const personal = await desktop(root)
let work
const proof = []
const check = (msg) => {
  console.log(msg)
  proof.push(msg)
}
try {
  await personal.ready()
  const { call, state } = personal
  const dummy = 'sk-fixture-' + randomUUID()
  await call('key', { command: 'save', label: 'Private key', value: dummy, model: 'gpt-5.4' })
  await call('credential', {
    command: 'save',
    kind: 'github',
    label: 'Private connection',
    value: 'fixture-' + randomUUID(),
  })
  const flow = await call('saveFlow', {
    appId: p.id,
    recipe: {
      name: 'Personal task',
      trigger: { type: 'manual' },
      steps: [
        {
          id: 'remember',
          capability: 'data.set',
          input: { key: 'personalJob', value: 'Personal only' },
        },
      ],
    },
  })
  let a = await state()
  assert.equal(a.credentials.length, 1)
  assert.equal(a.flows[0].id, flow)
  const route = { provider: 'copilot', keyId: a.key.id, model: a.key.model }
  await call('settings', { runtime: route })
  const media = await call('attach', {
    mime: 'text/plain',
    name: 'personal.txt',
    data: Buffer.from('synthetic personal note').toString('base64'),
  })
  await call('preferences', { id: p.id, settings: route })
  // Existing installed apps require a reviewed handover even with an empty queue.
  await call('handover', { id: p.id, summary: 'Hold all synthetic work for profile isolation checks.' })
  assert.equal((await state()).projects[0].settings.keyId, a.key.id)
  // The unconfirmed handover holds this queue. Never submit the synthetic key.
  await call('queue', { id: p.id, action: 'pause' })
  await call('send', { id: p.id, input: { text: 'Personal queue item', media: [media] } })
  await call('preferences', { id: p.id, settings: { provider: 'codex' } })
  assert.ok((await state()).projects[0].handover)
  await call('queue', { id: p.id, action: 'resume' })
  await call('draft', { id: p.id, input: { text: 'Personal unsent input', media: [] } })
  a = await state()
  assert.ok(!a.projects[0].paused && a.projects[0].handover)
  assert.equal(a.projects[0].queue[0].route.keyId, a.key.id)
  assert.ok(!JSON.stringify(a).includes(dummy))
  assert.ok(!readFileSync(join(root, 'Profiles/Personal/Keys/openai.dpapi'), 'utf8').includes(dummy))
  const ciphertext = JSON.parse(
    readFileSync(join(root, 'Profiles/Personal/Keys/openai.dpapi'), 'utf8'),
  ).sealed
  assert.ok(
    await personal.app.evaluate(
      async ({ safeStorage }, { ciphertext, dummy }) => {
        const { result } = await safeStorage.decryptStringAsync(Buffer.from(ciphertext, 'base64'))
        const record = JSON.parse(result)
        return record.value === dummy && record.profile === 'Personal'
      },
      { ciphertext, dummy },
    ),
  )
  check(
    'Windows encrypted key read back in Personal and queued metered model identified. Zero requests submitted.',
  )
  await call('queue', { id: p.id, action: 'pause' })
  await personal.shot('desktop-4', '.local/w4')
  assert.equal(await personal.page.locator('button.profile').count(), 0)
  work = await browserWork(root)
  assert.ok((await state()).projects[0].paused)
  let b = await work.state()
  assert.equal(b.policy.profile, 'Work')
  assert.equal(b.settings.preferred, 'copilot')
  assert.ok(
    !b.key &&
      !b.settings.runtime &&
      !b.projects.length &&
      !b.activity.length &&
      !b.tools.length &&
      !b.grants.length &&
      !b.jobs.length &&
      !b.flows.length &&
      !b.executions.length &&
      !b.credentials.length &&
      !b.tasks.length &&
      !b.publications.length &&
      !b.handles.length,
  )
  assert.ok(!b.policy.telemetry && !b.policy.yolo && !b.policy.background)
  assert.ok(!b.policy.everyday && !b.policy.publicData && !b.policy.codexUsage && !b.policy.codexTools)
  assert.ok(!b.tools.some((t) => t.server === 'lab-codex' || t.server.startsWith('codex.')))
  for (const key of [
    'everyday',
    'publicData',
    'codexUsage',
    'codexTools',
    'serviceAccess',
    'externalAI',
    'yolo',
    'background',
    'localPackages',
  ]) {
    await assert.rejects(work.call('policy', { key, enabled: true }), /Personal|managed|policy/)
  }
  await assert.rejects(work.call('retention', { historyDays: 60, previewDays: 14 }), /managed|policy/)
  await assert.rejects(work.call('access', { id: p.id, mode: 'everyday' }), /managed|policy/)
  assert.ok(
    b.agents.length === 4 &&
      b.agents.every((a) => !a.available && a.auth === 'Disabled in this library'),
  )
  assert.ok(!JSON.stringify(b).includes(a.key.id))
  await work.click('Connections')
  await work.shot('work-connections', '.local')
  check(
    'Desktop and browser run together. Personal queue paused explicitly. Work opened its own empty library, no inherited jobs, permissions, keys, activity or runtime route.',
  )
  const denied = [
    ['source', { id: p.id }],
    ['studio', { id: p.id, limit: 10 }],
    ['draft', { id: p.id, input: { text: 'Work', media: [] } }],
    ['launch', p.id],
    ['media', media.hash],
    ['key', { command: 'save', value: dummy, model: 'gpt-5.4', label: 'blocked' }],
    ['runtime', { id: p.id, route }],
    ['settings', { preferred: 'codex' }],
    ['server', { action: 'add' }],
    ['importApp'],
    ['legacyReview', null],
    ['credential', { command: 'remove', kind: 'github', id: a.credentials[0].id }],
    ['credential', { command: 'save', kind: 'github', label: 'Personal', value: dummy }],
    ['service', { type: 'import' }],
    ['automation', { id: flow, action: 'run' }],
    ['revoke', p.id],
  ]
  const reasons = {
    automation: /Check the selected item|in this profile|policy/i,
    media: /Disabled in this library · attachments/i,
    legacyReview: /Importing an earlier library is disabled here/i,
  }
  for (const [cmd, v] of denied)
    await assert.rejects(
      () => work.hostCall(cmd, v),
      reasons[cmd] ?? /policy|in this profile|unavailable|blocked/i,
      cmd,
    )
  assert.ok(!existsSync(join(root, 'Profiles/Work/Keys/openai.dpapi')))
  check(
    'Denied ' +
      denied.length +
      ' host requests for another profile or blocked actions, including Personal API key, connector and package paths.',
  )
  await call('automation', { id: flow, action: 'run' })
  await until(async () => !!(await state()).executions[0]?.end)
  const run = (await state()).executions[0]
  assert.equal(run.state, 'Completed')
  assert.equal(run.appId, p.id)
  const other = await work.state()
  assert.equal(other.executions.length, 0)
  assert.ok(!JSON.stringify(other).includes(p.id))
  check(
    'An explicitly run Personal background workflow completed while Work was visible. Work could neither run nor inspect it.',
  )
  const w = await work.call('create', {
    settings: { provider: 'copilot' },
    input: { text: 'Test the blocked Work connection', media: [] },
  })
  await until(async () => !(await work.state()).projects[0].active)
  const messages = (await work.call('studio', { id: w, limit: 10 })).messages
  assert.equal(messages.length, 1)
  assert.equal(messages[0].request.text, 'Test the blocked Work connection')
  assert.match(messages[0].response, /disabled in this library\. No credentials were loaded/i)
  assert.equal(messages[0].provider, 'copilot')
  assert.equal(messages[0].stage, 'failure')
  await work.click('Library')
  await work.page.locator('.tile').first().click()
  await work.page
    .getByText(/disabled in this library\. No credentials were loaded/i)
    .first()
    .waitFor()
  await work.shot('work-blocked')
  await work.call('draft', { id: w, input: { text: 'Work only', media: [] } })
  await personal.page.bringToFront()
  assert.ok(await personal.page.isVisible('header'))
  await delay(500)
  a = await state()
  assert.equal(a.projects.length, 1)
  assert.equal(a.projects[0].queue.length, 1)
  assert.ok(a.projects[0].paused)
  assert.equal(a.projects[0].input.text, 'Personal unsent input')
  assert.ok(!JSON.stringify(a).includes('Work only'))
  await assert.rejects(() => call('source', { id: w }), /in this profile/i)
  check(
    'Blocked Work Copilot retained prompt. No personal fallback. Returned to Personal with draft, attachment and queue held.',
  )
  assert.equal(a.credentials[0].label, 'Private connection')
  await call('credential', { command: 'remove', kind: 'github', id: a.credentials[0].id })
  await call('key', { command: 'remove' })
  await assert.rejects(() => call('runtime', { id: p.id, route }), /changed/i)
  check('Removing credentials invalidates the old route.')
  writeFileSync('evidence/profiles.json', JSON.stringify(proof, null, 2))
} finally {
  await work?.close()
  await personal.app.close()
}
const confirm = new Registry(policyFor('Personal', root))
assert.equal(confirm.read(p.id, 'installed', 'personalJob'), 'Personal only')
confirm.close()
