import { ownedLabLink } from '../src/core/launch-links'
import { win32 } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
test('refresh only an existing same-profile host shortcut in the installed Lab versions directory', () => {
  const base = 'C:\\Lab\\Versions'
  const link = { target: win32.join(base, '2.0.0-123456abcdef', 'Artifacts Lab.exe'), args: '' }
  assert.ok(ownedLabLink(link, base, 'Personal'))
  assert.ok(
    ownedLabLink(
      { ...link, args: '--lab-profile=Work', appUserModelId: 'ArtifactsLab.Work' },
      base,
      'Work',
    ),
  )
  assert.ok(!ownedLabLink(link, base, 'Work'))
  for (const changes of [
    { args: '--lab-profile=Work' },
    { args: '--lab-profile=Personal --lab-app=x' },
    { appUserModelId: 'another-app' },
    { target: link.target.replace('Versions', 'Versions-old') },
    { target: link.target.replace('2.0.0', 'custom') },
    { target: link.target.replace('Lab.exe', 'Lab.exe.cmd') },
  ])
    assert.equal(ownedLabLink({ ...link, ...changes }, base, 'Personal'), false)
})
