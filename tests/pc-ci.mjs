// Hosted Windows agents may have a full administrator token. Exercise the
// default-deny path in that environment. Never change OS policy to run tests.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { desktopPc, nativeSource } from './pc-fixture.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const probe =
  '[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)'
const elevated = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', probe], {
  encoding: 'utf8',
  windowsHide: true,
}).trim()
assert.match(elevated, /^(True|False)$/)
test('Work blocks unapproved applications, isolated packages include their complete PC source', async (t) => {
  const f = desktopPc('Work')
  t.after(f.close)
  for (const dir of ['apps/tune', 'apps/processes', 'apps/toolbox']) {
    const source = nativeSource(dir)
    const id = f.install(source),
      v = f.view(id)
    assert.deepEqual(f.db.bundle(v.caller.hash).source.native, source.native)
    await assert.rejects(v.request('pc.execute', { operation: source.manifest.pc.operations[0].id }), {
      code: 'POLICY',
    })
  }
  assert.equal(f.broker.approvals().length, 0)
})
test('installation, broker, reviewed scope and Windows token boundary', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const v = f.view(f.install(nativeSource('apps/tune')))
  const folder = join(f.root, 'Tést nested')
  mkdirSync(folder)
  writeFileSync(join(folder, 'sample.custom'), Buffer.alloc(71001), { flag: 'wx' })
  const run = () =>
    v.request('pc.execute', { operation: 'scan', parameters: { paths: [folder] } }, 120000)
  const denied = run()
  const prompt = await f.review(denied, 'deny')
  assert.ok(prompt.pc.sources['Storage.cs'])
  assert.ok(!prompt.pc.elevated)
  await assert.rejects(denied, { code: 'DENIED' })
  const reviewed = run()
  await f.review(reviewed, 'once')
  if (elevated === 'True') {
    await assert.rejects(reviewed, { code: 'POLICY', message: /administrator rights/ })
    t.diagnostic('An already elevated host refused execution, as required.')
  } else {
    const result = await reviewed
    assert.equal(result.exitCode, 0)
    assert.equal(result.data.files, 1)
    assert.equal(result.data.logical, 71001)
    assert.equal(result.simulated, false)
    t.diagnostic('Standard host completed a native recursive scan.')
  }
  assert.equal(f.db.all('grant').filter((g) => g.pc).length, 0)
})
