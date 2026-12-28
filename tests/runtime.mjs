// An installed v2 app with real device readings and a closed-window interval.
// Model traffic is opt-in. The only approved test turn asks for a one-word reply.
import { openFixture, importFixture } from './apps.mjs'
import { control } from './flagship.mjs'
import { delay, until } from './electron.mjs'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const d = await openFixture(process.argv.includes('--authorized-codex') ? 'runtime2' : 'monitor2')
const report = {}
async function install(name) {
  const id = await importFixture(d, name, true, resolve('examples/v2', name + '.artifact.json'))
  await d.close(name)
  await d.show(name, false)
  return { id, ...control(d, name) }
}
async function runtime() {
  const m = await install('Margin')
  const codex = (await d.state()).agents.find((a) => a.id === 'codex')
  if (!codex?.available || !codex.runtime || !codex.identity)
    throw Error('Codex subscription not available for this optional check.')
  const model =
    codex.models.find((a) => a.default && a.efforts.includes('low')) ||
    codex.models.find((a) => a.efforts.includes('low'))
  assert.ok(model)
  await d.call('runtime', {
    id: m.id,
    route: { provider: 'codex', model: model.id, identity: codex.identity },
  })
  const active = (await m.run('lab.ai.models.list()')).filter((x) => x.active && !x.local)
  assert.equal(active.length, 1)
  assert.equal(active[0].billing, 'Subscription')
  assert.equal(active[0].agent, 'Codex')
  const original = 'The weekly update moved to Tuesday.'
  await m.input('#original', original)
  await m.press('Rewrite')
  await m.review('ai.text.generate', 'deny')
  await m.wait('Try again')
  assert.equal(await m.run('document.querySelector("#original").value'), original)
  const reply = m.run(
    '(()=>{let chunks=0;return lab.ai.generate({task:"answer",input:"READY",instructions:"Reply only with the word READY.",quality:"fast",includedOnly:true},{onDelta:()=>chunks++}).then(text=>({text,chunks}))})()',
  )
  const approval = await m.review('ai.text.generate', 'once')
  assert.ok(!approval.metered && !approval.yolo)
  const result = await reply
  assert.match(result.text.trim(), /^READY[.!]?$/i)
  assert.ok(result.chunks > 0)
  const snapshot = await d.state()
  assert.equal(snapshot.tasks[0].calls, 1)
  assert.equal(snapshot.tasks[0].status, 'Complete')
  assert.ok(!snapshot.grants.some((g) => g.capability === 'ai.text.generate'))
  report.runtime = {
    agent: 'Codex',
    model: model.id,
    billing: 'Subscription',
    oneTime: true,
    deniedDraftPreserved: true,
    chunks: result.chunks,
  }
  console.log(report.runtime)
  await d.close('Margin')
}
async function monitor() {
  const m = await install('Lookout')
  await d.close('Lookout')
  await d.show('Lookout')
  const p = control(d, 'Lookout', true)
  await p.press('Connect')
  await until(async () => !!(await p.run('lab.data.get("latest")')))
  assert.equal((await p.run('lab.data.get("latest")')).loadPercent, 26)
  await d.call('access', { id: m.id, mode: 'ask' })
  await d.show('Lookout', false)
  assert.equal(await m.run('lab.data.get("latest")'), null)
  await m.press('Connect')
  await m.review('system.resources.read', 'deny')
  await delay(270)
  assert.equal(await m.run('lab.data.get("latest")'), null)
  await m.press('Connect')
  await m.review('system.resources.read')
  await until(async () => !!(await m.run('lab.data.get("latest")')))
  const actual = await m.run('lab.data.get("latest")')
  assert.ok(actual.totalMB > 0 && actual.cores > 0)
  await d.native('lookout-live', 'Lookout')
  await m.press('Start monitoring')
  await m.review('automations.schedule')
  await until(async () => (await d.state()).flows.some((j) => j.enabled))
  const initial = (await d.state()).flows.find((j) => j.enabled)
  assert.equal(initial.appId, m.id)
  await d.close('Lookout')
  await d.call('automation', { id: initial.id, action: 'run' })
  const bg = await m.review('system.resources.read', 'allow', true)
  assert.ok(!bg.yolo)
  await until(async () => (await d.state()).executions[0]?.end)
  const afterManual = await d.state()
  assert.equal(afterManual.executions[0].state, 'Completed')
  const expected = afterManual.flows[0].next
  await d.app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) win.close()
  })
  await delay(500)
  const count = () => d.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  assert.equal(await count(), 0)
  const now = Date.now()
  console.log(
    'All windows closed. Waiting for the tray schedule in',
    Math.round((expected - now) / 1000),
    'seconds.',
  )
  await delay(Math.max(1000, expected - Date.now() + 14000))
  assert.equal(await count(), 0)
  const waiting = d.app.waitForEvent('window', { timeout: 14000 })
  await d.app.evaluate(({ app }) => app.emit('activate'))
  const again = await waiting
  await again.locator('nav').waitFor()
  const command = (name, value) => again.evaluate(([n, v]) => desktop.call(n, v), [name, value])
  const snapshot = () => command('snapshot', null)
  const ss = await snapshot(),
    next = ss.flows.find((j) => j.id === initial.id)
  assert.ok(next.last >= now && next.enabled && !next.issue)
  assert.equal(ss.executions[0].state, 'Completed')
  assert.ok(ss.executions[0].at >= now && ss.executions.length === 2)
  const grant = ss.grants.find((g) => g.background && g.capability === 'system.resources.read')
  await command('revoke', grant.id)
  assert.equal((await snapshot()).flows[0].enabled, false)
  await command('automation', { id: next.id, action: 'resume' })
  await command('automation', { id: next.id, action: 'run' })
  await until(async () => (await snapshot()).approvals.some((a) => a.job === next.id))
  const [approval] = (await snapshot()).approvals
  assert.ok(approval.background && !approval.metered)
  await command('respond', { id: approval.id, choice: 'deny' })
  await until(async () => !!(await snapshot()).executions[0].end)
  assert.equal((await snapshot()).flows[0].enabled, false)
  report.monitor = {
    isolated: true,
    source: 'system.resources.read',
    denied: true,
    windowsClosed: now,
    scheduled: expected,
    ran: next.last,
    completed: true,
    revoked: true,
  }
  console.log(report.monitor)
}
try {
  await d.ready()
  if (process.argv.includes('--authorized-codex')) await runtime()
  if (!process.argv.includes('--runtime-only')) await monitor()
} catch (error) {
  await d.shot('runtime2-failure', '.local').catch(() => {})
  throw error
} finally {
  writeFileSync('.local/runtime2.json', JSON.stringify(report, null, 2))
  await d.app.close()
}
