import { browserWork } from './work-fixture.mjs'
import { applicationSource } from '../scripts/source.mjs'
import { archive } from '../src/core/build.ts'
import { resolve, join } from 'node:path'
import { mkdirSync, mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = resolve('.local/w4')
mkdirSync(dir, { recursive: true })
const root = mkdtempSync(join(dir, 'examples-'))
const c = await browserWork(root, { policy: { localPackages: true, attachments: true } })
try {
  const { page, hostCall, call, state } = c
  const source = applicationSource('apps/tune')
  const id = await hostCall('importApp', archive(source))
  assert.ok((await state()).projects.find((x) => x.id === id).draftHash)
  await assert.rejects(call('install', { id }), /pc.execute/)
  await page.goto(c.origin + '/#Studio/' + id)
  await page.getByRole('button', { name: 'Install', exact: true }).first().click({ timeout: 8000 })
  await page
    .getByText('This version needs changes before installation', { exact: false })
    .first()
    .waitFor({ timeout: 3500 })
  await page.waitForTimeout(500)
  await c.shot('compatibility')
  assert.equal((await state()).projects.find((x) => x.id === id).installed, undefined)
  const exported = await hostCall('exportApp', { id })
  assert.deepEqual(JSON.parse(exported), JSON.parse(archive(source)))
  console.log(
    'Work imported real Tune source, blocked installation and preserved the unprivileged source package.',
  )
} catch (error) {
  console.log((await c.page.locator('body').innerText()).slice(-470))
  await c.shot('compatibility-error')
  throw error
} finally {
  await c.close()
}
