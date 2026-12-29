import { openFixture, capture, importFixture } from './apps.mjs'
import { delay, until } from './electron.mjs'
import { q, pulse, approve } from './pulse-ui.mjs'
import { control } from './flagship.mjs'
import { execFile } from 'node:child_process'
import { strict as assert } from 'node:assert'
const name = 'Build Journal'
const d = await openFixture('pulse-share'),
  journal = control(d, name)
const gateway = (value) => d.call('gatewayManage', value)
try {
  const app = await importFixture(d, pulse, true)
  await importFixture(d, name, true)
  await gateway({ op: 'settings', enabled: true })
  const client = await approve(d, 'cli', ['development.event'], app)
  const helper = (await d.call('gatewayStatus')).helper
  const emit = (id, outcome) =>
    new Promise((resolve, reject) => {
      const c = execFile(
        helper,
        ['emit', app, 'development.event', '--json', '--stdin', '--client', client, '--id', id],
        { timeout: 8000, windowsHide: true },
        (e, out, err) => (e ? reject(Error(err)) : resolve(JSON.parse(out))),
      )
      c.stdin.end(
        JSON.stringify({
          agent: 'Codex',
          session: 'example-session',
          tool: 'Shell',
          phase: 'PostToolUse',
          category: 'Tests',
          outcome,
          durationMs: 98,
        }),
      )
    })
  await emit('one', 'success')
  await d.show(name, false)
  await journal.press('Find sources')
  await journal.wait('Connect')
  await journal.press('Connect')
  const first = await journal.review('gateway.consume')
  const second = await journal.review('gateway.consume')
  assert.notEqual(first.action, second.action)
  await journal.wait('1 tool calls')
  await emit('two', 'failure')
  await journal.wait('2 tool calls · 1 failed')
  await delay(400)
  await capture(d, name, false, 'journal-following')
  assert.equal((await d.state()).approvals.length, 0)
  console.log(
    'PASS · Discovery, separate query and topic permissions, incremental updates with provider window closed',
  )
  await d.close(name)
  await emit('three', 'success')
  await d.show(name, false)
  await journal.wait('3 tool calls · 1 failed')
  assert.equal((await d.state()).approvals.length, 0)
  console.log('PASS · Reopen applied the persisted cursor without another approval')
  await d.show(pulse, false)
  await q(d).wait('2 succeeded')
  await emit('four', 'success')
  await journal.wait('4 tool calls · 1 failed')
  await q(d).wait('3 succeeded')
  console.log('PASS · Pulse and Build Journal both observed the tool completion')
} catch (e) {
  console.warn('Journal', String(await journal.run('document.body.innerText')).slice(0, 480))
  console.warn(
    'Reviews',
    (await d.state()).approvals.map((a) => [a.capability, a.action]),
  )
  throw e
} finally {
  await d.app.close()
}
