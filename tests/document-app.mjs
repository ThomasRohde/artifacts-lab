import { bill, bill2 } from '../scripts/practice.ts'
import { openFixture, importFixture, capture } from './apps.mjs'
import { control } from './flagship.mjs'
import { until, delay } from './electron.mjs'
import { chooser } from './brief.mjs'
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
export async function installDocuments(d) {
  const name = 'Document Intelligence'
  const id = await importFixture(d, name, true)
  await d.show(name, false)
  const c = control(d, name)
  const { run, has, wait, press, review, click, input } = c
  const root = resolve('out', 'fixture-doclibrary')
  mkdirSync(root, { recursive: true })
  const folder = mkdtempSync(resolve(root, 'Press-'))
  const office = async (format, name, text) => {
    const data = await run(
      'lab.documents.generate(' + JSON.stringify({ name, format, text }) + ').then(x=>x.base64)',
    )
    writeFileSync(resolve(folder, name + '.' + format), Buffer.from(data, 'base64'))
  }
  await office('pdf', 'Press invoice', bill)
  await office('docx', 'Press invoice revised', bill2)
  await office(
    'docx',
    'Interview notes',
    'Photographers will meet at the east entrance of the museum for the guided tour. The collection includes maps, exhibits and shipping records from the nineteenth century.',
  )
  writeFileSync(
    resolve(folder, 'Coastal habitats.md'),
    '# Migratory birds\n\nWild birds migrate to warmer forests when food becomes scarce. The estuary shelters hundreds of waterfowl each spring.\n\n## Observations\n' +
      Array.from(
        { length: 44 },
        (_, i) =>
          'Area ' + (i + 1) + ' contains protected reeds and nesting colonies. Preserve the shoreline.',
      ).join('\n'),
  )
  writeFileSync(
    resolve(folder, 'Transport study.txt'),
    'The racing car finished the final lap. The driver considered the weekend a success. The mechanical team adjusted the suspension overnight.',
  )
  writeFileSync(
    resolve(folder, 'Distribution.csv'),
    'Region,Copies\nCopenhagen,260\nAarhus,150\nOdense,90\nAalborg,100',
  )
  await chooser(d, folder)
  await click('.doc-watch button')
  await press('Choose folder')
  await until(async () => (await d.state()).approvals.length)
  if ((await d.state()).approvals[0].capability === 'files.folder.pick')
    await review('files.folder.pick', 'once')
  await review('files.list')
  await review('files.folder.watch')
  await wait('Import selection (6)')
  await delay(240)
  await press('Import selection (6)')
  const grant = await review('documents.extract')
  assert.match(grant.detail, /all supported documents/)
  await wait('6 indexed', 34000)
  const inspect = async (x) => {
    await click('button.doc-entry[title="' + x + '"]')
    await until(() => run('document.querySelector(".doc-intro h2")?.innerText===' + JSON.stringify(x)))
  }
  await inspect('Press invoice.pdf')
  await until(() => run('document.querySelectorAll(".fact").length>=5'))
  await capture(d, name, false, 'documents')
  await click('.fact')
  await wait('¶1')
  assert.ok(await run('!!document.querySelector(".doc-part.marked")'))
  await press('Original')
  await until(() => run('!!document.querySelector(".ui-doc img")'))
  await press('Compare')
  const revised = await run(
    'lab.data.collection("shelf").where("name","=","Press invoice revised.docx").all().then(r=>r[0].id)',
  )
  await c.select('[aria-label="Compare with"]', revised)
  await wait('4,275.00')
  await capture(d, name, false, 'comparison')
  await input('[aria-label="Search library"]', 'nineteenth')
  await press('Search')
  await wait('1 matching')
  await click('button.doc-hit')
  await wait('nineteenth century')
  let once = true
  for (const file of ['Coastal habitats.md', 'Transport study.txt', 'Press invoice.pdf']) {
    await inspect(file)
    await press('Index for meaning')
    if (once) {
      const first = await review('ai.embeddings.create')
      assert.ok(!first.metered && first.detail.includes('on this PC'))
      once = false
    }
    await wait('is indexed by meaning')
  }
  await input('[aria-label="Search library"]', 'How much money do I owe?')
  await press('Search')
  await wait('similar passage')
  assert.match(await run('document.querySelector(".doc-hit").innerText'), /Press invoice\.pdf/)
  await capture(d, name, false, 'meaning')
  await click('.doc-hit')
  await press('Publish')
  await click('.doc-dialog>label input')
  await press('Publish selection')
  await review('actions.publish')
  await review('datasets.publish')
  await wait('Published 1 title')
  await press('Publish')
  await run('document.querySelectorAll(".file-choices input:not(:checked)").forEach(x=>x.click())')
  await press('Publish selection')
  await wait('Published 6 titles')
  writeFileSync(resolve(folder, 'New manuscript.md'), 'This story opens at dawn on the old pier.')
  await wait('Review changes', 8000)
  await press('Review changes')
  await wait('Import selection (1)')
  await press('Import selection (1)')
  await wait('1 indexed')
  assert.ok(await has('New manuscript.md'))
  return { name, id, folder, ...c }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const d = await openFixture('document-app2')
  try {
    const c = await installDocuments(d)
    await d.close(c.name)
    await d.show(c.name, false)
    await c.wait('Watch paused')
    assert.equal(await c.run('lab.data.collection("shelf").all().then(a=>a.length)'), 7)
    console.log(
      'Document Intelligence folder watch, local facts, PDF preview, Word comparison, keyword and offline semantic rankings, publication and restart passed.',
    )
  } catch (err) {
    console.log(
      ((await d.guest('Document Intelligence', false, 'document.body.innerText')) || '').slice(-940),
    )
    console.log((await d.state()).approvals.map((a) => a.capability))
    throw err
  } finally {
    await d.app.close()
  }
}
