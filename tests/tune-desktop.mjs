import { openFixture, capture, importFixture } from './apps.mjs'
import { control } from './flagship.mjs'
import { until, delay } from './electron.mjs'
import { testTree, contents } from './tune-fixtures.mjs'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const name = 'Tune my PC'
const d = await openFixture('tune-desktop')
const app = control(d, name)
const shot = async (label) => {
  await delay(550)
  assert.ok(
    await app.run(
      'document.querySelector("main").scrollWidth <= document.querySelector("main").clientWidth+1',
    ),
    'overflow in ' + label,
  )
  await capture(d, name, false, 'tune-' + label)
}
const frame = async (label) => {
  await delay(550)
  const screen = await d.app.evaluate(async ({ BrowserWindow }, name) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.title.startsWith(name))
    if (w)
      return (await w.webContents.capturePage())
        .resize({ width: w.getContentSize()[0] })
        .toPNG()
        .toString('base64')
  }, name)
  assert.ok(screen)
  writeFileSync(resolve('.local/tune-' + label + '.png'), Buffer.from(screen, 'base64'))
}
try {
  const t = testTree(d.root)
  const selected = t.valid(t.selected)
  const before = contents(join(selected, 'assets', '0-index.js'))
  for (const dir of ['pkg one', 'pkg two']) {
    const cache = join(t.dir, dir, 'npm-cache', '_cacache')
    const payload = Buffer.alloc(1_048_576, 73)
    const hex = createHash('sha512').update(payload).digest('hex')
    const folder = join(cache, 'content-v2', 'sha512', hex.slice(0, 2), hex.slice(2, 4))
    mkdirSync(folder, { recursive: true })
    mkdirSync(join(cache, 'index-v5'))
    writeFileSync(join(folder, hex.slice(4)), payload, { flag: 'wx' })
  }
  const known = t.known()
  await d.call('settings', { theme: 'Light', desktop: false })
  const id = await importFixture(d, name, true)
  await d.show(name, false)
  async function decision(op, choice = 'once', shot) {
    let a
    await until(async () => !!(a = (await d.state()).approvals.find((a) => a.appId === id)), 14000)
    assert.equal(a.pc?.operation, op)
    assert.equal(a.capability, 'pc.execute')
    assert.ok(!a.background && !a.metered && !a.pc.elevated)
    const params = JSON.parse(a.pc.parameters)
    if (op === 'scan') assert.deepEqual(params.paths, [t.dir])
    if (['review', 'recycle', 'restore'].includes(op))
      assert.deepEqual(
        params.items.map((x) => x.path),
        [selected],
      )
    if (shot) await frame(shot)
    await d.call('respond', { id: a.id, choice })
  }
  await app.wait('Quick check')
  await app.click('nav button[aria-label="Storage"]')
  await app.wait('Where’s my space going?')
  await shot('welcome')
  assert.ok(!(await d.state()).grants.some((g) => g.pc))
  await app.press('Find drives & folders')
  await decision('volumes', 'deny')
  await app.wait('PC Access was declined')
  await d.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, t.dir)
  await app.click('button[aria-label="Dismiss error"]')
  await delay(350)
  await app.press('Choose folder')
  await delay(350)
  await until(
    async () =>
      (await app.has('Start scan')) ||
      (await d.state()).approvals.some((a) => a.appId === id && a.capability === 'pc.pickFolder'),
  )
  if (!(await app.has('Start scan'))) await app.review('pc.pickFolder', 'once')
  await app.wait('Start scan')
  await app.press('Start scan')
  await decision('scan', 'once', 'permission')
  await app.wait('Storage map', 60000)
  assert.ok(await app.has(known.files + ' file entries'))
  await shot('map')
  await app.click('.map .cell:not(.misc)')
  await app.click('button[aria-label="Up one level"]')
  await app.press('Large files')
  await app.input('input[aria-label="Search paths"]', 'weights')
  await app.wait('weights.opaque')
  await d.call('settings', { theme: 'Dark' })
  await shot('dark')
  await app.click('button[aria-label="Clean up"]')
  await app.wait('Verify selection')
  await app.wait('npm cache maintenance')
  assert.equal(await app.run('document.querySelector(".cacheTools").open'), false)
  assert.equal(await app.run('document.querySelectorAll(".cacheTools .npmCheck").length'), 2)
  await app.click('.cacheTools summary')
  await app.click('.npmCheck button')
  await app.wait('Type VERIFY')
  assert.equal(await app.run('document.querySelector("dialog button.primary").disabled'), true)
  await app.press('Cancel')
  await app.click('.cacheTools summary')
  assert.equal((await d.state()).approvals.length, 0)
  await app.click('input[aria-label="Select Transit tools Build output"]')
  await app.click('.opTitle')
  await shot('candidates')
  await d.call('settings', { theme: 'Light' })
  await app.press('Verify selection')
  await decision('review')
  await app.wait('Move to Recycle Bin', 65000)
  assert.ok(existsSync(selected))
  await shot('confirm')
  await app.click('dialog input[type="checkbox"]')
  assert.equal(await app.run('document.querySelector("dialog button.danger").disabled'), true)
  await app.click('dialog input[type="checkbox"]')
  await app.press('Move to Recycle Bin')
  await decision('recycle', 'once', 'removal')
  await app.wait('Restore from Recycle Bin', 60000)
  assert.ok(!existsSync(selected))
  assert.ok(existsSync(t.outsideFile) && existsSync(t.original))
  await shot('receipt')
  await d.close(name)
  await d.show(name, false)
  await app.wait('Restore from Recycle Bin')
  await app.press('View map')
  await app.wait('Saved map')
  await app.wait('Adjusted for your cleanup')
  assert.ok(!(await d.state()).approvals.length)
  await app.click('button[aria-label="Clean up"]')
  await app.wait('npm cache maintenance')
  assert.equal(
    await app.run('!!document.querySelector(`input[aria-label="Select Transit tools Build output"]`)'),
    false,
  )
  await app.click('button[aria-label="History"]')
  await app.wait('Restore from Recycle Bin')
  await app.press('Restore from Recycle Bin')
  await decision('restore')
  await app.wait('Restored 1 of 1', 60000)
  assert.equal(contents(join(selected, 'assets', '0-index.js')), before)
  assert.ok(!(await app.has('Restore from Recycle Bin')))
  await shot('restored')
  await app.press('Rescan locations')
  await decision('scan')
  await app.wait('Storage map', 60000)
  await app.click('button[aria-label="Performance"]')
  await app.press('Windows & update details')
  await decision('health')
  await app.wait('Processes ·', 65000)
  await shot('checkup')
  await d.app.evaluate(({ BrowserWindow }, name) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.title.startsWith(name))
    w.setSize(645, 570)
  }, name)
  await delay(550)
  await app.click('button[aria-label="Storage"]')
  await shot('small')
  assert.ok(!(await d.state()).grants.some((g) => g.pc))
  console.log(
    'PASS Desktop · decline, scan, drill-down, search, one target, review, recycle, reopen, restore, rescan, Windows checkup. File bytes and exclusions verified.',
  )
} catch (error) {
  console.error(await app.run('document.body.innerText.slice(0,980)').catch(() => null))
  await capture(d, name, false, 'tune-error').catch(() => {})
  throw error
} finally {
  await d.app.close()
}
