// Capture the original generated apps. Uses only the disposable live-journey database.
import { desktop, delay, isolated, inspector, until } from './electron.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = isolated('journey')
const d = await desktop(dir, { args: ['.', '--force-device-scale-factor=1'] })
const { app, page, click, call, ready, native, shot, state } = d
const { show, project, guest, close, input } = inspector(d)
try {
  await ready()
  const s = await state()
  assert.deepEqual(s.projects.map((p) => p.manifest.name).sort(), [
    'Daybreak',
    'Lookout',
    'Margin',
    'Typecase',
  ])
  for (const p of s.projects)
    if (p.pinned !== ['Daybreak', 'Margin'].includes(p.manifest.name)) await call('pin', p.id)
  for (const a of s.activity.filter((a) => a.kind === 'error' && a.title === 'Local build failed'))
    await call('dismiss', a.id)
  await call('settings', { theme: 'Light' })
  await delay(500)
  await shot('library')
  await click('Toggle appearance')
  await delay(500)
  await shot('library-dark')
  await show('Typecase')
  await input('Typecase', true, '#labelText', 'NORD')
  await input('Typecase', true, '#startNumber', '173')
  const labels = () =>
    guest('Typecase', true, '[...document.querySelectorAll(".ticket")].map(n=>n.getAttribute("aria-label"))')
  await until(async () => /179/.test((await labels())?.at(-1)))
  const names = await labels()
  assert.equal(names.length, 7)
  names.forEach((v, i) => {
    assert.ok(v.includes('NORD'))
    assert.ok(v.includes(String(173 + i)))
  })
  writeFileSync('evidence/labels.json', JSON.stringify(names, null, 2))
  console.log(names)
  await native('gallery-Typecase')
  await click('Phone preview')
  await delay(350)
  await native('gallery-phone')
  await click('Library')
  await click('Toggle appearance')
  await delay(350)
  for (const name of ['Lookout', 'Margin', 'Daybreak']) {
    await show(name)
    await delay(650)
    await native('gallery-' + name)
    if (name === 'Daybreak') {
      await page.getByText('Compare', { exact: true }).first().click()
      await page.locator('dialog').waitFor()
      await shot('comparison')
      await click('Close')
      await click('Version history')
      await shot('history')
      await click('Close')
    }
    await click('Library')
  }
  await click('Activity')
  await shot('activity-final')
  await click('Connections')
  await shot('connections-final')
  await click('Library')
  await show('Daybreak', false)
  assert.ok(
    (await guest('Daybreak', false, 'lab.storage.get("brews")')).some((x) => x.name === 'North Harbour'),
  )
  await native('gallery-installed', 'Daybreak')
  await close('Daybreak')
  console.log('Verified four original apps, seven live labels and persistence after restart')
} finally {
  await app.close()
}
