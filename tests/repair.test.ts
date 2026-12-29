import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, readFileSync, existsSync, appendFileSync } from 'node:fs'
import { Registry, dayMs } from '../src/core/registry'
import { StudioService } from '../src/core/studio'
import { guardVersion } from '../src/core/host-version'
import { Gateway } from '../src/agents'
import { policyFor } from '../src/core/policy'
import { hashSource } from '../src/core/build'
import { starter } from '../src/shared/project'
import type { Turn } from '../src/shared/agent'

function harness(t: TestContext, capture: () => Promise<undefined> = async () => undefined) {
  const dir = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-repair-'))
  const db = new Registry(policyFor('Personal', dir)),
    agent = new Gateway(join(dir, 'Agents'), db.policy)
  const noop = () => {}
  const studio = new StudioService(db, agent, {
    compiler: resolve('node_modules/@esbuild/win32-x64/esbuild.exe'),
    cwd: dir,
    dir: resolve('src/sdk'),
    check: async () => ['fixture mount'],
    changed: noop,
    stream: noop,
    capture,
    refresh: async () => {},
  })
  const idle = async () => {
    for (let i = 0; i < 500 && studio.busy; i++) await new Promise((r) => setTimeout(r, 40))
    assert.ok(!studio.busy)
  }
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { db, agent, studio, idle }
}
const broken = 'Draft\n<<<app.tsx>>>\nfunction App(){return <article> }\n<<<end>>>'
const fixed = 'Fixed\n<<<app.tsx>>>\nfunction App(){return <article>Test</article>}\n<<<end>>>'
test('a failed transform returns its diagnostics once and never replaces an existing working draft on repeat failure', async (t) => {
  const { db, agent, studio, idle } = harness(t)
  const sent: Omit<Turn, 'cwd'>[] = []
  agent.turn = async (request) => {
    sent.push(request)
    return sent.length === 2 ? fixed : broken
  }
  const id = studio.create({ text: 'Fixture app', media: [] }, { provider: 'codex' })
  await idle()
  assert.equal(sent.length, 2)
  assert.match(sent[1].prompt, /host rejected that result:.*TypeScript validation/)
  assert.equal(sent[1].provider, sent[0].provider)
  const p = db.require('project', id)
  assert.ok(p.draftHash)
  assert.equal(db.all('message', id)[0].stage, 'complete')
  db.release(id, p.draftHash)
  studio.send(id, { text: 'Malformed fixture', media: [] })
  await idle()
  assert.equal(sent.length, 4)
  assert.equal(db.all('message', id)[0].stage, 'failure')
  assert.equal(db.require('project', id).draftHash, p.draftHash)
  assert.equal(db.require('project', id).installed?.hash, p.draftHash)
})
test('an exhausted native session leaves its queue held, with no route changes or automatic retry', async (t) => {
  const { db, agent, studio, idle } = harness(t)
  const calls: string[] = []
  agent.turn = async (r) => {
    calls.push(r.provider)
    throw Error('Copilot quota exhausted.')
  }
  const id = studio.create(
    { text: 'Original brief', media: [] },
    { provider: 'copilot', identity: 'test@github.com' },
  )
  studio.send(id, { text: 'Queued message', media: [] })
  await idle()
  assert.deepEqual(calls, ['copilot'])
  assert.equal(db.all('message', id)[0].request.text, 'Original brief')
  const p = db.require('project', id)
  assert.ok(p.paused && p.queue[0].route?.identity === 'test@github.com')
  assert.equal(p.queue[0].text, 'Queued message')
  assert.equal(p.queue[0].route?.keyId, undefined)
})
test('automatic expiry releases unused bundles and materialized files while preserving local edits', (t) => {
  const { db } = harness(t),
    id = db.add('Fixture', { provider: 'codex' }).id
  const paths: string[] = [],
    hashes: string[] = []
  for (let i = 0; i < 3; i++) {
    const source = { ...starter, css: '.test{z-index:' + i + '}' }
    const b = { source, hash: hashSource(source), js: '/* test */' }
    db.publishDraft(id, b, 'Version')
    hashes.push(b.hash)
    paths.push(join(db.materialize(id, b), 'app.tsx'))
  }
  appendFileSync(paths[1], '\n// local change')
  const later = Date.now() + 32 * dayMs
  db.purge(later)
  assert.ok(!existsSync(paths[0]))
  assert.throws(() => db.bundle(hashes[0]))
  assert.ok(readFileSync(paths[1], 'utf8').includes('local change'))
  assert.ok(existsSync(paths[2]))
  db.archive(id, true)
  assert.ok(!existsSync(paths[2]) && existsSync(paths[1]))
})
test('a later version can upgrade a profile but older hosts cannot reopen it for writing', (t) => {
  const { db } = harness(t)
  const path = db.policy.storage
  guardVersion(path, '1.2.0')
  guardVersion(path, '1.2.0')
  guardVersion(path, '1.10.0')
  assert.throws(() => guardVersion(path, '1.9.9'), /newer/)
  assert.equal(readFileSync(join(path, 'host-version.txt'), 'utf8'), '1.10.0')
})
test('recognizable credential text never enters a prompt, ticket or build', async (t) => {
  const { db, studio } = harness(t)
  const synthetic = 'sk-fixture-' + '123456'.repeat(4)
  assert.throws(() => studio.create({ text: synthetic, media: [] }, { provider: 'codex' }), /credential/)
  assert.equal(db.all('project').length, 0)
  const p = db.add('test', { provider: 'codex' })
  await assert.rejects(studio.manual(p.id, { ...starter, css: '/*' + synthetic + '*/' }), /credential/)
  assert.ok(!JSON.stringify(db.all('activity')).includes(synthetic))
  assert.ok(!db.require('project', p.id).draftHash)
})
test('screenshot failure after mount leaves a completed turn and a working draft', async (t) => {
  const { db, studio, agent, idle } = harness(t, async () => {
    throw Error('UnknownVizError')
  })
  let calls = 0
  agent.turn = async (r) => {
    calls++
    assert.ok(r.system.includes('lab.data.get'))
    assert.ok(!r.system.includes('lab.usage.codex()'))
    return fixed
  }
  const id = studio.create({ text: 'Build', media: [] }, { provider: 'codex' })
  await idle()
  assert.equal(calls, 1)
  const m = db.all('message', id)[0]
  assert.equal(m.stage, 'complete')
  assert.equal(db.require('project', id).draftHash, m.hash)
  assert.ok(m.hash && m.events.some((e) => e.title === 'Screenshot skipped' && !e.error))
  assert.ok(!JSON.stringify(m).includes('UnknownVizError'))
})
test('turning off attachments holds unsent files, allows editing or removal and blocks submission', (t) => {
  const { db, studio } = harness(t)
  const id = db.add('test', { provider: 'codex' }).id
  const media = [db.attach({ mime: 'text/plain', data: 'dGVzdA==', name: 'test.txt' })]
  studio.persist(id, { text: 'A', media })
  db.setPolicy('attachments', false)
  studio.persist(id, { text: 'B', media })
  assert.equal(db.require('project', id).input.text, 'B')
  assert.throws(() => studio.send(id, { text: 'B', media }), /Blocked/)
  studio.persist(id, { text: 'B', media: [] })
  assert.equal(db.require('project', id).input.media.length, 0)
  assert.throws(() => studio.persist(id, { text: 'B', media }), /off/)
})

test('removing a Studio API route interrupts the active turn, holds queued requests and keeps raw prompts out of Activity', async (t) => {
  const { db, studio, agent, idle } = harness(t)
  const keyId = 'f60b0d46-5318-462a-8459-844660000000',
    marker = 'Private notes for a client meeting'
  let valid = true,
    calls = 0
  agent.validate = () => {
    if (!valid) throw Error('Key removed')
  }
  agent.turn = async (r) => {
    calls++
    r.emit({
      kind: 'tool',
      text: 'Sensitive details',
      detail: 'Authorization: Bearer ' + 'example-'.repeat(4),
    })
    return new Promise((_, reject) =>
      r.signal.addEventListener('abort', () => reject(Error('Cancelled')), { once: true }),
    )
  }
  const id = studio.create(
    { text: marker, media: [] },
    { provider: 'copilot', keyId, model: 'gpt-separate' },
  )
  studio.send(id, { text: 'Second', media: [] })
  assert.equal(calls, 1)
  valid = false
  studio.invalidateKey(keyId)
  await idle()
  studio.queue({ id, action: 'resume' })
  const p = db.require('project', id)
  assert.ok(p.paused)
  assert.equal(p.queue[0].text, 'Second')
  assert.equal(p.queue[0].route?.keyId, keyId)
  assert.equal(db.all('message', id)[0].stage, 'stopped')
  assert.ok(!JSON.stringify(db.all('message', id)).includes('example-example-'))
  assert.ok(!JSON.stringify(db.all('activity')).includes(marker))
  assert.equal(calls, 1)
})

test('Studio serves PC Access to a storage brief, packages the native section, and never grants execution', async (t) => {
  const { db, agent, studio, idle } = harness(t)
  const replies: Omit<Turn, 'cwd'>[] = []
  const ps = 'Write-LabResult @{cores=[Environment]::ProcessorCount}'
  agent.turn = async (request) => {
    replies.push(request)
    return [
      'A local diagnostic with a review step.',
      '<<<manifest.json>>>',
      JSON.stringify({
        name: 'Custom diagnostics',
        sdkVersion: 2,
        capabilities: { required: ['pc.execute'] },
        pc: {
          operations: [
            {
              id: 'cores',
              runtime: 'powershell',
              access: 'read',
              purpose: 'Read logical CPU count',
              file: 'cpu.ps1',
            },
          ],
        },
      }),
      '<<<app.tsx>>>',
      'function App(){const [label,show]=useState("Check");return <button onClick={async()=>{try{const r=await lab.pc.execute("cores",{});show(r.simulated?"Simulation":JSON.stringify(r.data))}catch{show("Unavailable")}}}>{label}</button>}',
      '<<<styles.css>>>',
      'button{padding:10px}',
      '<<<pc/cpu.ps1>>>',
      ps,
      '<<<end>>>',
    ].join('\n')
  }
  const id = studio.create(
    {
      text: 'Build a Windows application that scans my computer, identifies large folders and helps me reclaim disk space. Add a CPU core check.',
      media: [],
    },
    { provider: 'codex' },
  )
  await idle()
  assert.equal(replies.length, 1)
  assert.match(replies[0].system, /<<<pc\/scan\.ps1>>>/)
  assert.match(replies[0].system, /lab\.pc\.execute/)
  assert.match(replies[0].system, /Write-LabResult/)
  assert.match(replies[0].system, /host approval/)
  assert.doesNotMatch(replies[0].system, /ExecutionPolicy Bypass/i)
  const p = db.require('project', id)
  assert.ok(p.draftHash)
  assert.equal(db.bundle(p.draftHash).source.native?.['cpu.ps1'], ps)
  db.release(id, p.draftHash)
  assert.equal(db.all('grant').length, 0)
})
