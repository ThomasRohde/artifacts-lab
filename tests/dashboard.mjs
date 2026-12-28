import { openFixture, importFixture, capture } from './apps.mjs'
import { control } from './flagship.mjs'
import { installBrief } from './brief.mjs'
import { installDocuments } from './document-app.mjs'
import { until, delay } from './electron.mjs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const board = 'Personal Dashboard'
const pick = (name) => '.board-edit [data-source="' + name + '"] button.minor'
const added = (v) => 'lab.datasets.list().then(x=>x.find(v=>v.name==="' + v + '")?.grant)'
const publish = async (q, percent, approve = false) => {
  const data = {
    service: 'Sample account',
    observed: new Date().toISOString(),
    threshold: 80,
    windows: [
      {
        name: 'Session',
        percent: 41,
        unit: '%',
        resetsAt: new Date(Date.now() + 82 * 60000).toISOString(),
      },
      {
        name: 'Weekly',
        percent,
        unit: '%',
        resetsAt: new Date(Date.now() + 97 * 3600000).toISOString(),
      },
    ],
  }
  const work = q.run(
    'lab.datasets.publish(' + JSON.stringify({ name: 'quota.overview', rows: [data] }) + ')',
  )
  if (approve) await q.review('datasets.publish')
  await work
}
async function additional(d, c) {
  const name = 'Ferry board'
  const file = resolve('examples', 'v2', 'Ferry-board.artifact.json')
  const id = await importFixture(d, name, true, file)
  await d.show(name, false)
  const p = control(d, name)
  await p.press('Publish')
  await p.review('datasets.publish')
  await p.wait('Shared')
  await c.wait('Departures')
  await d.close(name)
  await c.click(pick('harbour.departures'))
  await c.review('datasets.read', 'once')
  await c.press('Done')
  await c.wait('Island ferry')
  assert.equal(await c.run(added('harbour.departures')), undefined)
  await capture(d, board, false, 'dashboard-new')
  await d.close(board)
  await d.show(board, false)
  await c.wait('Reconnect')
  assert.ok(!(await c.has('Island ferry')))
  assert.equal((await d.state()).approvals.length, 0)
  console.log(
    'Newly installed dataset appeared without a restart, once-only read expired without prompting.',
  )
  await d.call('remove', { id, erase: false })
}
export async function makeBoard(d) {
  const b = await installBrief(d)
  await d.close(b.name)
  const doc = await installDocuments(d)
  await d.close(doc.name)
  const id = await importFixture(d, 'Quota', true)
  await d.show('Quota', false)
  const q = control(d, 'Quota')
  await publish(q, 63, true)
  const consumer = await importFixture(d, board, true)
  await d.show(board, false)
  const c = control(d, board)
  const { press, wait, run, click, review, has } = c
  await wait('Available to connect')
  await capture(d, board, false, 'dashboard-first')
  await press('Show CPU and memory')
  await until(async () => !!(await d.state()).approvals.length || (await has('logical cores')))
  if ((await d.state()).approvals.length) await review('system.resources.read')
  await wait('logical cores')
  await click('.cmd .plum')
  await wait('Latest briefing')
  for (const [item, cap] of [
    ['brief.today', 'actions.invoke'],
    ['brief.agenda', 'datasets.read'],
    ['quota.overview', 'datasets.read'],
    ['documents.recent', 'datasets.read'],
  ]) {
    await click(pick(item))
    await review(cap)
    await until(() => run('!document.querySelector(' + JSON.stringify(pick(item)) + ')'))
    console.log('Connected', item)
  }
  await capture(d, board, false, 'dashboard-sources')
  await press('Done')
  await wait('Harbour walking tour')
  await wait('63% used')
  await wait('Press invoice')
  await wait('The day starts with')
  assert.ok(
    !(await has('Private task detail')) &&
      !(await has('Private meeting detail')) &&
      !(await has('The print studio')),
  )
  await publish(q, 83)
  await wait('83% used')
  await d.close('Quota')
  await click('.cmd .faint')
  await wait('83% used')
  await delay(400)
  await capture(d, board, false, 'dashboard')
  assert.equal((await d.state()).approvals.length, 0)
  return { ...c, id, consumer, b, doc }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const d = await openFixture('dashboard2')
  const c = control(d, board)
  try {
    const { id, consumer, doc } = await makeBoard(d)
    const { run, press, wait, has, click, review, input } = c
    await press('Customize')
    await click('[aria-label="Move Tasks up"]')
    await capture(d, board, false, 'dashboard-edit')
    await press('Done')
    await d.close(board)
    assert.equal(await run('true'), null)
    await d.show(board, false)
    await wait('83% used')
    await wait('Harbour walking tour')
    assert.ok(
      await run(
        'document.querySelector(\".widget-tasks\").compareDocumentPosition(document.querySelector(\".widget-calendar\")) & 4',
      ),
    )
    assert.ok(
      !(await run(
        'lab.settings.get("widgets").then(w=>JSON.stringify(w).includes("Harbour walking tour"))',
      )),
    )
    assert.equal((await d.state()).approvals.length, 0)
    await click('.cmd .plum')
    await click(pick('documents.search'))
    await input('.parameters input', 'invoice')
    await press('Run')
    await review('actions.invoke')
    await wait('EUR 4,680')
    await click('[aria-label="Open Document Intelligence · Find a passage"]')
    await review('apps.open', 'once')
    await doc.wait('New manuscript.md')
    await until(() => doc.run('document.activeElement?.getAttribute("aria-label")==="Search library"'))
    await d.close(doc.name)
    const source = await d.call('source', { id })
    source.manifest.description = 'Compatible release with the same published schema.'
    await d.call('saveSource', { id, source })
    await d.call('install', { id, desktop: false })
    assert.equal((await d.project('Quota')).installed.version, 2)
    const key = await run(added('quota.overview'))
    assert.ok(key)
    await click('.cmd .faint')
    await delay(400)
    assert.ok(await has('83% used'))
    assert.equal((await d.state()).approvals.length, 0)
    await d.call('revoke', key)
    await wait('Access was revoked')
    assert.ok(!(await has('83% used')))
    await press('Reconnect')
    await review('datasets.read')
    await wait('83% used')
    await d.call('remove', { id, erase: false })
    await wait('published view is unavailable')
    assert.ok(!(await has('83% used')) && (await has('Harbour walking tour')))
    await capture(d, board, false, 'dashboard-lost')
    await press('Remove view')
    await click('.cmd .plum')
    await additional(d, c)
    assert.equal(
      (await d.state()).grants.filter((g) => g.appId === consumer && g.capability === 'datasets.read')
        .length,
      2,
    )
    console.log(
      'Journey D passed. Independent applications, explicit reads, live changes, queries, deep links, compatible upgrade, revoke, removal and graceful recovery.',
    )
  } catch (e) {
    console.error((await c.run('document.body.innerText'))?.slice(-1700))
    console.error((await d.state()).approvals.map((a) => a.capability))
    throw e
  } finally {
    await d.app.close()
  }
}
