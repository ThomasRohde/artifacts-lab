import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { relative, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { compile } from '../src/core/build.ts'
const root = process.env.ARTIFACTS_LAB_TEST_ROOT
assert.ok(root && /^ArtifactsLab-test-patch-[a-f0-9]+$/i.test(relative(tmpdir(), resolve(root))))
const db = new Registry(policyFor('Personal', root))
const example = JSON.parse(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8')).source
const draft = 'Give me a second timer'
try {
  if (process.argv[2] === 'seed') {
    assert.equal(db.all('project').length, 0)
    const b = await compile(example, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
    const { id } = db.add('A coffee journal', { provider: 'codex' }, 'studio')
    db.publishDraft(id, b, 'Working copy')
    db.release(id, b.hash)
    db.write(id, 'installed', 'brew', { grams: 18 })
    const p = db.require('project', id)
    p.input.text = draft
    db.put('project', p)
  } else {
    assert.equal(process.argv[2], 'verify')
    const [p] = db.all('project')
    assert.equal(p.manifest.name, 'Daybreak')
    assert.equal(p.installed.hash, p.draftHash)
    assert.equal(p.input.text, draft)
    assert.deepEqual(db.read(p.id, 'installed', 'brew'), { grams: 18 })
  }
} finally {
  db.close()
}
