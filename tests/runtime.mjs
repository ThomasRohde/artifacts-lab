import { desktop, delay, isolated, until, inspector } from './electron.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const test = await desktop(isolated('journey'))
const { app, page, click, call, state, ready, native, shot } = test
const { show, project, guest, close, input, press } = inspector(test)
const plan = process.argv[2] || 'all'
const report = {}
async function answer(choice, expected) {
  await until(async () => (await state()).approvals.some((x) => x.action.startsWith(expected)))
  const record = (await state()).approvals.find((a) => a.action.startsWith(expected))
  const owner = record.preview ? page : app.windows().find((w) => w.url().endsWith('/frame.html'))
  assert.ok(owner)
  const dialog = owner.getByRole('dialog', { name: 'Review request' })
  await dialog.waitFor()
  await click(choice, dialog)
  await dialog.waitFor({ state: 'hidden' })
}
async function runtime() {
  await show('Margin')
  await native('studio-Margin')
  await show('Margin', false)
  const target = (action) => guest('Margin', false, action)
  const original =
    'I am writing to let you know in advance that the meeting we had scheduled to take place on Friday at noon will now be on Monday at ten in the morning.'
  await input('Margin', false, '#original', original)
  await press('Margin', false, 'Rewrite')
  await answer('Deny', 'ai/codex')
  await until(() => target('document.body.innerText.includes("Try again")'))
  assert.equal(await target('document.querySelector("#original").value'), original)
  assert.ok(
    !(await state()).activity.some((x) => x.title === 'Runtime AI · codex' && x.kind === 'running'),
  )
  await press('Margin', false, 'Try again')
  await until(async () => !!(await state()).approvals.length)
  await app
    .windows()
    .find((w) => w.url().endsWith('/frame.html'))
    .screenshot({ path: '.local/runtime-review.png' })
  await answer('Allow once', 'ai/codex')
  await until(
    () =>
      target(
        'document.querySelector("#revision").getAttribute("aria-busy")==="false" && !document.querySelector(".copy").disabled',
      ),
    150000,
  )
  const result = await target('document.querySelector("#revision").innerText')
  assert.match(result, /Monday/i)
  const status = (await state()).activity.find((x) => x.title.startsWith('Runtime AI'))
  assert.equal(status.kind, 'done')
  assert.ok(!(await state()).grants.some((g) => g.action.startsWith('ai/')))
  report.runtime = {
    developer: (await project('Margin')).settings.provider,
    route: status.title,
    deniedDraftPreserved: true,
    oneTime: true,
    result,
  }
  console.log(report.runtime)
  await native('margin-live', 'Margin')
  await close('Margin')
}
async function monitor() {
  await show('Lookout')
  await native('studio-Lookout')
  const p = await project('Lookout')
  const preview = (action) => guest('Lookout', true, action)
  await press('Lookout', true, 'Connect')
  await answer('Deny', 'tool/lab-device/vitals')
  await delay(350)
  assert.equal(await preview('lab.storage.get("latest")'), null)
  await press('Lookout', true, 'Connect')
  await answer('Allow once', 'tool/lab-device/vitals')
  await until(() => preview('lab.storage.get("latest")'))
  assert.ok(!(await state()).grants.some((g) => g.appId === p.id))
  await call('access', { id: p.id, mode: 'ask' })
  await show('Lookout', false)
  const target = (action) => guest('Lookout', false, action)
  assert.equal(await target('lab.storage.get("latest")'), null)
  await press('Lookout', false, 'Connect')
  await answer('Always allow', 'tool/lab-device/vitals')
  await until(() => target('lab.storage.get("latest")'))
  const actual = await target('lab.storage.get("latest")')
  assert.ok(actual.totalMB > 0 && actual.cores > 0)
  console.log('Connected', Object.keys(actual))
  await native('lookout-live', 'Lookout')
  await press('Lookout', false, 'Start monitoring')
  await answer('Always allow', 'refresh/lab-device/vitals')
  await until(async () => (await state()).jobs.some((j) => j.enabled))
  const initial = (await state()).jobs.find((j) => j.enabled)
  assert.equal(initial.appId, p.id)
  await close('Lookout')
  await click('Activity')
  await shot('activity')
  const now = Date.now()
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) win.close()
  })
  await delay(500)
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0)
  console.log(
    'All windows closed. Scheduled due in',
    Math.round((initial.next - Date.now()) / 1000),
    'seconds',
  )
  await delay(Math.max(1000, initial.next - Date.now() + 14000))
  const waiting = app.waitForEvent('window', { timeout: 14000 })
  await app.evaluate(({ app }) => {
    app.emit('activate')
  })
  const again = await waiting
  await again.locator('nav').waitFor()
  const snapshot = () => again.evaluate(() => desktop.call('snapshot', null))
  const ss = await snapshot(),
    next = ss.jobs.find((j) => j.id === initial.id)
  assert.ok(next.last >= now && next.enabled && !next.error)
  assert.ok(ss.activity.some((x) => x.job === next.id && x.at >= now && x.kind === 'done'))
  report.monitor = {
    previewAllowedOnce: true,
    denied: true,
    isolated: true,
    source: 'lab-device/vitals',
    windowsClosed: now,
    scheduled: initial.next,
    ran: next.last,
    completed: true,
  }
  const grant = ss.grants.find((g) => g.action === 'tool/lab-device/vitals')
  const command = (name, value) => again.evaluate(([n, v]) => desktop.call(n, v), [name, value])
  await command('revoke', grant.id)
  await command('job', { id: next.id, action: 'run' })
  await command('job', { id: next.id, action: 'run' })
  const a = (await snapshot()).approvals.filter((a) => a.job === next.id)
  assert.equal(a.length, 1)
  report.monitor.pausedOnce = true
  await again.getByRole('button', { name: 'Activity', exact: true }).click()
  await shot('background-approval')
  await again.getByRole('button', { name: 'Always allow', exact: true }).click()
  await until(async () => {
    const j = (await snapshot()).jobs.find((j) => j.id === next.id)
    return j.enabled && !j.busy && j.last > next.last
  })
  report.monitor.resumed = true
  await command('job', { id: next.id, action: 'toggle' })
  console.log(report.monitor)
}
try {
  await ready()
  if (plan !== 'monitor') await runtime()
  if (plan !== 'runtime') await monitor()
} catch (e) {
  console.error(String(e.stack || e).slice(0, 800))
  await shot('runtime-failure', '.local').catch(() => {})
  process.exitCode = 1
} finally {
  for (const [k, v] of Object.entries(report))
    writeFileSync('evidence/' + k + '.json', JSON.stringify(v, null, 2))
  await app.close()
}
