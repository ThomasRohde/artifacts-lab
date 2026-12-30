// Real renderer and Windows Shell. Never touch paths outside our own fixture.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { existsSync, mkdirSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs'
import { delay, until } from './electron.mjs'
import { openFixture, importFixture, capture } from './apps.mjs'
import { control } from './flagship.mjs'

const name = 'Tune my PC'
const d = await openFixture('tune-map-desktop'),
  app = control(d, name)
const closeReopen = async () => {
  await d.close(name)
  await d.show(name, false)
  await app.wait('Saved map')
  assert.equal((await d.state()).approvals.length, 0)
}
const shot = async (label) => {
  await delay(350)
  assert.ok(
    await app.run(
      'document.querySelector("main").scrollWidth<=document.querySelector("main").clientWidth+1',
    ),
  )
  assert.ok(
    await app.run(
      'Array.from(document.querySelectorAll(".mapMenu, dialog[open]")).every(n=>{const b=n.getBoundingClientRect();return b.left>=-1&&b.right<=innerWidth+1&&b.top>=-1&&b.bottom<=innerHeight+1})',
    ),
  )
  await capture(d, name, false, 'map6-' + label)
}
const right = async (selector) => {
  const pt = await app.run(
    '(()=>{const n=document.querySelector(' +
      JSON.stringify(selector) +
      ');if(!n)throw Error("Missing test control");n.scrollIntoView({block:"center"});const b=n.getBoundingClientRect();return {x:Math.floor(b.left+b.width*.5),y:Math.floor(b.top+b.height*.5)}})()',
  )
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp'])
    await app.run({ ...pt, type, button: 'right', clickCount: 1 })
  await until(() => app.run('!!document.querySelector("[role=menu]")'), 6000)
}
const key = async (keyCode) => {
  await app.run({ type: 'keyDown', keyCode })
  await app.run({ type: 'keyUp', keyCode })
  await delay(180)
}
const rowMenu = 'button[aria-label="Actions for Field notes"]'
const trash = 'button[role=menuitem][aria-label="Move to Recycle Bin"]'
const root = join(d.root, 'Design files')
const folder = join(root, 'Field notes')
const file = join(root, 'Project brief.pdf')
const state = join(folder, 'notes.md')
const more = join(root, 'Old exports', 'print.pdf')
const pin = 'A note that I made myself'
const create = (path, value) => {
  assert.ok(path.startsWith(root + '\\') && !path.includes('..'))
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, value, { flag: 'wx' })
}
let id
const decide = async (op, path, choice = 'once') => {
  let req
  await until(async () => !!(req = (await d.state()).approvals.find((a) => a.appId === id)), 14000)
  assert.equal(req.pc?.operation, op)
  assert.ok(!req.pc.elevated && !req.background && !req.metered)
  const args = JSON.parse(req.pc.parameters)
  if (op === 'scan') assert.deepEqual(args.paths, [root])
  else {
    assert.ok(path.startsWith(root + '\\'))
    assert.equal(op === 'recycle-item' ? args.path : args.items[0].path, path)
    if (op === 'recycle-item') assert.ok(args.key.length === 24 && args.stamp.length >= 32)
  }
  await d.call('respond', { id: req.id, choice })
}
try {
  create(file, Buffer.alloc(5 * 1024 * 1024, 23))
  create(state, pin)
  create(join(folder, 'package.json'), '{}')
  create(join(folder, 'images', 'plans.psd'), Buffer.alloc(8 * 1024 * 1024, 19))
  create(more, Buffer.alloc(3 * 1024 * 1024, 11))
  create(join(root, 'Photos', 'harbour.jpg'), Buffer.alloc(4 * 1024 * 1024, 15))
  create(join(root, 'Video', 'footage.mp4'), Buffer.alloc(2 * 1024 * 1024, 117))
  await d.call('settings', { theme: 'Light', desktop: false })
  id = await importFixture(d, name, true)
  await d.show(name, false)
  await app.wait('Quick check')
  await app.click('nav button[aria-label="Storage"]')
  await app.wait('Where’s my space going?')
  await d.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, root)
  await app.press('Choose folder')
  await until(
    async () =>
      (await app.has('Start scan')) ||
      (await d.state()).approvals.some((a) => a.appId === id && a.capability === 'pc.pickFolder'),
  )
  if (!(await app.has('Start scan'))) await app.review('pc.pickFolder', 'once')
  await app.press('Start scan')
  await decide('scan')
  await app.wait('Saved map', 30000)
  await closeReopen()
  await right('.map .cell[aria-label^="Field notes "]')
  await shot('context')
  await key('Escape')
  assert.equal(await app.run('!!document.querySelector(".mapMenu")'), false)
  await app.click(rowMenu)
  await app.press('Show details')
  await app.press('Move to Recycle Bin…')
  await app.wait('Check before moving')
  await app.wait('source code')
  await shot('warning')
  await app.press('Cancel')
  assert.ok(existsSync(state))
  assert.equal((await d.state()).approvals.length, 0)
  await right('.map .cell[aria-label^="Field notes "]')
  await app.click(trash)
  await app.press('Move to Recycle Bin')
  await decide('recycle-item', folder, 'deny')
  await app.wait('PC Access was declined')
  assert.ok(existsSync(state))
  await app.click('button[aria-label="Dismiss error"]')
  await app.press('Large files')
  await right('button[aria-label="Actions for Project brief.pdf"]')
  await app.click(trash)
  await app.press('Move to Recycle Bin')
  await decide('recycle-item', file)
  await app.wait('moved to the Recycle Bin.', 30000)
  assert.ok(!existsSync(file))
  assert.equal(
    await app.run('!!document.querySelector(`button[aria-label="Actions for Project brief.pdf"]`)'),
    false,
  )
  await shot('removed')
  await closeReopen()
  assert.equal(
    await app.run('!!document.querySelector(`button[aria-label="Actions for Project brief.pdf"]`)'),
    false,
  )
  await app.press('Folders')
  await app.click(rowMenu)
  await app.click(trash)
  await app.press('Move to Recycle Bin')
  await decide('recycle-item', folder)
  await app.wait('moved to the Recycle Bin.', 30000)
  assert.ok(!existsSync(folder) && existsSync(more))
  await app.press('Undo')
  await decide('restore', folder)
  await app.wait('Restored to the original location.', 30000)
  assert.equal(readFileSync(state, 'utf8'), pin)
  assert.ok(await app.run('!!document.querySelector(`' + rowMenu + '`)'))
  await app.click('button[aria-label="History"]')
  await app.run(
    '(()=>{const items=Array.from(document.querySelectorAll(".historyLine"));items.at(-2).click();return true})()',
  )
  await app.wait('Restore from Recycle Bin')
  await app.press('Restore from Recycle Bin')
  await decide('restore', file)
  await app.wait('Restored 1 of 1', 30000)
  await until(() => existsSync(file))
  await app.press('View map')
  await app.press('Large files')
  await until(() =>
    app.run('!!document.querySelector(`button[aria-label="Actions for Project brief.pdf"]`)'),
  )
  await app.press('Folders')
  appendFileSync(state, ' · changed after the scan')
  await app.run('document.querySelector(`' + rowMenu + '`).focus()')
  await key('Delete')
  await app.wait('Move to Recycle Bin?')
  await app.press('Move to Recycle Bin')
  await decide('recycle-item', folder)
  await app.wait('Nothing was moved.', 30000)
  assert.ok(existsSync(state))
  await shot('changed')
  await app.press('Cancel')
  await d.call('settings', { theme: 'Dark' })
  await d.app.evaluate(
    ({ BrowserWindow }, name) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.title.startsWith(name))
        .setSize(645, 570),
    name,
  )
  await delay(350)
  await right(rowMenu)
  await shot('small-menu')
  await app.click(trash)
  await shot('small-review')
  await app.press('Cancel')
  await app.press('Rescan')
  await decide('scan', undefined, 'deny')
  await app.wait('PC Access was declined')
  await closeReopen()
  // A larger real scan must round-trip through multiple lab.data calls.
  for (let i = 0; i < 640; i++)
    create(join(root, 'Index', 'Folder ' + i, 'sample ' + i + '.txt'), 'test')
  await app.press('Rescan')
  await decide('scan')
  await app.wait('Saved map', 30000)
  const index = await app.run('lab.data.get("tune-map-v1")')
  assert.ok(index.parts >= 2 && index.slot === 'b', JSON.stringify(index))
  await app.wait('647 file entries')
  await app.press('Large files')
  await closeReopen()
  await app.wait('647 file entries')
  assert.ok(
    await app.run('!!document.querySelector(`button[aria-label="Actions for Project brief.pdf"]`)'),
  )
  assert.equal((await app.run('lab.data.get("tune-map-v1")')).at, index.at)
  await app.press('Rescan')
  await decide('scan')
  await app.press('Stop')
  await until(
    async () =>
      !(await d.state()).approvals.length &&
      (await app.run('!document.querySelector(".progress .busyLine")')),
  )
  await closeReopen()
  assert.equal((await app.run('lab.data.get("tune-map-v1")')).at, index.at)
  // A v5 receipt with an excluded folder can be revisited without rescanning.
  const history = await app.run('lab.data.get("tune-operations")')
  const kept = {
    op: 'recycle',
    label: 'Recycled 0 of 1',
    at: Date.now(),
    items: 1,
    roots: [root],
    elapsed: 30,
    size: 42,
    receipt: {
      action: 'recycle',
      drives: [],
      rows: [
        {
          ok: false,
          path: folder,
          state: 'Kept',
          detail: 'The file list changed. Scan again.',
          local: 42,
          key: '',
          token: '',
        },
      ],
    },
  }
  await app.run('lab.data.set("tune-operations",' + JSON.stringify([kept, ...history]) + ')')
  await closeReopen()
  await app.click('button[aria-label="History"]')
  await app.wait('Recycled 0 of 1')
  await app.press('Review this item…')
  await app.wait('This item was kept during cleanup.')
  assert.ok(
    await app.run('document.querySelector("dialog").innerText.includes(' + JSON.stringify(folder) + ')'),
  )
  await app.press('Cancel')
  assert.ok(existsSync(state))
  assert.equal((await d.state()).approvals.length, 0)
  await app.press('View map')
  await app.press('Scan details')
  await app.press('Forget saved map…')
  await app.press('Forget map')
  await app.wait('Where’s my space going?')
  await delay(700)
  await d.close(name)
  await d.show(name, false)
  await app.wait('Where’s my space going?')
  assert.ok(!(await app.run('lab.data.keys()')).some((k) => k.startsWith('tune-map-v1')))
  await app.click('button[aria-label="History"]')
  await app.wait('Restored 1 of 1')
  assert.ok(existsSync(file) && existsSync(folder) && existsSync(more))
  assert.ok(!(await d.state()).grants.some((g) => g.pc))
  console.log(
    'PASS Actual right click, keyboard, menu, detail, decline, file and project recycle, multi-part saved map, two restores, stale target, rescan denial & cancellation, kept item re-review, forget map retained history.',
  )
} catch (error) {
  console.warn(await app.run('document.body.innerText.slice(0,1250)').catch(() => null))
  await capture(d, name, false, 'map6-error').catch(() => {})
  throw error
} finally {
  await d.app.close()
}
