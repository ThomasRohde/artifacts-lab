// Quit our isolated Electron host while two independent checks are waiting.
// No real notifications, online operations, account credentials or charged requests.
import { importFixture, openFixture } from './apps.mjs'
import { desktop, inspector, until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

// Electron's toast activator runs outside the fixture's userData directory.
const shortcuts = () => {
  const programs = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  return ['Electron.lnk', 'Artifacts Lab.lnk', 'Artifacts Lab/Artifacts Lab.lnk'].map((file) => {
    const path = join(programs, file)
    return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null
  })
}
const original = shortcuts()
const notify = (id) => ({
  id,
  capability: 'notifications.show',
  input: { title: 'Recovery test', body: id },
  confirm: true,
})
let d = await openFixture('interruption2')
const root = d.root
const control = (id, action) => d.call('automation', { id, action })
const intercept = async () =>
  d.app.evaluate(({ app }) => {
    globalThis.received = []
    app.on('lab:test-notification', ({ body }) => globalThis.received.push(body))
  })
const received = () => d.app.evaluate(() => globalThis.received)
const emit = async () => d.guest('Quota', false, 'lab.events.emit({name:"post",key:"report47"})')
const approve = async () => {
  const pending = (await d.state()).approvals[0]
  assert.equal(pending.capability, 'notifications.show')
  assert.ok(pending.background && !pending.metered)
  await d.call('respond', { id: pending.id, choice: 'once' })
}
try {
  await intercept()
  const appId = await importFixture(d, 'Quota', true)
  const before = await d.call('saveFlow', {
    appId,
    recipe: {
      name: 'Hold before delivery',
      trigger: { type: 'daily', at: new Date(Date.now() + 21600000).toTimeString().slice(0, 5) },
      steps: [notify('safe')],
    },
  })
  const after = await d.call('saveFlow', {
    appId,
    recipe: {
      name: 'Review after delivery',
      trigger: { type: 'event', event: 'post' },
      steps: [notify('sent'), notify('pending')],
    },
  })
  await d.show('Quota', false)
  await emit()
  await until(async () => !!(await d.state()).approvals[0])
  await approve()
  await until(async () => (await d.state()).executions[0]?.steps[1]?.state === 'Waiting')
  await d.close('Quota')
  await control(before, 'run')
  await until(async () => (await d.state()).approvals.length === 2)
  const first = (await d.state()).executions
  assert.equal(first.length, 2)
  const early = first.find((e) => e.flow === before)
  const late = first.find((e) => e.flow === after)
  assert.ok(!early.dispatched && late.dispatched)
  const prior = await received()
  assert.equal(prior.filter((x) => x === 'sent').length, 1)
  // Exit our own test process immediately. Skip its normal shutdown path.
  const child = d.app.process()
  const exit = new Promise((resolve) => child.once('exit', resolve))
  await d.app
    .evaluate(({ app }) => {
      setImmediate(() => app.exit(93))
    })
    .catch(() => {})
  assert.equal(await exit, 93)
  const next = await desktop(root)
  d = { ...next, ...inspector(next) }
  await d.page.waitForSelector('nav')
  await intercept()
  const state = await d.state()
  assert.equal(state.approvals.length, 0)
  assert.equal(state.executions.length, 2)
  assert.ok(
    state.executions.every(
      (e) => e.state === 'Interrupted' && e.end && e.steps.at(-1).state === 'Interrupted',
    ),
  )
  assert.ok(state.flows.every((f) => !f.enabled && !!f.issue))
  assert.ok(state.executions.find((e) => e.id === late.id).issue.includes('may have happened'))
  await d.click('Automations')
  await d.page.locator('.past summary').first().click()
  await d.shot('recovery-automation', '.local')
  await assert.rejects(control(late.id, 'retry'), /Review effects|Denied|review/i)
  await control(after, 'resume')
  await d.show('Quota', false)
  await emit()
  await delay(350)
  assert.equal((await d.state()).executions.length, 2)
  assert.equal((await d.state()).approvals.length, 0)
  await d.close('Quota')
  await control(early.id, 'retry')
  await until(async () => !!(await d.state()).approvals[0])
  await approve()
  await until(async () => (await d.state()).executions[0]?.state === 'Completed')
  await assert.rejects(control(early.id, 'retry'))
  const current = await received()
  const effects = [...prior, ...current].filter((x) => ['sent', 'safe', 'pending'].includes(x))
  assert.deepEqual(effects, ['sent', 'safe'])
  assert.deepEqual(shortcuts(), original, 'Test notifications changed real Start shortcuts')
  const evidence = {
    interrupted: 2,
    paused: 2,
    replayedEvent: 'suppressed',
    manualRetry: 'once before dispatch only',
    notifications: 'intercepted before native registration',
    startMenu: 'unchanged',
    effects,
  }
  writeFileSync('.local/interruption.json', JSON.stringify(evidence, null, 2))
  console.log(evidence)
} finally {
  if (d.app.process().exitCode === null) await d.app.close()
}
