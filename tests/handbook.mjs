import { example } from './handbook.ts'
import { archive } from '../src/core/build.ts'
import { openFixture, importFixture } from './apps.mjs'
import { control } from './flagship.mjs'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const d = await openFixture('handbook')
try {
  const file = resolve('.local', 'example.artifact.json')
  writeFileSync(file, archive(example))
  const name = example.manifest.name
  await importFixture(d, name, true, file)
  await d.show(name, false)
  const c = control(d, name)
  await c.wait('Ready')
  assert.equal(await c.run('document.querySelector("#note").value'), '')
  await c.input('#note', 'Bring the revised invoice')
  await c.click('#save')
  await c.wait('Saved')
  await d.close(name)
  await d.show(name, false)
  await c.wait('Ready')
  assert.equal(await c.run('document.querySelector("#note").value'), 'Bring the revised invoice')
  console.log(
    'Developer guide passes its declared interactions in Studio, saves a note and restores it after reopening.',
  )
} finally {
  await d.app.close()
}
