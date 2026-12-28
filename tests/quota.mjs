import { openFixture, importFixture, capture, wide } from './apps.mjs'
import { until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
const d = await openFixture('quota2')
try {
  await wide(d)
  await importFixture(d, 'Quota', true)
  await d.show('Quota', true)
  const run = (js) => d.guest('Quota', true, js)
  assert.equal(await run('document.body.innerText.includes("Example account")'), true)
  await until(() => run('!!document.querySelector(".graph")'))
  await capture(d, 'Quota', true, 'quota-v2')
  await d.native('studio-quota')
  assert.equal(
    await run('typeof lab.mcp + ":" + typeof lab.usage + ":" + typeof lab.storage'),
    'undefined:undefined:undefined',
  )
  await run('document.querySelector(".seg button").click()')
  await until(() => run('document.querySelector(".seg button").getAttribute("aria-pressed")==="true"'))
  await d.show('Quota', false)
  await delay(500)
  assert.equal(await d.guest('Quota', false, 'lab.settings.get("period")'), '30d')
  assert.equal(await d.guest('Quota', false, 'lab.testing.scenario()'), null)
  console.log('Quota imported, mounted, isolated, installed and launched.')
} finally {
  await d.app.close()
}
