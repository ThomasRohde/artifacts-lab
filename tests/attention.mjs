import { strict as assert } from 'node:assert'
import { join, resolve, relative } from 'node:path'
import { rm } from 'node:fs/promises'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { desktop, delay, inspector, until } from './electron.mjs'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { compile } from '../src/core/build.ts'
import { starter } from '../src/shared/project.ts'

const root = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-attention-'))
const output = resolve(process.env.LAB_ACTIVITY_EVIDENCE || '.local/attention')
mkdirSync(output, { recursive: true })
const policy = policyFor('Personal', root)
const db = new Registry(policy)
const start = Date.now() - 55 * 60 * 1000
const add = async (name, icon, tone) => {
  const source = {
    ...starter,
    manifest: {
      ...starter.manifest,
      name,
      icon,
      tone,
      description: 'Local review fixture',
      background: true,
      capabilities: {
        required: ['system.resources.read', 'automations.schedule', 'files.pick', 'app.attention'],
        optional: [],
      },
    },
    tsx:
      'function App(){return <LabPage title="' +
      name +
      '" subtitle="Your devices and playlists"><section className="panel"><h2>Listening queue</h2><p>Ready to play</p></section></LabPage>}',
  }
  const b = await compile(source, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
  const id = db.add('Test app', { provider: 'codex' }).id
  db.publishDraft(id, b, 'First version')
  db.release(id, b.hash)
  const p = db.require('project', id)
  p.installed.at = start - 10000
  db.put('project', p)
  return id
}
const wave = await add('Sound Desk', 'audio', 'cobalt')
const radar = await add('Radar', 'pulse', 'pine')
const notes = await add('Field notes', 'book', 'plum')
function log(reg, appId, kind, title, detail, at, facts) {
  return reg.put('activity', { id: randomUUID(), appId, kind, title, detail, at, facts })
}
db.atomic(() => {
  // Load a cold journal as well as today's visible activity.
  for (let n = 0; n < 6000; n++)
    log(db, notes, 'info', 'App log', 'historical sample', start - 7 * 86400000 + n * 3000)
  for (let n = 0; n < 70; n++)
    log(db, wave, 'done', 'Available devices', 'devices.list', start + 300000 + n * 40000)
  for (let n = 0; n < 18; n++)
    log(db, wave, 'done', 'Read a device', 'devices.read', start + 420000 + n * 152000)
  log(db, wave, 'error', 'Read a device', 'devices.read · CANCELLED', start + 800000)
  for (let n = 0; n < 7; n++)
    log(
      db,
      n % 2 ? radar : notes,
      'done',
      n % 2 ? 'Local build passed' : 'Agent reply',
      n % 2 ? 'build' : '',
      start + n * 236000,
      n % 2 ? undefined : { source: 'studio' },
    )
  log(db, notes, 'info', 'Permission saved', 'files.pick', start + 1850000)
  log(db, radar, 'done', 'Read system resources', 'system.resources.read', start + 2700000)
  log(db, wave, 'done', 'Audio preview', 'audio.preview', start + 2040000)
  db.put('job', {
    id: randomUUID(),
    name: 'Morning check',
    appId: radar,
    enabled: false,
    trigger: 'interval',
    minutes: 30,
    error: 'From SDK v1. Recreate in Automations after review.',
    server: 'sample',
    tool: 'monitor',
  })
})
db.write(wave, 'installed', 'sound', { speed: 1.2 })
db.saveSettings({ ...db.settings(), theme: 'Light', autoUpdates: false })
db.close()
const launch = async (scale = 1, profile = 'Personal') => {
  const d = await desktop(root, {
    args: ['.', '--force-device-scale-factor=' + scale, '--lab-profile=' + profile],
  })
  await d.page.waitForSelector('nav')
  if (profile === 'Personal') await d.ready()
  await d.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1120, 790))
  return d
}
async function clean() {
  if (!/^ArtifactsLab-test-attention-[\w-]+$/.test(relative(tmpdir(), root)))
    throw Error('Use an isolated fixture')
  await delay(800)
  await rm(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 })
}
let d
const snap = async (name) => d.shot(name, output)
const resize = async (w, h) =>
  d.app.evaluate(
    ({ BrowserWindow }, [w, h]) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('ui/index.html'))
        .setContentSize(w, h),
    [w, h],
  )
const assertFits = async () => {
  const sizes = await d.page
    .locator('main')
    .evaluate((el) => ({ width: el.clientWidth, scroll: el.scrollWidth }))
  assert.ok(sizes.scroll <= sizes.width + 1, JSON.stringify(sizes))
}
try {
  d = await launch()
  let s = await d.state()
  assert.equal(s.issues.length, 0)
  assert.equal(await d.page.locator('.attentionCount,.tileIssue').count(), 0)
  await snap('Library-after')
  assert.equal(s.activity.length, 40)
  const opened = performance.now()
  await d.click('Activity')
  const history = () => d.page.locator('.recent .historyEvent')
  const monitors = () => d.page.locator('.monitorHead')
  await until(async () => (await history().count()) === 10 && (await monitors().count()) === 3)
  console.log('Opened Activity with over 6,000 events in', Math.round(performance.now() - opened), 'ms')
  await assertFits()
  await snap('Activity-after')
  assert.equal(await d.page.getByText('Previous schedules').count(), 0)
  assert.equal(await d.page.getByRole('heading', { name: 'Needs attention' }).count(), 0)
  await d.click('Next recent')
  await until(async () => (await history().count()) === 3)
  await d.click('Previous recent')
  const discovery = monitors().filter({ hasText: 'Device discovery' })
  assert.match(await discovery.innerText(), /70 checks/)
  await discovery.click()
  await until(async () => (await d.page.locator('.checks .historyEvent').count()) === 20)
  await d.click('Next checks')
  await d.page.locator('.checks').getByText('Page 2').waitFor()
  await discovery.click()
  await d.click('Diagnostics')
  await d.click('Filters')
  const input = d.page.getByRole('searchbox', { name: 'Search activity' })
  await input.fill('devices.read')
  await d.page.locator('.historyFilters select').nth(0).selectOption(wave)
  await d.page.locator('.historyFilters select').nth(1).selectOption('Devices')
  await d.page.locator('.historyFilters select').nth(2).selectOption('Cancelled')
  await until(async () => (await d.page.locator('.diagnostics .historyEvent').count()) === 1)
  await d.page.getByText('devices.read · CANCELLED', { exact: true }).waitFor()
  const date = d.page.locator('.historyFilters input[type="date"]')
  const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  await date.fill(local(start - 7 * 86400000))
  await until(async () => (await d.page.locator('.diagnostics .historyEvent').count()) === 0)
  await date.fill(local(start + 800000))
  await until(async () => (await d.page.locator('.diagnostics .historyEvent').count()) === 1)
  await snap('Diagnostics-filtered')
  await d.click('Reset')
  await until(async () => (await d.page.locator('.diagnostics .historyEvent').count()) === 20)
  await d.click('Next diagnostics')
  await d.page.getByText('Page 2').waitFor()
  await d.click('Overview')
  await d.call('settings', { theme: 'Dark' })
  await resize(818, 690)
  await assertFits()
  await snap('Activity-dark')
  await d.app.close()
  d = undefined
  console.log('Verified Library, grouping, history pages, search, filters, theme and cancellation')

  const reg = new Registry(policy)
  const failed = log(reg, wave, 'error', 'Sensor status', 'devices.read · OFFLINE', Date.now(), {
    source: 'capability',
    capability: 'devices.read',
    scope: 'paired',
    code: 'OFFLINE',
  })
  log(reg, notes, 'error', 'Local build failed', 'private details stay out of activity', Date.now())
  log(reg, wave, 'error', 'Sign-in expired', '', Date.now(), {
    source: 'capability',
    capability: 'mail.messages.read',
    code: 'SIGN_IN',
    scope: 'mail',
  })
  reg.close()
  d = await launch(1.25)
  await d.call('settings', { theme: 'Light' })
  await until(async () => (await d.page.locator('.attentionCount').innerText()) === '3')
  const tile = d.page.locator('.tile').filter({ hasText: 'Sound Desk' })
  const badge = tile.locator('.tileIssue')
  await badge.hover()
  await tile.getByRole('tooltip').waitFor()
  await snap('Library-issues')
  assert.match(await tile.getByRole('tooltip').innerText(), /Sign in again/)
  await d.page.mouse.move(10, 10)
  await tile.locator('.tileBody').focus()
  await d.page.keyboard.press('Tab')
  await until(() => badge.evaluate((el) => el === document.activeElement))
  await tile.getByRole('tooltip').waitFor()
  await d.page.keyboard.press('Enter')
  const target = () => d.page.locator('.reviewItem.targeted')
  await target().waitFor()
  assert.match(await target().innerText(), /Sign in again/)
  assert.equal(await target().evaluate((el) => el === document.activeElement), true)
  assert.equal(await target().locator('code').count(), 0)
  await snap('Activity-issues')
  await d.click('Details', target())
  await target().getByText('mail.messages.read · SIGN_IN', { exact: true }).waitFor()
  await d.click('Details', target())
  await target().getByRole('button', { name: 'Mark as seen' }).click()
  await target().getByText('Seen', { exact: true }).waitFor()
  await d.click('Dismiss', target())
  await until(async () => (await d.state()).issues.length === 2)
  await d.click('Library')
  await d.page
    .locator('.toast')
    .getByRole('button', { name: 'Dismiss' })
    .click({ timeout: 500 })
    .catch(() => {})
  await tile.locator('.tileBody').click()
  const inspect = inspector(d)
  await until(() => inspect.guest('Sound Desk', false, '!!document.querySelector("#root > *")'))
  const frame = d.app.windows().find((p) => p.url().endsWith('ui/frame.html'))
  assert.ok(frame)
  const inWindow = frame.locator('.frameAttention')
  await inWindow.waitFor()
  assert.equal(await inWindow.locator('span').innerText(), 'Device unavailable')
  await frame.locator('.appBar').screenshot({ path: join(output, 'App-issue.png'), scale: 'css' })
  await frame.bringToFront()
  await inWindow.click()
  await target().waitFor()
  assert.equal(await target().getAttribute('data-issue'), failed.id)
  await d.call('settings', { theme: 'Dark' })
  await resize(780, 670)
  await snap('Activity-issues-dark')
  await assertFits()
  await d.click('Dismiss', target())
  await inWindow.waitFor({ state: 'hidden' })
  await d.click('Dismiss', d.page.locator('.reviewItem'))
  await until(async () => !(await d.state()).issues.length)
  await inspect.close('Sound Desk')
  await d.click('Settings')
  const previous = d.page.locator('.previousSchedules')
  await previous.locator('summary').click()
  await d.click('Remove schedule')
  await d.click('Cancel', previous)
  assert.equal((await d.state()).jobs.length, 1)
  await d.click('Remove schedule')
  await d.click('Remove permanently')
  await previous.waitFor({ state: 'hidden' })
  await d.call('settings', { theme: 'Light' })
  await resize(1120, 790)
  await d.click('Library')
  await d.page
    .locator('.toast')
    .getByRole('button', { name: 'Dismiss' })
    .click({ timeout: 500 })
    .catch(() => {})
  console.log(
    'Verified exact keyboard, mouse and app title bar issue navigation at 125%, acknowledgement, dismissal and schedule retirement',
  )
  await d.app.evaluate(({ app }) => {
    globalThis.notices = []
    globalThis.withdrawn = 0
    app.on('lab:test-attention', (n) => globalThis.notices.push(n))
    app.on('lab:test-withdraw', () => globalThis.withdrawn++)
  })
  const f = await d.call('saveFlow', {
    appId: radar,
    recipe: {
      name: 'Check memory',
      trigger: { type: 'resume' },
      steps: [{ id: 'sample', capability: 'system.resources.read', input: {}, confirm: true }],
    },
  })
  const control = (action) => d.call('automation', { id: f, action })
  await control('run')
  await until(async () => (await d.state()).approvals.length === 1)
  const approval = (await d.state()).approvals[0]
  assert.equal((await d.state()).issues[0].id, approval.id)
  assert.equal((await d.state()).issues[0].flow, f)
  await assert.rejects(d.call('dismiss', approval.id))
  await until(() => d.app.evaluate(() => globalThis.notices.length === 1))
  await d.app.evaluate(() => globalThis.notices[0].click())
  await target().waitFor()
  assert.equal(await target().getAttribute('data-issue'), approval.id)
  await d.page.locator('.runningRow').waitFor()
  await snap('Approval')
  await d.click('Deny', target())
  await until(async () => (await d.state()).issues[0]?.action === 'Review run')
  await until(() => d.app.evaluate(() => globalThis.withdrawn === 1))
  assert.equal((await d.state()).issues.length, 1)
  await d.click('Review run')
  await d.page.locator('.flowDetail').getByRole('heading', { name: 'Check memory' }).waitFor()
  await d.click('View issue')
  await target().getByRole('button', { name: 'Review run' }).waitFor()
  await d.app.close()
  d = undefined
  d = await launch(1.5)
  assert.equal((await d.state()).issues.length, 1)
  assert.equal((await d.state()).issues[0].flow, f)
  assert.equal((await d.state()).flows[0].enabled, false)
  await d.click('Activity')
  await assertFits()
  await control('run')
  await until(async () => (await d.state()).approvals.length === 1)
  await d.page.locator('.runningRow button.secondary').click()
  await until(async () => !(await d.state()).approvals.length)
  assert.equal((await d.state()).issues.length, 1)
  assert.ok((await d.state()).flows[0].issue)
  await control('run')
  await until(async () => (await d.state()).approvals.length === 1)
  await d.click('Review')
  await d.click('Allow once')
  await until(async () => !(await d.state()).issues.length)
  await d.page.locator('.attentionCount').waitFor({ state: 'hidden' })
  await d.page.locator('.reviewItem').waitFor({ state: 'hidden' })
  await d.click('Library')
  assert.equal(await d.page.locator('.tileIssue').count(), 0)
  assert.equal((await d.state()).flows[0].enabled, false)
  assert.equal((await d.state()).flows[0].issue, undefined)
  await d.call('settings', { notifications: false })
  await d.app.evaluate(({ app }) => {
    globalThis.count = 0
    app.on('lab:test-attention', () => globalThis.count++)
  })
  const guest = inspector(d)
  await guest.show('Sound Desk', false)
  const pending = guest.guest('Sound Desk', false, 'lab.app.attention({reason:"sync",active:true})')
  await until(async () => (await d.state()).approvals.some((x) => x.capability === 'app.attention'))
  const ask = (await d.state()).approvals[0]
  assert.equal(ask.appId, wave)
  await d.call('respond', { id: ask.id, choice: 'once' })
  await pending
  await until(async () => (await d.state()).issues[0]?.title === 'Sync incomplete')
  assert.equal(await d.app.evaluate(() => globalThis.count), 0)
  await guest.guest('Sound Desk', false, 'lab.app.attention({reason:"sync",active:false})')
  await until(async () => !(await d.state()).issues.length)
  await guest.close('Sound Desk')
  await d.app.close()
  d = undefined
  const verify = new Registry(policy)
  assert.deepEqual(verify.read(wave, 'installed', 'sound'), { speed: 1.2 })
  assert.equal(verify.all('grant').length, 0)
  assert.equal(verify.all('job').length, 0)
  verify.close()
  d = await launch(1, 'Work')
  assert.equal((await d.state()).policy.profile, 'Work')
  assert.deepEqual((await d.state()).issues, [])
  assert.deepEqual((await d.call('history', { view: 'diagnostics', appId: wave })).items, [])
  await assert.rejects(d.call('restoreIssue', failed.id))
  await d.click('Activity')
  await d.page.getByText('No recent events.', { exact: false }).waitFor()
  await assertFits()
  console.log(
    'Verified notification click and withdrawal, approval, safe cancel, failure restart and resolution on successful run at 150%',
  )
} catch (err) {
  if (d) {
    await snap('attention-test-failure').catch(() => {})
    console.error(
      await d.page
        .locator('main')
        .innerText({ timeout: 1500 })
        .then((t) => t.slice(0, 820))
        .catch(() => ''),
    )
  }
  throw err
} finally {
  if (d) await d.app.close()
  await clean()
}
