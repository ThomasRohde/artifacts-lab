import { openFixture, importFixture } from './apps.mjs'
import { until } from './electron.mjs'
import { archive } from '../src/core/build.ts'
import { starter } from '../src/shared/project.ts'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const d = await openFixture('reader2')
try {
  const name = 'Reading room',
    file = resolve('.local/reader-test.artifact.json')
  const required = [
    'documents.extract',
    'files.pick',
    'files.read',
    'files.save',
    'window.state',
    'window.set',
    'system.displays',
  ]
  writeFileSync(
    file,
    archive({
      ...starter,
      manifest: { ...starter.manifest, name, capabilities: { required, optional: [] } },
    }),
  )
  await importFixture(d, name, true, file)
  await d.show(name, false)
  const run = (expr) => d.guest(name, false, expr)
  async function approved(code) {
    const done = run(code)
    const answering = async () => {
      await until(async () => !!(await d.state()).approvals.length, 5000)
      const a = (await d.state()).approvals[0]
      await d.call('respond', { id: a.id, choice: 'once' })
    }
    await Promise.race([done, answering()])
    return done
  }
  for (const ext of ['txt', 'md', 'csv', 'json', 'docx', 'xlsx', 'pdf']) {
    const result = await run(`(async()=>{
  const format="${ext}"
  try{
   const doc=await lab.documents.generate({format,name:"Schedule",text:"12.30 Project meeting",table:[["Project meeting","12.30"]],value:{subject:"Project meeting"}})
   const page=await lab.documents.extract({format,base64:doc.base64,...(format==='pdf'?{page:1}:{})})
   return {size:doc.bytes,content:page.text.includes('Project meeting'),preview:page.preview?.length}
  }catch(e){return {error:e.message,code:e.code}}
 })()`)
    console.log(ext, result)
    assert.ok(result.content)
    if (ext === 'pdf') assert.ok(result.preview > 1000)
  }
  const state = await approved('lab.window.state()')
  assert.ok(state.width)
  await approved('lab.window.set({width:830,height:660})')
  await until(async () => (await d.state()).openIds.length)
  const changed = await approved('lab.window.state()')
  // Integer device pixels can round a logical width up or down at fractional Windows scales.
  assert.ok(Math.abs(changed.width-830)<=1)
  assert.ok(Math.abs(changed.height-660)<=1)
  const docs = resolve('out', 'native-' + d.root.split('-').at(-1))
  mkdirSync(docs, { recursive: true })
  const dest = resolve(docs, 'approved.txt')
  await d.app.evaluate(({ dialog }, dest) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: dest })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dest] })
  }, dest)
  assert.ok(await approved('lab.files.save({name:"approved.txt",text:"Test only"})'))
  assert.equal(readFileSync(dest, 'utf8'), 'Test only')
  const item = await approved('lab.files.pick()')
  assert.equal(item.name, 'approved.txt')
  assert.equal('path' in item, false)
  const read = 'lab.files.read({handle:"' + item.id + '"})'
  assert.equal(await approved(read), 'Test only')
  await run('lab.files.release("' + item.id + '")')
  assert.equal(await run(read + '.catch(e=>e.code)'), 'DENIED')
  console.log('Native isolated reader, placement, file write, open and revoke passed')
} finally {
  await d.app.close()
}
