// Load only checked source into a closed, clean Windows test profile. The interactive
// import and per-app approval path is covered separately in tests/dashboard.mjs.
import { tmpdir } from 'node:os'
import { relative, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { unpack, compile } from '../src/core/build.ts'
import assert from 'node:assert/strict'
const root = resolve(process.env.ARTIFACTS_LAB_TEST_ROOT || '')
assert.match(relative(tmpdir(), root), /^ArtifactsLab-test-shipped-[a-f0-9]{32}$/)
const build = JSON.parse(readFileSync('out/build.json', 'utf8'))
const compiler = resolve('release', build.version, 'Windows', 'resources', 'esbuild.exe')
const db = new Registry(policyFor('Personal', root))
try {
  assert.equal(db.all('project').length, 0)
  for (const name of [
    'Morning Brief',
    'Document Intelligence',
    'Personal Dashboard',
    'Quota',
    'Developer Pulse',
    'Build Journal',
    'Tune my PC',
    'Process Lens',
    'Toolbox',
  ]) {
    const source = unpack(readFileSync('release/Applications/' + name + '.artifact.json', 'utf8'))
    assert.equal(source.manifest.name, name)
    const compiled = await compile(source, compiler, root)
    const p = db.add(name, { provider: 'codex' })
    db.publishDraft(p.id, compiled, 'Application launch check')
    db.release(p.id, compiled.hash)
  }
  assert.equal(db.all('grant').length, 0)
} finally {
  db.close()
}
