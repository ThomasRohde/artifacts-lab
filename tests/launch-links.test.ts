import { hostAppId, ownedLabLink } from '../src/core/launch-links'
import { win32 } from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
test('Windows keeps installed, development and test identities separate', () => {
  const personal = hostAppId('Personal')
  const work = hostAppId('Work')
  assert.equal(personal, 'ArtifactsLab.Personal')
  assert.equal(work, 'ArtifactsLab.Work')
  const fixture = hostAppId('Personal', 'C:\\Temp\\Lab-A')
  const dev = hostAppId('Personal', 'C:\\Lab\\Development')
  assert.equal(fixture, hostAppId('Personal', 'c:\\temp\\lab-a'))
  const ids = [
    personal,
    work,
    dev,
    fixture,
    hostAppId('Personal', 'C:\\Temp\\Lab-B'),
    hostAppId('Work', 'C:\\Temp\\Lab-A'),
  ]
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) {
    assert.match(id, /^[\w.]+$/)
    assert.ok(id.length + 33 <= 128)
  }
  assert.equal(
    ownedLabLink(
      {
        target: 'C:\\Lab\\Versions\\2.1.1-123456abcdef\\Artifacts Lab.exe',
        appUserModelId: fixture,
      },
      'C:\\Lab\\Versions',
      'Personal',
    ),
    false,
  )
})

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
