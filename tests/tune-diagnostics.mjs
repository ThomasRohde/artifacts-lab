import { createHash } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktopPc, nativeSource } from './pc-fixture.mjs'
import { mkdirSync, writeFileSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
test('read-only Windows diagnostics through approved Tune operations. Output reduced to counts', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const v = f.view(f.install(nativeSource('apps/tune')))
  const summary = {}
  for (const op of ['health', 'software', 'startup', 'network', 'volumes', 'capacity']) {
    const { data, elapsedMs } = await f.run(v, op)
    const clean = JSON.stringify(data)
    assert.ok(!/uninstallstring|commandline|productkey|netsh wlan show profile|password/i.test(clean))
    if (op === 'health') {
      assert.ok(data.reading.totalMB > data.reading.freeMB && data.reading.cores > 0)
      assert.ok(data.processes.length > 0)
      summary.health = {
        sampled: data.observed,
        processes: data.processes.length,
        load: data.reading.loadPercent !== null,
        latestUpdate: !!data.update,
      }
    } else if (op === 'software') {
      assert.ok(data.apps.length > 0)
      summary.software = {
        count: data.apps.length,
        withEstimate: data.apps.filter((x) => x.size > 0).length,
      }
    } else if (op === 'startup') {
      assert.ok(Array.isArray(data.entries))
      summary.startup = { count: data.entries.length }
    } else if (op === 'network') {
      assert.ok(Array.isArray(data.adapters))
      assert.equal(data.service, 'local')
      assert.equal(data.target, null)
      assert.equal(data.reference, null)
      assert.equal(data.gateway.length, 0)
      assert.ok(!/ssid|gatewayAddress|interfaceAlias/i.test(clean))
      summary.network = { adapters: data.adapters.length, signal: data.radio?.quality != null }
    } else if (op === 'volumes') {
      assert.ok(data.drives.length)
      summary.volumes = { count: data.drives.length, places: data.places.length }
    } else {
      assert.ok(data.volumes > 0 && data.available <= data.capacity)
      summary.capacity = { volumes: data.volumes }
    }
    summary[op].ms = elapsedMs
    t.diagnostic(op + ' ' + JSON.stringify(summary[op]))
  }
})
test('reversible shortcut review with a synthetic shortcut in disposable folders only', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const startup = join(f.root, 'Startup Ø'),
    inactive = join(f.root, 'Paused'),
    name = 'Disposable test.lnk'
  mkdirSync(startup)
  const target = join(startup, name)
  writeFileSync(target, 'inert placeholder')
  const expected = statSync(target, { bigint: true })
  const source = nativeSource('apps/tune')
  source.native['startup-change.ps1'] =
    ". (Join-Path $PSScriptRoot 'startup-tools.ps1')\nWrite-LabResult (Move-ReviewedShortcut $LabInput.startup $LabInput.inactive $LabInput)"
  const v = f.view(f.install(source))
  const stamp =
    expected.size +
    '-' +
    (expected.mtimeNs / 100n + 621355968000000000n) +
    '-' +
    createHash('sha256').update('inert placeholder').digest('hex').toUpperCase()
  const input = { startup, inactive, name, mode: 'disable', stamp }
  await assert.rejects(f.run(v, 'startup-change', { ...input, name: '..\\test.lnk' }))
  await assert.rejects(f.run(v, 'startup-change', { ...input, stamp: 'old' }))
  await assert.rejects(
    f.run(v, 'startup-change', { ...input, stamp: stamp.slice(0, -64) + '0'.repeat(64) }),
  )
  const moved = await f.run(v, 'startup-change', input)
  assert.ok(!existsSync(target) && existsSync(join(inactive, name)))
  await f.run(v, 'startup-change', { ...input, mode: 'restore', stamp: moved.data.stamp })
  assert.ok(existsSync(target) && !existsSync(join(inactive, name)))
})
