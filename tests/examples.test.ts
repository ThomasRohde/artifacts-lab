import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { archive, compile, hashSource, unpack } from '../src/core/build'
import { migrationPlan } from '../src/core/semantic'
import { platform } from './platform'
import { dayMs } from '../src/core/registry'
import type { Source } from '../src/shared/project'
const compiler = resolve('node_modules/@esbuild/win32-x64/esbuild.exe')
const original = (name: string) => readFileSync(resolve('examples', name + '.artifact.json'), 'utf8')
for (const name of ['Daybreak', 'Daybreak-edited', 'Surprise', 'Lookout', 'Margin', 'Ferry-board']) {
  test('v2 example package imports, compiles and round-trips · ' + name, async () => {
    const exported = readFileSync(resolve('examples/v2', name + '.artifact.json'), 'utf8')
    const source = unpack(exported)
    assert.equal(source.manifest.sdkVersion, 2)
    const result = await compile(source, compiler, process.cwd())
    assert.equal(result.hash, JSON.parse(exported).hash)
    assert.deepEqual(JSON.parse(archive(source)), JSON.parse(exported))
  })
  if (name === 'Ferry-board') continue
  test('v1 source round trip and conversion report · ' + name, async () => {
    const text = original(name),
      before = unpack(text)
    assert.deepEqual(JSON.parse(text), JSON.parse(archive(before)))
    await assert.rejects(compile(before, compiler, process.cwd()))
    const proposal = await migrationPlan(before)
    assert.equal(proposal.source.manifest.sdkVersion, 2)
    assert.equal(proposal.source.manifest.dataVersion, before.manifest.dataVersion)
    assert.deepEqual(before, unpack(text))
    if (name === 'Lookout') {
      assert.equal(proposal.counts.review, 3)
      assert.match(proposal.source.tsx, /lab\.system\.resources\(\)/)
      assert.ok(proposal.review.every((r) => r.includes('lab.jobs')))
      await assert.rejects(compile(proposal.source, compiler, process.cwd()), /jobs/)
    } else if (name === 'Margin') {
      assert.ok(proposal.checks.length)
      assert.match(proposal.source.tsx, /includedOnly:true/)
      await assert.rejects(compile(proposal.source, compiler, process.cwd()), /TypeScript/)
    } else {
      assert.equal(proposal.counts.review, 0)
      assert.deepEqual(proposal.checks, [])
      const bundle = await compile(proposal.source, compiler, process.cwd())
      assert.equal(bundle.hash, hashSource(unpack(archive(proposal.source))))
      assert.notEqual(bundle.hash, JSON.parse(text).hash)
    }
  })
}
test('migration editor keeps comments, user text and shadowed identifiers and blocks ambiguous calls', async () => {
  const source = unpack(original('Daybreak'))
  source.tsx = `// lab.storage.remove("untouched")
function helper(lab:{storage:{get:()=>string}}){return lab.storage.get()}
const s='lab.storage.get'
function App(){
 const key='key'
 async function use(){
  const file=await lab.files.openText()
  if(file)await lab.files.saveText(file.name,file.text)
  await lab.notify("Result",s)
  const data=await lab.storage.get<string>(key)
  await lab.clipboard.write(data||s)
  return lab.web.text('https://example.com')
 }
 return <h1>Test</h1>
}`
  const plan = await migrationPlan(source)
  assert.deepEqual(plan.checks, [])
  assert.match(plan.source.tsx, /return lab\.storage\.get\(\)/)
  assert.match(plan.source.tsx, /const s='lab\.storage\.get'/)
  assert.match(plan.source.tsx, /lab\.data\.get<string>/)
  assert.match(plan.source.tsx, /finally\{await lab\.files\.release/)
  assert.deepEqual(plan.source.manifest.capabilities?.optional, [
    'files.read',
    'files.pick',
    'files.save',
    'notifications.show',
    'clipboard.writeText',
    'web.text',
  ])
  source.tsx = 'function App(){const x=lab;const k=lab["storage"];return <h1/>}'
  assert.ok((await migrationPlan(source)).review.length >= 2)
})
const fixture = (source: Source) => ({ source, hash: hashSource(source), js: '/* never load */' })
test('source, distinct installed version and values survive retirement, time expiry, failed recovery and rollback', async (t) => {
  const x = platform()
  t.after(x.close)
  const { db } = x
  const id = db.add('Old project', { provider: 'codex' }).id
  const base = fixture(unpack(original('Daybreak'))),
    draft = fixture(unpack(original('Daybreak-edited')))
  db.publishDraft(id, base, 'Old')
  const p = db.require('project', id)
  db.put('project', {
    ...p,
    installed: { manifest: base.source.manifest, hash: base.hash, at: 1, version: 2 },
    access: 'everyday',
  })
  db.publishDraft(id, draft, 'Latest edits')
  db.write(id, 'installed', 'key', { v: 7 })
  db.write(id, 'preview', 'sample', 9)
  db.put('grant', { appId: id, id: 'old', at: 10, action: 'permanent' })
  db.put('job', {
    appId: id,
    id: 'job',
    next: 0,
    enabled: true,
    name: 'Old job',
    server: 'old',
    tool: 'old',
    trigger: 'startup',
    args: {},
    key: 'key',
  })
  db.put('share', { id: 'share', owner: id, target: x.install(), key: 'key', write: true })
  db.protectLegacy(id)
  const before = db.require('project', id)
  assert.equal(before.upgrade?.keys, 1)
  assert.equal(before.upgrade?.previewKeys, 1)
  assert.equal(before.upgrade?.shares, 1)
  assert.equal(before.access, 'ask')
  assert.equal(db.get('job', 'job')?.enabled, false)
  assert.ok(!db.get('grant', 'old') && !db.get('share', 'share'))
  assert.equal(db.read(id, 'preview', 'sample'), null)
  assert.throws(() => db.release(id, draft.hash), /v1/)
  const clean = fixture((await migrationPlan(draft.source)).source)
  db.publishDraft(id, clean, 'Upgrade')
  assert.throws(() => db.release(id, clean.hash), /Preview/)
  db.release(id, clean.hash, undefined, false, undefined, clean.hash)
  db.write(id, 'installed', 'key', { v: 8 })
  db.purge(Date.now() + 90 * dayMs)
  assert.equal(db.checkOriginal(id).tsx, draft.source.tsx)
  const u = before.upgrade!
  assert.equal(db.bundle(u.installed!.hash).source.tsx, base.source.tsx)
  const sql = db.db,
    payload = sql.prepare('SELECT payload FROM blobs WHERE hash=?').get(u.data)!.payload
  sql.prepare('UPDATE blobs SET payload=? WHERE hash=?').run(Buffer.from('corrupt'), u.data)
  assert.throws(() => db.rollbackUpgrade(id))
  assert.deepEqual(db.read(id, 'installed', 'key'), { v: 8 })
  sql.prepare('UPDATE blobs SET payload=? WHERE hash=?').run(payload, u.data)
  const restored = db.rollbackUpgrade(id)
  assert.deepEqual(db.read(id, 'installed', 'key'), { v: 7 })
  assert.equal(restored.installed?.hash, base.hash)
  assert.equal(restored.draftHash, draft.hash)
  assert.equal(restored.upgrade!.accepted, undefined)
  assert.equal(db.all('grant', id).length, 0)
})
