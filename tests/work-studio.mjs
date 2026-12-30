import { browserWork } from './work-fixture.mjs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { mkdtempSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = resolve('.local/w4')
mkdirSync(dir, { recursive: true })
const root = mkdtempSync(join(dir, 'studio-'))
const binding = createHash('sha256')
  .update(JSON.stringify(['fixture', 'Fixture']))
  .digest('hex')
const config = {
  syntheticAgent: true,
  policy: {
    codex: {
      path: 'C:\\work-test-fixture\\codex.exe',
      models: ['fixture-model'],
      binding,
      workspace: '11111111-2222-4333-8444-555555555555',
    },
  },
}
let client = await browserWork(root, config)
try {
  const { page, call, state } = client
  const start = await state()
  assert.ok(!start.agents.some((x) => x.version))
  await call('refresh')
  const agent = (await state()).agents.find((x) => x.id === 'codex')
  assert.ok(agent.available, agent.issue)
  assert.deepEqual(
    agent.models.map((x) => x.id),
    ['fixture-model'],
  )
  assert.equal(agent.runtime, false)
  await call('settings', { preferred: 'codex', developmentModels: { codex: 'fixture-model' } })
  await assert.rejects(call('settings', { developmentModels: { codex: 'denied-model' } }))
  await page.reload()
  const brief = page.locator('textarea').first()
  await brief.fill('Build a counter that remembers my result')
  await brief.press('Enter')
  await page.waitForURL(/Studio/)
  await page.getByText('local counter', { exact: true }).first().waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /Preview unavailable|no available build/)
  await client.shot('synthetic-stream')
  const preview = page.frameLocator('iframe.preview')
  await preview.getByRole('heading', { name: 'Local counter' }).waitFor({ timeout: 16000 })
  const id = (await state()).projects[0].id
  const input = page.getByRole('textbox', { name: 'Studio prompt' })
  await input.fill('Show lap totals instead')
  await input.press('Enter')
  await preview.getByRole('heading', { name: 'Lap totals' }).waitFor({ timeout: 16000 })
  await call('saveCheckpoint', { id, label: 'Ready to install' })
  await call('install', { id, desktop: false })
  const next = page.waitForEvent('popup')
  await call('launch', id)
  const app = await next
  const f = app.frameLocator('iframe.installed')
  await f.getByText('Count 0').click()
  await f.getByText('Count 1').waitFor()
  await app.close()
  const previous = client
  await previous.stop()
  await page.getByText('Lab disconnected', { exact: false }).first().waitFor()
  await input.fill('Keep this unsent draft while disconnected')
  await page.locator('.unsavedDraft button').waitFor()
  await previous.shot('disconnected')
  try {
    client = await browserWork(root, config)
    assert.equal(client.origin, previous.origin)
    await page.waitForFunction(
      () => document.querySelector('.workPair strong')?.textContent.length > 7,
      null,
      { timeout: 15000 },
    )
    client.child.stdin.write(
      (await page.locator('.workPair strong').textContent()).replaceAll(' ', '') + '\n',
    )
    await page.locator('.workPair').waitFor({ state: 'hidden', timeout: 10000 })
    await page.locator('.unsavedDraft button').click()
    await page.locator('.unsavedDraft').waitFor({ state: 'hidden' })
    assert.equal(
      (await client.state()).projects[0].input.text,
      'Keep this unsent draft while disconnected',
    )
    console.log(
      'Work recovered a disconnected tab and explicitly saved its prompt without replaying the agent turn.',
    )
  } finally {
    await previous.close()
  }
  const snap = await client.state()
  assert.equal(snap.projects[0].id, id)
  assert.equal(
    (await client.call('studio', { id, limit: 10 })).messages.filter((x) => x.stage === 'complete')
      .length,
    2,
  )
  await client.page.goto(client.origin + '/app/' + id)
  await client.page.frameLocator('iframe.installed').getByText('Count 1').waitFor()
  await client.page.getByRole('link', { name: 'Open in Studio' }).click()
  await client.page.frameLocator('iframe.preview').getByText('Count 0').waitFor()
  await client.close()
  config.policy.installation = false
  config.policy.retention = { historyDays: 60, previewDays: 14 }
  config.policy.codex.binding = '1'.repeat(64)
  client = await browserWork(root, config)
  await client.call('refresh')
  await assert.rejects(client.hostCall('install', { id }), /disabled in this library/)
  assert.equal((await client.state()).policy.retention.previewDays, 14)
  await assert.rejects(
    client.hostCall('example', { name: 'pulse', install: true }),
    /disabled in this library/,
  )
  assert.equal((await client.state()).projects.length, 1)
  const blocked = (await client.state()).agents.find((x) => x.id === 'codex')
  assert.ok(!blocked.available && !blocked.models.length)
  assert.match(blocked.issue, /configured Codex identity/)
  console.log(
    'Work Studio synthetic stdio fixture passed · streaming, two builds, checkpoint, install, new tab, restart, model and account restrictions. No live agent.',
  )
} catch (e) {
  if (!client.page.isClosed()) {
    console.log((await client.page.locator('body').innerText()).slice(-800))
    await client.shot('studio-failure')
  }
  throw e
} finally {
  await client.close()
}
