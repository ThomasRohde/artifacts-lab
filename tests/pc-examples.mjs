import { openFixture, capture } from './apps.mjs'
import { control } from './flagship.mjs'
import { until, delay } from './electron.mjs'
import { resolve } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const d = await openFixture('pc-examples')
mkdirSync('.local', { recursive: true })
try {
  await d.app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 })
  })
  const first = await d.call('example', { name: 'processes', install: true }),
    name = 'Process Lens'
  await d.show(name, false)
  const a = control(d, name)
  await a.wait('Take snapshot')
  await a.press('Take snapshot')
  await until(async () => (await d.state()).approvals.some((x) => x.pc))
  await delay(550)
  const screen = await d.app.evaluate(async ({ BrowserWindow }, name) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.title.includes(name))
    if (w) return (await w.webContents.capturePage()).resize({ width: 980 }).toPNG().toString('base64')
  }, name)
  if (screen) writeFileSync(resolve('.local/pc-review.png'), Buffer.from(screen, 'base64'))
  const one = await a.review('pc.execute')
  assert.equal(one.pc.operation, 'sample')
  await a.wait('processes observed', 45000)
  const count = await a.run('document.querySelectorAll(".row").length')
  assert.ok(count > 0)
  await capture(d, name, false, 'pc-processes')
  const second = await d.call('example', { name: 'toolbox', install: true })
  assert.notEqual(first, second)
  await d.show('Toolbox', false)
  const b = control(d, 'Toolbox')
  await b.wait('Toolbox')
  await b.click('button[aria-label="Check Node.js"]')
  const two = await b.review('pc.execute', 'deny')
  assert.notEqual(one.action, two.action)
  await b.wait('Access denied')
  await b.click('button[aria-label="Check Node.js"]')
  await b.review('pc.execute', 'once')
  await until(() => b.run('/v[0-9]+\\.[0-9]+\\.[0-9]+/.test(document.body.innerText)'))
  await delay(700)
  await capture(d, 'Toolbox', false, 'pc-toolbox')
  const all = (await d.state()).grants.filter((g) => g.pc)
  assert.equal(all.length, 1)
  assert.equal(all[0].appId, first)
  console.log(
    'PASS Two bundled apps, separate program approval, decline and real node.exe --version. Observed processes:',
    count,
  )
} finally {
  await d.app.close()
}
