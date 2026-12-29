// Explicit operator test only. One Windows consent prompt. No system changes.
import { desktopPc } from './pc-fixture.mjs'
import assert from 'node:assert/strict'
if (!process.argv.includes('--uac'))
  throw Error('Run with --uac only while ready to review one Windows prompt.')
const f = desktopPc()
try {
  const op = {
    file: 'check.ps1',
    purpose: 'Check whether this process has administrator rights',
    runtime: 'powershell',
    access: 'read',
  }
  const id = f.install({
    manifest: {
      name: 'Elevation check',
      sdkVersion: 2,
      capabilities: { required: ['pc.execute'] },
      pc: {
        operations: [
          { ...op, id: 'check', elevated: true },
          { ...op, id: 'normal' },
        ],
      },
    },
    css: '',
    tsx: 'function App(){return <h1>Elevation check</h1>}',
    native: {
      'check.ps1':
        '$p=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())\nWrite-LabResult ($p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))',
    },
  })
  const view = f.view(id)
  const req = view.request('pc.execute', { operation: 'check', parameters: {} }, 150000)
  const a = await f.review(req, 'hold')
  assert.ok(a.onceOnly && a.pc.elevated && !a.yolo)
  console.log('Requesting Windows approval for one check')
  f.broker.respond(a.id, 'once')
  const elevated = await req
  assert.equal(elevated.exitCode, 0)
  assert.equal(elevated.data, true)
  const regular = await f.run(view, 'normal')
  assert.equal(regular.data, false)
  assert.equal(f.db.all('grant').length, 0)
  console.log(
    'PASS UAC. Administrator in one explicitly approved process, standard user on the next call. Zero grants saved.',
  )
} finally {
  await f.close()
}
