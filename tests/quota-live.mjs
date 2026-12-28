// Optional authorized allowance check. Real reads only. Never log the account, allowance or activity.
import { openFixture, importFixture } from './apps.mjs'
import { until, delay } from './electron.mjs'
import { control } from './flagship.mjs'
import assert from 'node:assert/strict'
if (!process.argv.includes('--read-allowance')) throw Error('Explicit opt-in required')
const d = await openFixture('quota-live2')
try {
  await until(async () => !(await d.state()).discovering, 55000)
  const name = 'Quota'
  const appId = await importFixture(d, name, true)
  await d.show(name, false)
  const { run, wait, press, select, review, has } = control(d, name)
  const source = await run(
    'lab.ai.usage.sources().then(a=>a.find(x=>x.name==="Codex"&&x.origin==="provider"&&x.background)?.id)',
  )
  assert.ok(source, 'No pinned Codex allowance')
  await wait('Connect')
  await select('select[aria-label="Usage source"]', source)
  await press('Connect')
  await review('ai.usage.read')
  await wait('Load history', 35000)
  await press('Load history')
  await review('ai.usage.history')
  await until(() => run('!!document.querySelector(".graph")'), 30000)
  await press('Alerts & sharing')
  await press('Publish overview')
  await review('datasets.publish')
  await wait('Overview published')
  await press('Publish activity')
  await review('actions.publish')
  await wait('Daily usage lookup published')
  await press('Schedule')
  await review('automations.schedule')
  await wait('Refresh scheduled')
  const f = (await d.state()).flows.find((x) => x.appId === appId)
  assert.ok(f?.enabled)
  await d.close(name)
  await delay(2200)
  await d.call('automation', { id: f.id, action: 'run' })
  await review('ai.usage.read', 'allow', true)
  await until(async () => (await d.state()).executions[0]?.end, 30000)
  const runState = (await d.state()).executions[0]
  assert.equal(runState.state, 'Completed', runState.issue)
  await d.show(name, false)
  await wait('Allowance over time')
  await press('Alerts & sharing')
  await press('Disconnect')
  await press('Disconnect and erase observations')
  await wait('Disconnected.')
  assert.equal((await d.state()).flows.length, 0)
  assert.equal((await d.state()).grants.filter((g) => g.capability === 'ai.usage.read').length, 0)
  assert.equal(await run('lab.data.collection("samples").all().then(r=>r.length)'), 0)
  assert.equal(await has('Allowance over time'), false)
  console.log(
    'Quota live eligible source, history, reviewed action and dataset, closed-window refresh, observations, disconnect and erase passed.',
  )
} finally {
  await d.app.close()
}
