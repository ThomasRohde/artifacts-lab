// Start the public v1.2.2 host, write through its actual SDK, then switch to the new host.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { desktop, inspector, isolated, until, delay } from './electron.mjs'
import { capture, importFixture, wide } from './apps.mjs'
import { control } from './flagship.mjs'
import { archive } from '../src/core/build.ts'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import assert from 'node:assert/strict'
const legacy = readFileSync('.local/legacy-host.path', 'utf8').trim()
assert.equal(dirname(legacy), resolve('.local'))
assert.match(basename(legacy), /^host122-\w+$/)
const root = isolated('migration2', { fresh: true })
const name = 'Daybreak'
const quota = 'Quota'
const sample = resolve('examples/Daybreak.artifact.json')
const original = JSON.parse(readFileSync(sample, 'utf8'))
const quota1 = {
  manifest: {
    name: quota,
    description: 'Synthetic 1.x usage project',
    icon: 'bars',
    tone: 'plum',
    dataVersion: 1,
    checks: ['h1'],
  },
  tsx: `function App(){
 const [n,set] = useState(0)
 useEffect(()=>{void lab.storage.get<number>('threshold').then(x=>set(x||75))},[])
 async function connect(){const info=await lab.usage.codex();return info.windows}
 return <LabPage title="Allowance history"><h1>Local alert {n}%</h1><button onClick={()=>void connect()}>Connect</button></LabPage>
 }`,
  css: '',
}
mkdirSync('out', { recursive: true })
const qPath = resolve('out', 'test-quota-v1.artifact.json')
writeFileSync(qPath, archive(quota1))
async function launch(old = false) {
  const host = await desktop(root, { args: old ? [legacy] : ['.'] })
  await host.page.waitForSelector('nav')
  return { ...host, ...inspector(host) }
}
const fixture = { alert: 68, rows: [{ date: '2026-12-24', percent: 39, service: 'Sample' }] }
let d = await launch(true)
const local = 'Roast log'
const localPath = resolve('out', 'test-private-v1.artifact.json')
writeFileSync(
  localPath,
  archive({ ...original.source, manifest: { ...original.source.manifest, name: local } }),
)
let id, qid, localId
try {
  assert.equal((await d.state()).version, '1.2.2')
  id = await importFixture(d, name, true, sample)
  qid = await importFixture(d, quota, true, qPath)
  localId = await importFixture(d, local, true, localPath)
  await d.show(local, false)
  await d.guest(local, false, 'lab.storage.set("favorite",true)')
  await d.guest(local, false, 'lab.settings.set("note","Private roast")')
  await d.close(local)
  await d.show(name, false)
  const c = control(d, name)
  await c.input('#brewName', 'Original roast')
  await c.click('#saveBrew')
  await c.wait('Brew saved')
  await c.run('lab.settings.set("note","First version")')
  await c.run('lab.storage.set("favorite",true)')
  await d.close(name)
  await d.show(quota, false)
  const q = control(d, quota)
  await q.run('lab.storage.set("threshold",68)')
  await q.run('lab.storage.set("observations",' + JSON.stringify(fixture.rows) + ')')
  await d.close(quota)
  await d.show(name)
  await d.guest(name, true, 'lab.storage.set("test","Private preview")')
  console.log('1.2.2 wrote a real brew, setting, preview test and synthetic Quota history.')
} finally {
  await d.app.close()
}
const seed = new Registry(policyFor('Personal', root))
try {
  seed.log('error', 'Previous build failed', 'Synthetic old failure', localId)
} finally {
  seed.close()
}
d = await launch()
try {
  const { page, call, click, project, guest } = d
  const go = async (name) => {
    await click('Library')
    await page.locator('.tileBody').filter({ hasText: name }).first().click()
    await d.button('Review in Studio').waitFor()
    const prompt = page.getByRole('dialog', { name: 'Open ' + name })
    assert.doesNotMatch(await prompt.innerText(), /TypeScript|lab\.|SDK|Build failed/)
    assert.equal(await d.button('Update & open').count(), 0)
    await d.shot('open-review', '.local')
    await click('Review in Studio')
    await page.locator('.migration').waitFor()
  }
  await wide(d, 1290, 870)
  const tile = page.locator('.tileBody').filter({ hasText: local }).first()
  await tile.click()
  await d.button('Update & open').waitFor()
  assert.equal(await page.locator('.migration').count(), 0)
  assert.equal(await guest(local, false, 'true'), null)
  assert.equal(await page.locator('.updateIntro').evaluate((el) => getComputedStyle(el).display), 'flex')
  await d.shot('open-private', '.local')
  await click('Later')
  const before = await project(local)
  assert.equal(before.installed.version, 1)
  assert.ok(!before.upgrade.accepted)
  const request = { id: localId, original: before.upgrade.source, version: before.installed.version }
  await assert.rejects(call('updateAndOpen', { ...request, original: 'wrong' }), /review/)
  await assert.rejects(call('updateAndOpen', { ...request, version: 999 }), /review/)
  await tile.click()
  await click('Update & open')
  await until(() => guest(local, false, '!!document.querySelector("#brewName")'), 30000)
  const updated = await project(local)
  assert.equal(updated.id, localId)
  assert.equal(updated.installed.version, 2)
  assert.equal(updated.upgrade.reviewed, updated.installed.hash)
  assert.equal(updated.access, 'ask')
  assert.equal((await d.state()).grants.filter((g) => g.appId === localId).length, 0)
  assert.equal(await guest(local, false, 'lab.data.get("favorite")'), true)
  assert.equal(await guest(local, false, 'lab.settings.get("note")'), 'Private roast')
  assert.equal(await guest(local, true, 'true'), null)
  await d.close(local)
  await until(async () => !(await d.state()).openIds.includes(localId))
  await until(async () => !(await tile.innerText()).includes('Needs attention'))
  assert.ok((await d.state()).activity.some((x) => x.appId === localId && x.kind === 'error'))
  await tile.click()
  await until(() => guest(local, false, 'lab.data.get("favorite")'))
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await d.close(local)
  console.log(
    'Library update and reopen retained the installed ID, data, settings and history. No Studio, prompts or grants.',
  )
  const p = await project(name)
  assert.equal(p.upgrade.source, original.hash)
  assert.equal(p.upgrade.keys, 3)
  assert.ok(p.upgrade.previewKeys)
  assert.deepEqual(await call('source', { id }), original.source)
  await assert.rejects(call('install', { id, desktop: false }), /SDK v1/)
  await call('launch', id)
  await click('Preview first')
  // Deliberate review still offers an isolated preview before the regular install flow.
  await until(() => guest(name, true, '!!document.querySelector("#brewName")'), 30000)
  await d.shot('upgrade', '.local')
  assert.equal(await guest(name, false, 'true'), null)
  assert.equal(await guest(name, true, 'lab.data.get("test")'), null)
  assert.equal(await guest(name, true, 'lab.data.get("brews")'), null)
  const draft = (await project(name)).draftHash
  await assert.rejects(call('install', { id, desktop: false }), /review this exact draft/)
  assert.equal((await project(name)).installed.hash, original.hash)
  await d.native('upgrade-preview')
  await click('Review & install')
  await page.getByText('Review the SDK v2 upgrade').waitFor()
  await d.shot('upgrade-approve', '.local')
  assert.ok(await d.button('Update').isDisabled())
  await page.getByRole('checkbox', { name: /I tried this preview/ }).check()
  await click('Update')
  await until(async () => (await project(name)).installed.hash === draft)
  assert.ok((await project(name)).upgrade.accepted)
  await d.show(name, false)
  const c = control(d, name)
  await c.wait('Original roast')
  assert.equal(await c.run('lab.settings.get("note")'), 'First version')
  await c.run('lab.data.set("favorite",false)')
  await c.input('#brewName', 'Second roast')
  await c.click('#saveBrew')
  await c.wait('Second roast')
  await capture(d, name, false, 'upgraded')
  await d.close(name)
  console.log(
    'Verified preview isolation, reviewed installation, preserved preferences and original brew.',
  )
  await go(quota)
  await page.getByText('Needs your review').waitFor()
  await d.shot('upgrade-review', '.local')
  const qOld = await project(quota)
  await assert.rejects(
    call('updateAndOpen', { id: qid, original: qOld.upgrade.source, version: qOld.installed.version }),
    /review/,
  )
  assert.doesNotMatch(await page.locator('.migration').innerText(), /TypeScript|lab\.|Line [0-9]/)
  const plan = await call('migration', qid)
  assert.ok(plan.review.some((x) => x.includes('lab.usage.codex')))
  await assert.rejects(
    call('prepareMigration', { id: qid, original: (await project(quota)).draftHash }),
    /review/,
  )
  await click('Draft a request')
  assert.match(await page.getByLabel('Studio prompt').inputValue(), /lab\.usage\.codex/)
  assert.ok(!(await project(quota)).active && !(await project(quota)).queue.length)
  await click('Edit conversion')
  await page.getByRole('textbox', { name: 'Source code' }).waitFor()
  await page.getByRole('textbox', { name: 'Source code' }).fill('function App(){return <unclosed>')
  await click('Build draft')
  await page.locator('.errorText.log').waitFor()
  await page.keyboard.press('Escape')
  assert.deepEqual(await call('source', { id: qid }), quota1)
  // Deliberately reviewed fixture mapping. Preserve prior data, never auto-bind the account.
  const manual = {
    ...plan.source,
    tsx: plan.source.tsx.replace(
      'const info=await lab.usage.codex();return info.windows',
      'const options=await lab.ai.usage.sources();return options.length',
    ),
  }
  await call('saveSource', { id: qid, source: manual })
  await until(() => guest(quota, true, '!!document.querySelector("h1")'))
  await call('install', { id: qid, desktop: false, reviewed: (await project(quota)).draftHash })
  await d.show(quota, false)
  const q = control(d, quota)
  await q.wait('Local alert 68%')
  assert.deepEqual(await q.run('lab.data.get("observations")'), fixture.rows)
  await d.close(quota)
  assert.deepEqual(
    await call('source', { id: qid, hash: (await project(quota)).upgrade.source }),
    quota1,
  )
  console.log(
    'Failed build preserved original. Unsent agent assistance and reviewed manual conversion retained synthetic Quota values and source.',
  )
  await d.show(name)
  await page.locator('button.appTitle').click()
  await click('Original and recovery')
  await d.shot('upgrade-recovery', '.local')
  await d.app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  await click('Restore original…')
  await page.getByText('Ready to convert').waitFor()
  assert.equal((await project(name)).installed.hash, original.hash)
  assert.equal(await guest(name, true, 'true'), null)
  await call('launch', id)
  assert.equal(await guest(name, false, 'true'), null)
  await d.button('Review in Studio').waitFor()
  assert.equal(await d.button('Update & open').count(), 0)
  await assert.rejects(
    call('updateAndOpen', { id, original: original.hash, version: p.installed.version }),
    /review/,
  )
  await click('Later')
  // A fresh v1 import never creates a running guest.
  const l = await importFixture(d, 'Lookout', false, resolve('examples', 'Lookout.artifact.json'))
  assert.equal((await call('migration', l)).review.length, 3)
  assert.ok(!(await project('Lookout')).installed)
} catch (e) {
  console.error((await d.page.locator('body').innerText()).slice(-1800))
  throw e
} finally {
  await d.app.close()
}
const db = new Registry(policyFor('Personal', root))
try {
  const old = db.checkOriginal(id)
  assert.deepEqual(old, original.source)
  assert.equal(db.read(id, 'installed', 'brews').length, 1)
  assert.equal(db.read(id, 'installed', 'favorite'), true)
  assert.equal(db.read(id, 'installed', 'settings.note'), 'First version')
  const checkpoint = db.all('version', id).find((v) => v.data && v.label === 'Before SDK v1 recovery')
  assert.ok(checkpoint)
  db.atomic(() => db.restoreSnapshot(id, checkpoint.data))
  assert.equal(db.read(id, 'installed', 'brews').length, 2)
  assert.equal(db.read(id, 'installed', 'favorite'), false)
  assert.deepEqual(db.read(qid, 'installed', 'observations'), fixture.rows)
  console.log(
    'Journey G passed. Rollback restored exact v1 source and values, saved the v2 draft and data, and left both legacy apps inert.',
  )
} finally {
  db.close()
}
