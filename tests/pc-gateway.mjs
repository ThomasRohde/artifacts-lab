// Real packaged client and named pipe, with Tune's window closed. Only
// a fixed, argument-free capacity report may reach this test's CLI.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { openFixture, importFixture } from './apps.mjs'
import { until } from './electron.mjs'
import { approve } from './pulse-ui.mjs'
const d = await openFixture('pc-gateway')
try {
  const app = await importFixture(d, 'Tune my PC', true)
  const gateway = (q) => d.call('gatewayManage', q)
  await gateway({ op: 'settings', enabled: true })
  const name = 'storage.capacity'
  const first = await approve(d, 'cli', [name], app)
  const { helper } = await d.call('gatewayStatus')
  const call = (client, input = {}, operation = name) =>
    new Promise((resolve) => {
      const child = execFile(
        helper,
        ['invoke', app, operation, '--json', '--stdin', '--timeout', '45000', '--client', client],
        { windowsHide: true, timeout: 48000 },
        (error, out, err) => resolve({ ok: !error, out, err }),
      )
      child.stdin.on('error', () => {})
      child.stdin.end(JSON.stringify(input))
    })
  async function review(client, request) {
    let a
    await until(async () => !!(a = (await d.state()).approvals.find((a) => a.pc?.external)), 13000)
    assert.equal(a.appId, app)
    assert.ok(a.background && !a.yolo && a.pc.external.includes(client.slice(0, 8)))
    assert.equal(a.pc.operation, 'capacity')
    assert.deepEqual(JSON.parse(a.pc.parameters), {})
    if (client === first) {
      await d.page.getByText('Requested by', { exact: false }).first().waitFor({ timeout: 5000 })
      mkdirSync('.local', { recursive: true })
      await d.page.screenshot({ path: '.local/pc-gateway.png' })
    }
    await d.page
      .getByRole('button', {
        name: client === first ? 'Always allow this operation' : 'Deny',
        exact: true,
      })
      .click({ timeout: 8000 })
    return request
  }
  assert.equal((await call(first, { command: 'untrusted' })).ok, false)
  assert.equal((await call(first, {}, 'recycle')).ok, false)
  assert.equal((await d.state()).approvals.length, 0)
  const result = await review(first, call(first))
  assert.ok(result.ok, result.err)
  const data = JSON.parse(result.out)
  assert.deepEqual(Object.keys(data).sort(), ['available', 'capacity', 'volumes'])
  assert.ok(
    data.volumes >= 1 && data.capacity > 0 && data.available >= 0 && data.available <= data.capacity,
  )
  const again = await call(first)
  assert.ok(again.ok, again.err)
  assert.equal(JSON.parse(again.out).capacity, data.capacity)
  const second = await approve(d, 'cli', [name], app)
  const rejected = await review(second, call(second))
  assert.equal(rejected.ok, false)
  assert.ok((await d.state()).grants.some((g) => g.pc?.client?.registration === first))
  await gateway({ op: 'revoke', client: first })
  assert.ok(!(await d.state()).grants.some((g) => g.pc?.client?.registration === first))
  assert.equal((await call(first)).ok, false)
  assert.equal((await d.state()).approvals.length, 0)
  console.log(
    'PASS Closed app · Gateway client and native approval, fixed response, extra fields refused, remembered scope, second client denial and first client revocation.',
  )
} finally {
  await d.app.close()
}
