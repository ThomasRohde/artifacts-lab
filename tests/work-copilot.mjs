import { assertLocalForms } from './work-forms.mjs'
import { browserWork } from './work-fixture.mjs'
import { join, resolve } from 'node:path'
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  realpathSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = resolve('.local/easy')
mkdirSync(dir, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'Browser CLI Ø '))
const log = join(root, 'invocations')
const configure = (mode) => writeFileSync(join(root, 'state'), mode)
const invocations = () => (existsSync(log) ? readFileSync(log, 'utf8') : '')
const args = { local: true, copilot: true }
const launch = () => browserWork(root, args)
let c
const agent = async () => (await c.state()).agents.find((x) => x.id === 'copilot')
async function check(mode) {
  configure(mode)
  await c.call('refresh')
  return agent()
}
async function until(predicate) {
  for (let i = 0; i < 120; i++) {
    if (predicate(await c.state())) return
    await c.page.waitForTimeout(100)
  }
  throw Error('Expected Copilot state was not reached')
}
const shot = async (label) =>
  c.page.screenshot({ path: join(dir, label + '.png'), animations: 'disabled' })
try {
  configure('logged-out')
  for (const bad of [join(root, 'untrusted', '.bin'), join(root, 'other', 'copilot-shim')]) {
    mkdirSync(bad, { recursive: true })
    writeFileSync(join(bad, 'copilot.exe'), 'never select a local project executable or a downloader')
  }
  c = await launch()
  assert.equal((await c.state()).localCopilot.path, undefined)
  await c.click('Set up Copilot')
  await c.page.getByText('Copilot CLI not found', { exact: false }).first().waitFor()
  await shot('no-cli')
  await c.close()
  mkdirSync(join(root, 'cli'))
  const bin = join(root, 'cli', 'node_modules', '@github', 'copilot-win32-' + process.arch)
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(root, 'cli', 'copilot.cmd'), 'never execute the wrapper')
  writeFileSync(join(bin, 'copilot.exe'), 'not an executable')
  c = await launch()
  // Windows may spell TEMP with a short 8.3 alias. Compare the exact resolved executable.
  assert.equal((await c.state()).localCopilot.path, realpathSync.native(join(bin, 'copilot.exe')))
  assert.equal(invocations(), '')
  await c.close()
  writeFileSync(join(root, 'cli', 'copilot.exe'), 'not an executable')
  c = await launch()
  await c.page.getByRole('button', { name: 'Use my Copilot CLI' }).waitFor()
  assert.equal(invocations(), '')
  const visible = await c.page.locator('body').innerText()
  assert.doesNotMatch(visible, /Blocked|Work\b|policy|unavailable|pairing/i)
  await shot('library')
  await c.page.setViewportSize({ width: 695, height: 740 })
  assert.ok(await c.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot('library-small')
  await c.page.setViewportSize({ width: 1200, height: 800 })
  await c.page.locator('textarea').first().fill('Keep this brief while I connect.')
  await c.click('Use my Copilot CLI')
  let a = await agent()
  for (let i = 0; i < 100 && !a.issue; i++) {
    await c.page.waitForTimeout(100)
    a = await agent()
  }
  assert.match(a.issue || '', /copilot login/, invocations() + ' ' + a.issue)
  assert.equal(await c.page.locator('textarea').first().inputValue(), 'Keep this brief while I connect.')
  assert.equal((await c.state()).localCopilot.remembered, false)
  await c.click('Connections')
  await shot('sign-in')
  configure('fallback')
  await c.hostCall('copilot', 'connect')
  assert.match((await agent()).issue, /Direct Copilot login/)
  configure('included')
  await c.click('Use my Copilot CLI')
  await c.page.getByText('Ready · 2 models').waitFor()
  a = await agent()
  assert.equal(a.identity, 'octo-dev@github.com')
  assert.equal(a.runtime, false)
  assert.equal(a.plan, 'included')
  assert.deepEqual(
    a.models.map((x) => x.id),
    ['fixture-gpt', 'fixture-second'],
  )
  await shot('connected')
  await c.click('Settings')
  await c.page.getByLabel('Development model').selectOption('fixture-second')
  await until((s) => s.settings.developmentModels?.copilot === 'fixture-second')
  await shot('settings')
  await c.close()
  c = await launch()
  await until((s) => s.agents.some((a) => a.available))
  assert.equal((await c.state()).settings.developmentModels.copilot, 'fixture-second')
  await c.click('Connections')
  assert.equal((await check('switched')).available, false)
  assert.equal((await agent()).identity, undefined)
  assert.match((await agent()).issue, /different account/)
  assert.equal((await check('restricted')).available, false)
  assert.equal((await agent()).authorized, false)
  assert.equal((await check('exhausted')).status, 'Quota exhausted')
  await c.page.getByText(/300 of 300/).waitFor()
  await shot('exhausted')
  await assert.rejects(c.hostCall('copilot', { plan: a.identity }), /Review/)
  assert.equal((await check('unknown')).plan, 'review')
  assert.equal((await check('plan')).available, false)
  await assert.rejects(c.hostCall('copilot', { plan: 'old-account@github.com' }), /Review/)
  assert.equal((await agent()).available, false)
  await c.click('Review Copilot billing')
  await c.click('Allow plan charges')
  await c.page.getByText('Ready · 2 models').waitFor()
  assert.equal((await agent()).plan, 'standard')
  assert.equal((await check('exhausted')).available, false)
  await c.close()
  configure('plan')
  c = await launch()
  await until((s) => s.agents.some((a) => a.plan === 'review'))
  configure('slow')
  const job = c.call('refresh')
  await until((s) => s.discovering)
  await c.hostCall('copilot', 'disconnect')
  await job
  assert.ok(!(await c.state()).localCopilot.remembered && !(await agent()).available)
  assert.deepEqual((await c.state()).policy.providers, [])
  await c.close()
  const count = invocations()
  c = await launch()
  assert.ok(!(await c.state()).localCopilot.remembered)
  await c.call('refresh')
  assert.equal(invocations(), count)
  await c.click('Try Build Journal in Studio')
  // The host runs a hidden validation frame before it opens the visible Studio preview.
  await c.page.waitForURL(/#Studio\//, { timeout: 30000 })
  const preview = c.page.frameLocator('iframe.labView.preview')
  await preview.getByRole('heading', { name: 'Build Journal', exact: true }).waitFor({ timeout: 20000 })
  await preview.getByLabel('Release note').pressSequentially('Opened my first example', { delay: 18 })
  await preview.getByRole('button', { name: 'Add note' }).click()
  await preview
    .getByText('Opened my first example', { exact: true })
    .waitFor({ timeout: 15000 })
    .catch(async (e) => {
      await shot('journal-error')
      console.log('Journal', (await preview.locator('body').innerText()).slice(0, 800))
      throw e
    })
  await preview.getByLabel('Release note').fill('Verified the keyboard shortcut')
  await preview.getByLabel('Release note').press('Enter')
  await preview.getByText('Verified the keyboard shortcut', { exact: true }).waitFor()
  await assertLocalForms(c.page, preview)
  await shot('sample-studio')
  assert.equal(invocations(), count)
  await c.click('Library')
  const brief = 'Sketch a notebook while offline'
  await c.page.getByRole('textbox', { name: 'Describe an app' }).fill(brief)
  await c.click('Create app')
  await c.page.waitForURL(/#Studio\//, { timeout: 15000 })
  await until((s) =>
    s.projects.some((p) => p.input?.text === brief && !p.active && p.queue.length === 0),
  )
  await c.page.reload()
  await c.page.getByRole('button', { name: 'Use my Copilot CLI' }).first().waitFor()
  assert.ok((await c.state()).projects.some((p) => p.input?.text === brief))
  assert.equal(invocations(), count)
  configure('included')
  await c.hostCall('copilot', 'connect')
  assert.ok((await agent()).available)
  assert.ok(!invocations().includes('session.create'))
  configure('generate')
  const project = (await c.state()).projects.find((p) => p.input?.text === brief)
  assert.ok(project)
  await c.page.getByText('fixture-second', { exact: false }).first().waitFor({ timeout: 8000 })
  await c.click('Send prompt')
  try {
    await c.page.getByText('local notebook', { exact: true }).first().waitFor({ timeout: 18000 })
    await c.page
      .frameLocator('iframe.labView.preview')
      .getByRole('heading', { name: 'My notebook' })
      .waitFor({ timeout: 22000 })
    const [reply] = (await c.call('studio', { id: project.id, limit: 10 })).messages
    assert.equal(reply.stage, 'complete')
    assert.equal(reply.billing.identity, 'octo-dev@github.com')
    assert.equal(reply.billing.model, 'fixture-second')
    assert.match(reply.billing.cost, /Copilot allowance/)
  } catch (e) {
    console.log('Mock CLI methods', invocations().split('\n').slice(-14))
    console.log('Studio status', (await c.page.locator('body').innerText()).slice(-800))
    throw e
  }
  await c.close()
  const before = invocations()
  c = await browserWork(root, { copilot: true, policy: {} })
  assert.equal((await c.state()).localCopilot, undefined)
  await assert.rejects(c.hostCall('copilot', 'connect'), /own connection settings/)
  await c.call('refresh')
  assert.equal(invocations(), before)
  assert.equal(before.split('\n').filter((m) => m === 'session.create').length, 1)
  assert.equal(before.split('\n').filter((m) => m === 'session.sendAndWait').length, 1)
  console.log(
    'PASS Browser Copilot via SDK stdio fixture: absent, login, decline fallback, identity binding, allowed models, billing, quota, restart, disconnect, configuration, explicit synthetic Studio turn and preview. No live model calls.',
  )
} finally {
  await c?.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
