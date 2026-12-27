import { desktop, isolated, delay } from './electron.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
const root = isolated('shell', { fresh: true })
const { app, page, click, call, shot, state, ready } = await desktop(root)
try {
  await ready()
  console.log(
    'Initial',
    (await state()).agents.map((a) => [
      a.id,
      a.version,
      a.available,
      a.models.length,
      a.issue?.slice(0, 110),
    ]),
  )
  await call('settings', { theme: 'Light' })
  await shot('library-empty')
  await page.locator('#idea').fill('Make a small app that helps me think.')
  await shot('library-prompt', '.local')
  await click('Connections')
  await shot('connections')
  await click('Add key')
  const dummy = 'sk-fixture-' + randomUUID()
  await page.getByLabel('OpenAI model ID').fill('gpt-5.4')
  await page.locator('input[name=secret]').fill(dummy)
  await click('Save key')
  await page.waitForSelector('.secret', { state: 'hidden' })
  const s = await state()
  assert.ok(s.key.id && !s.key.verified)
  assert.ok(!JSON.stringify(s).includes(dummy))
  assert.ok(!readFileSync(join(root, 'Profiles/Personal/Keys/openai.dpapi'), 'utf8').includes(dummy))
  await click('Library')
  await page.locator('.agentPicker').selectOption('key')
  await shot('billing-choice')
  await call('key', { command: 'remove' })
  await click('Settings')
  await click('Dark')
  await delay(130)
  await shot('settings-dark')
  await click('Library')
  await shot('dark-empty', '.local')
  console.log('PASS shell and Windows vault')
} finally {
  await app.close()
}
