import { delay, until } from './electron.mjs'
import { openFixture, importFixture } from './apps.mjs'
import { control } from './flagship.mjs'
import { resolve } from 'node:path'
import { archive, hashSource, unpack } from '../src/core/build.ts'
import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const test = await openFixture('journey2')
const dir = test.root
const fixture = (name) => unpack(readFileSync('examples/v2/' + name + '.artifact.json', 'utf8'))
const day = fixture('Daybreak')
const field = { type: 'string', maxLength: 100 }
day.manifest.publishes = [
  {
    kind: 'dataset',
    id: 'brews.names',
    title: 'Brew names',
    description: 'Titles only',
    version: 1,
    writable: true,
    schema: {
      type: 'object',
      properties: { title: field },
      required: ['title'],
      additionalProperties: false,
    },
  },
]
day.manifest.capabilities.optional = ['datasets.publish']
const reader = fixture('Margin')
reader.manifest.capabilities.optional.push('datasets.read', 'datasets.write')
const add = async (s) => {
  const name = s.manifest.name
  const dest = resolve('.local/test-' + name + '.artifact.json')
  writeFileSync(dest, archive(s))
  await importFixture(test, name, true, dest)
  await test.close(name)
}
const { app, page, click, button, call, ready, native, shot, state } = test
const { show, project, guest, close, input, press } = test
const report = {}
const name = 'Daybreak',
  brew = 'North Harbour'
const live = (action) => guest(name, false, action)
const preview = (action) => guest(name, true, action)
try {
  await ready()
  for (const s of [day, reader, fixture('Surprise'), fixture('Lookout')]) await add(s)
  const p = await project(name)
  const id = p.id
  assert.equal(p.installed.hash, hashSource(day))
  await show(name)
  await show(name, false)
  await input(name, false, '#beans', '23')
  await input(name, false, '#brewName', brew)
  await until(() => live('document.body.innerText.includes("368")'))
  if (!(await live('!!document.querySelector(".db-recipe h3")'))) await press(name, false, 'Save brew')
  await until(() => live('document.querySelector(".db-recipe h3")?.textContent==="North Harbour"'))
  const read = 'lab.data.get("brews")'
  const saved = await live(read)
  assert.ok(saved.some((x) => x.name === brew))
  assert.ok(!JSON.stringify(await preview(read)).includes(brew))
  report.storage = '23 g at 1:16 gave 368 g. Private brew persisted in the installed app only.'
  await native('daybreak-saved', name)
  const sandbox = await live(
    '({node:typeof process,importer:typeof require,desktop:typeof desktop,fetching:typeof fetch})',
  )
  assert.equal(sandbox.node, 'undefined')
  assert.equal(sandbox.importer, 'undefined')
  assert.equal(sandbox.desktop, 'undefined')
  report.guest = sandbox
  await show('Margin', false)
  const margin = (code) => guest('Margin', false, code)
  assert.equal(await margin(read), null)
  const other = await project('Margin')
  const provider = control(test, name),
    consumer = control(test, 'Margin')
  const rows = saved.map((x) => ({ title: x.name }))
  const publish = live('lab.datasets.publish({name:"brews.names",rows:' + JSON.stringify(rows) + '})')
  await provider.review('datasets.publish')
  await publish
  const [ref] = await margin('lab.datasets.list()')
  assert.equal(ref.name, 'brews.names')
  assert.equal(ref.permitted, false)
  const table = 'lab.datasets.open("brews.names",1,' + JSON.stringify(ref.provider) + ')'
  const requested = margin(table + '.read()')
  await consumer.review('datasets.read')
  const data = await requested
  assert.deepEqual(data.rows, rows)
  const append = () =>
    margin(table + '.write([{title:"Consumer row"}],' + data.revision + ',"append").catch(e=>e.code)')
  const denied = append()
  await consumer.review('datasets.write', 'deny')
  assert.equal(await denied, 'DENIED')
  const accepted = append()
  await consumer.review('datasets.write', 'allow')
  assert.equal((await accepted).revision, data.revision + 1)
  assert.deepEqual((await margin(table + '.read()')).rows, [...rows, { title: 'Consumer row' }])
  assert.deepEqual(await live(read), saved)
  const windowId = () =>
    app.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Margin')?.id,
    )
  const receiver = await windowId()
  await call('withdraw', { owner: id, name: 'brews.names' })
  await until(async () => await margin('!!document.querySelector("#original")'))
  assert.deepEqual(await margin('lab.datasets.list()'), [])
  assert.equal(await windowId(), receiver)
  await close('Margin')
  report.sharing =
    'Private by default. Published names only. Confirmed read, denied then granted write to shared copy, withdrawal and refresh in the same window.'
  await call('yolo', { id, on: true })
  assert.ok((await state()).yolo.includes(id))
  assert.ok(!(await state()).yolo.includes(other.id))
  await close(name)
  assert.ok(!(await state()).yolo.length)
  report.yolo = 'Closed with its own window'
  await show(name, false)
  assert.deepEqual(await live(read), saved)
  const select = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Daybreak')
    const menu = w.getMenu?.()
    const item = menu?.items[0]?.submenu?.items.find((i) => i.label === 'Select element to improve')
    if (!item) return false
    item.click(undefined, w, {})
    return true
  })
  if (!select) {
    await live({ type: 'keyDown', keyCode: 'E', modifiers: ['control', 'shift'] })
    await live({ type: 'keyUp', keyCode: 'E', modifiers: ['control', 'shift'] })
  }
  await until(() => live('document.documentElement.hasAttribute("data-lab-pick")'), 5000)
  await live('document.querySelector("#notebookTitle").click()')
  await until(async () => (await project(name)).input.selection?.path === '#notebookTitle')
  await page.getByText('Running app.png', { exact: true }).waitFor()
  await native('from-running-app')
  const picked = (await project(name)).input
  assert.equal(picked.media.at(-1)?.name, 'Running app.png')
  report.installedEdit = picked.selection
  await call('draft', { id, input: { text: '', media: [] } })
  await click('Library')
  const edited = fixture('Daybreak-edited')
  edited.manifest = day.manifest
  edited.css += '\n#calcTitle {color:#853622!important}'
  await call('saveSource', { id, source: edited })
  await show(name)
  await click('Version history')
  await page.getByPlaceholder('Checkpoint name').fill('Before install test')
  await click('Save')
  await page.getByText('Before install test').first().waitFor()
  await click('Close')
  const before = await preview('document.querySelector("#calcTitle").outerHTML')
  const prior = (await project(name)).draftHash
  await click('Edit source')
  const code = page.getByLabel('Source code')
  const valid = await code.inputValue()
  await code.fill('function App() { return <article> }')
  await click('Build draft')
  await page.locator('dialog .errorText').waitFor()
  await shot('build-failed')
  assert.equal((await project(name)).draftHash, prior)
  assert.equal((await project(name)).installed.hash, p.installed.hash)
  assert.equal(await preview('document.querySelector("#calcTitle").outerHTML'), before)
  await code.fill(valid)
  await click('Build draft')
  await page.locator('dialog').waitFor({ state: 'hidden', timeout: 16000 })
  assert.equal((await project(name)).draftHash, prior)
  report.recovery =
    'Real compiler error left last preview and installed version active. Rebuild succeeded.'
  await click('Update app')
  await until(async () => (await project(name)).installed.version === p.installed.version + 1)
  await until(() =>
    live(
      'lab.env.version===' +
        String(p.installed.version + 1) +
        '&&!!document.querySelector("#calcTitle")',
    ).catch(() => false),
  )
  assert.deepEqual(await live(read), saved)
  const installedColor = await live('getComputedStyle(document.getElementById("calcTitle")).color')
  const history = (await call('studio', { id, limit: 10 })).versions
  const older = history.find((v) => v.kind === 'release' && v.hash === p.installed.hash)
  assert.ok(older.data)
  await click('Version history')
  await shot('rollback')
  await button('Roll back').first().click()
  await until(async () => (await project(name)).installed.hash === p.installed.hash)
  await until(() =>
    live(
      'lab.env.version===' +
        String(p.installed.version + 2) +
        '&&!!document.querySelector("#calcTitle")',
    ).catch(() => false),
  )
  assert.deepEqual(await live(read), saved)
  assert.notEqual(
    await live('getComputedStyle(document.getElementById("calcTitle")).color'),
    installedColor,
  )
  assert.equal((await project(name)).draftHash, prior)
  assert.deepEqual(await live(read), saved)
  report.rollback = 'Rolled back original version while preserving draft and North Harbour brew.'
  const paths = JSON.parse(readFileSync(join(dir, 'Profiles/Personal/Links', p.id + '.json'), 'utf8'))
  const shortcut = await app.evaluate(({ shell }, file) => shell.readShortcutLink(file), paths[0])
  report.shortcut = {
    profileBound: shortcut.args.includes('--lab-profile=Personal'),
    appBound: shortcut.args.includes(p.id),
    distinctId: shortcut.appUserModelId,
  }
  await close(name)
  await click('Library')
  await call('settings', { theme: 'Dark' })
  await delay(350)
  await show('Typecase')
  await native('studio-Surprise')
  await click('Phone preview')
  await delay(300)
  await native('phone-preview')
  await click('Fit preview')
  await click('Library')
  await shot('library-dark')
  await call('settings', { theme: 'Light' })
  await delay(250)
  await shot('library')
  console.log(report)
} catch (e) {
  console.error(String(e.stack || e).slice(0, 1000))
  await shot('lifecycle-failure', '.local').catch(() => {})
  process.exitCode = 1
} finally {
  writeFileSync('evidence/lifecycle.json', JSON.stringify(report, null, 2))
  await app.close()
}
