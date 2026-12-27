// Load the exact Studio-exported project into a closed synthetic profile for packaging tests.
import { tmpdir } from 'node:os'
import { join, resolve, relative } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { Registry } from '../src/core/registry'
import { policyFor } from '../src/core/policy'
import { unpack, compile } from '../src/core/build'
const root = resolve(process.env.ARTIFACTS_LAB_TEST_ROOT || '')
if (!/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), root)))
  throw Error('Use an isolated test root.')
const db = new Registry(policyFor('Personal', root))
const src = unpack(readFileSync('examples/Daybreak.artifact.json', 'utf8'))
const bundle = await compile(src, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
if (process.argv[2] === 'create') {
  if (db.all('project').length) throw Error('Expected clean test profile.')
  const p = db.add('Installation continuity', { provider: 'codex' })
  db.publishDraft(p.id, bundle, 'Unmodified Daybreak export')
  db.release(p.id, bundle.hash)
  db.write(p.id, 'installed', 'brews', [
    {
      id: 'one',
      name: 'Continuity roast',
      beans: 18,
      method: 'Pour over',
      ratio: 16,
      water: 288,
      at: Date.now(),
      date: new Date().toISOString(),
      created: Date.now(),
      createdAt: Date.now(),
    },
  ])
  db.saveSettings({
    ...db.settings(),
    theme: 'Light',
    desktop: true,
    retention: { previewDays: 30, historyDays: 90 },
  })
  db.setPolicy('publicData', false)
  db.put('grant', { id: p.id + ':open', appId: p.id, action: 'open', at: Date.now() })
  writeFileSync(join(root, 'fixture.json'), JSON.stringify({ id: p.id, hash: bundle.hash }))
} else {
  const expected = JSON.parse(readFileSync(join(root, 'fixture.json'), 'utf8'))
  const p = db.require('project', expected.id)
  if (!db.settings().desktop || p.installed?.hash !== expected.hash || p.installed?.hash !== bundle.hash)
    throw Error('Profile mismatch')
  if (
    db.policy.publicData ||
    db.retention().previewDays !== 30 ||
    db.get('grant', p.id + ':open')?.appId !== p.id
  )
    throw Error('Profile permissions or data choices changed')
  const records = db.read(p.id, 'installed', 'brews')
  if (!records.some((b: { name: string }) => b.name === 'Continuity roast')) throw Error('Missing brew')
  console.log(
    'App, brew and preference verified',
    p.id,
    records.map((b: { name: string }) => b.name).join(' · '),
  )
}
db.close()
