// Real renderer and SQLite worker, synthetic data only. The optional packaged
// run uses the same isolated profile through a verified native query.
import { strict as assert } from 'node:assert'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'
import { relative, resolve } from 'node:path'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { guardVersion } from '../src/core/host-version.ts'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { Router } from '../src/gateway/router.ts'
import { openFixture, capture } from './apps.mjs'
import { desktop, inspector, delay, until } from './electron.mjs'
import { pulse, q, approve } from './pulse-ui.mjs'
const count = process.argv.includes('--large') ? 100000 : 3000
const cli = promisify(execFile)
const initial = await openFixture('history')
const { root } = initial
let id, helper, client
try {
  await initial.call('example', { name: 'pulse', install: true })
  const project = await initial.project(pulse)
  assert.ok(project.installed)
  id = project.id
  await initial.call('gatewayManage', { op: 'settings', enabled: true })
  client = await approve(initial, 'cli', ['development.summary'], id)
  helper = (await initial.call('gatewayStatus')).helper
} finally {
  await initial.app.close()
}
function seed() {
  const db = new Registry(policyFor('Personal', root))
  try {
    const r = new Router(db),
      s = r.service(id),
      source = s.spec.capabilities.find((c) => c.preset === 'development')
    const now = Date.now(),
      first = Math.max(new Date(now).setHours(0, 0, 0, 0), now - count * 100)
    for (let start = 0; start < count; start += 1000)
      r.store.atomic(() => {
        for (let i = start; i < start + 1000; i++) {
          const input = {
            agent: 'Codex',
            phase: 'PostToolUse',
            tool: 'Shell',
            category: ['Build', 'Tests', 'Read'][i % 3],
            session: 'work-' + Math.floor(i / 200),
            outcome: i % 10 ? 'success' : 'failure',
            durationMs: 20 + (i % 3000),
          }
          r.store.write(
            s,
            { ...source, notify: [] },
            { id: 'bench', repository: 'bench-' + (i % 4) },
            input,
            { id: 'event-' + i, at: Math.floor(first + ((now - first) * i) / count) },
          )
        }
      })
    assert.equal(r.store.size(id).rows, count)
    // Two independent disconnected checkouts with the same basename. Also
    // exercise a saved alias and the name cache used by the original host.
    for (const repo of ['bench-0', 'bench-1']) r.store.rememberRepository(id, repo, 'Platform')
    db.write(id, 'installed', 'settings.checkoutNames', { 'bench-2': 'My workspace' })
    db.write(id, 'installed', 'settings.repositoryNames', { 'bench-3': 'Archived checkout' })
  } finally {
    db.close()
  }
}
seed()
const d = await desktop(root)
Object.assign(d, inspector(d))
const query = async () =>
  JSON.parse(
    (
      await cli(helper, ['query', id, 'development.summary', '--client', client, '--json'], {
        timeout: 17000,
        windowsHide: true,
      })
    ).stdout,
  )
try {
  await d.page.waitForSelector('nav')
  const begin = performance.now()
  await d.show(pulse, false)
  const guest = q(d)
  await guest.wait('succeeded', 18000)
  const elapsed = Math.round(performance.now() - begin)
  const text = await guest.run('document.body.innerText')
  assert.equal(
    Number(text.match(/([\d,.\u00a0\u202f ]+) succeeded/)?.[1].replace(/\D/g, '')),
    count * 0.9,
  )
  assert.ok(await guest.run('document.body.scrollWidth<=innerWidth'))
  assert.equal((await query()).count, count)
  await delay(260)
  await capture(d, pulse, false, 'pulse-history')
  const drill = performance.now()
  await guest.click('nav button[aria-label="Repositories"]')
  await guest.wait('Operation mix', 10000)
  await guest.wait('Tests', 10000)
  await guest.wait('Archived checkout')
  await guest.wait('My workspace')
  await guest.wait('History only')
  const names = await guest.run(
    '[...document.querySelectorAll(".picker button b")].map(b=>b.textContent)',
  )
  assert.equal(names.filter((n) => n.startsWith('Platform · ')).length, 2)
  assert.equal(new Set(names).size, 4)
  const drillTime = Math.round(performance.now() - drill)
  await d.close(pulse)
  await d.show(pulse, false)
  await guest.wait('succeeded', 18000)
  await guest.click('nav button[aria-label="Data controls"]')
  const picker = 'select[aria-label="History to delete"]'
  await until(() => guest.run('!!document.querySelector(' + JSON.stringify(picker) + ')'))
  await until(() =>
    guest.run(
      'document.querySelector(' + JSON.stringify(picker) + ').textContent.includes("Archived checkout")',
    ),
  )
  assert.equal(await guest.run('document.querySelector(' + JSON.stringify(picker) + ').value'), '')
  await guest.select(picker, 'bench-2')
  assert.equal(
    await guest.run(
      'document.querySelector(' + JSON.stringify(picker) + ').selectedOptions[0].textContent',
    ),
    'My workspace',
  )
  console.log(
    'PASS Windows Desktop',
    count,
    'observations. Open to populated summary',
    elapsed,
    'ms. Repository drill-down',
    drillTime,
    'ms.',
  )
} catch (e) {
  try {
    console.warn((await q(d).run('document.body.innerText')).slice(0, 750))
  } catch {}
  throw e
} finally {
  await d.app.close()
}
if (process.argv.includes('--packaged')) {
  const version =
    process.env.npm_package_version ||
    JSON.parse((await import('node:fs')).readFileSync('package.json', 'utf8')).version
  // In development the isolated Playwright host skips the production marker.
  // This fresh SDK 2 fixture is created by the current checkout, not a 1.x user.
  assert.match(relative(tmpdir(), root), /^ArtifactsLab-test-history-[\w-]+$/i)
  guardVersion(policyFor('Personal', root).storage, version)
  const exe = resolve('release', version, 'Windows', 'Artifacts Lab.exe')
  const env = { ...process.env, ARTIFACTS_LAB_TEST_ROOT: root, ARTIFACTS_LAB_AUTOMATED: '1' }
  for (const k of Object.keys(env))
    if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY|ELECTRON_RUN_AS_NODE/i.test(k)) delete env[k]
  const child = execFile(exe, ['--lab-background'], { env, windowsHide: true, timeout: 48000 })
  try {
    let response, failure
    await until(async () => {
      if (child.exitCode !== null) throw Error('Packaged desktop exited ' + child.exitCode)
      try {
        response = await query()
        return true
      } catch (e) {
        failure = e
        return false
      }
    }, 25000).catch((e) => {
      throw failure || e
    })
    assert.equal(response.count, count)
    assert.equal(response.success, count * 0.9)
    console.log('PASS packaged ASAR reader and approved client', response.count)
  } finally {
    if (child.exitCode === null) {
      child.kill()
      await new Promise((r) => child.once('exit', r))
    }
  }
}
// Windows may briefly retain helper working directories after Electron exits.
assert.match(relative(tmpdir(), root), /^ArtifactsLab-test-history-[\w-]+$/i)
for (let attempt = 0; ; attempt++) {
  await delay(800)
  try {
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
    break
  } catch (e) {
    if (!['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(e.code) || attempt >= 8) throw e
  }
}
