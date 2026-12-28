import { readFileSync } from 'node:fs'
import { validateManifest } from '../src/core/manifest'
import { manifestSchema } from '../src/core/build'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { compile, archive, unpack } from '../src/core/build'
import { inspectSource } from '../src/core/semantic'
import { example, calendarExample } from './handbook'
test('the first app and connection example in the developer guide are valid Studio source', async () => {
  const result = await compile(
    example,
    resolve('node_modules/@esbuild/win32-x64/esbuild.exe'),
    process.cwd(),
  )
  assert.deepEqual(result.validation?.warnings, [])
  assert.deepEqual(unpack(archive(example)), example)
  assert.ok(calendarExample)
  const calendar = await inspectSource({
    ...example,
    manifest: {
      ...example.manifest,
      capabilities: { required: ['calendar.events.read', 'connections.connect'], optional: [] },
    },
    tsx: example.tsx + '\n' + calendarExample,
  })
  assert.deepEqual(calendar.errors, [])
  assert.deepEqual(calendar.warnings, [])
})

test('typed ledger, dataset and workflow samples match their contracts', async () => {
  const extract = (file: string, lang: string) =>
    [
      ...readFileSync('docs/' + file + '.md', 'utf8').matchAll(
        new RegExp('\\x60{3}' + lang + '\\r?\\n([\\s\\S]*?)\\x60{3}', 'g'),
      ),
    ].map((m) => m[1].trim())
  const fragment = extract('data', 'json')
  assert.equal(fragment.length, 2)
  const app = manifestSchema.parse({
    ...example.manifest,
    ...JSON.parse(fragment[0]),
    ...JSON.parse(fragment[1]),
    background: true,
    capabilities: {
      required: [
        'datasets.publish',
        'datasets.read',
        'system.resources.read',
        'notifications.show',
        'automations.schedule',
      ],
      optional: [],
    },
  })
  validateManifest(app)
  const blocks = [...extract('data', 'ts'), ...extract('automation', 'ts')]
  assert.equal(blocks.length, 3)
  const validation = await inspectSource({
    ...example,
    manifest: app,
    tsx: example.tsx + '\n' + blocks.join('\n'),
  })
  assert.deepEqual(validation.errors, [])
  assert.ok(validation.uses.includes('automations.schedule'))
})
