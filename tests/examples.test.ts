import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { archive, compile, unpack } from '../src/core/build'

for (const name of ['Daybreak', 'Daybreak-edited', 'Lookout', 'Margin', 'Surprise']) {
  test(`example ${name} imports, contains only export fields and compiles locally`, async () => {
    const file = readFileSync(resolve('examples', name + '.artifact.json'), 'utf8')
    const source = unpack(file)
    assert.deepEqual(JSON.parse(file), JSON.parse(archive(source)))
    const compiler = resolve('node_modules/@esbuild/win32-x64/esbuild.exe')
    const bundle = await compile(source, compiler, process.cwd())
    assert.equal(bundle.hash, JSON.parse(file).hash)
  })
}
