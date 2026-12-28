import { openFixture, importFixture, capture } from './apps.mjs'
import { control } from './flagship.mjs'
import { until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { synthetic, excerpt } from '../scripts/practice.ts'
export { synthetic }
export async function chooser(d, file) {
  await d.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
  }, file)
}
export async function installBrief(d) {
  const name = 'Morning Brief'
  const folder = resolve('out', 'fixture-morning')
  mkdirSync(folder, { recursive: true })
  const snapshot = resolve(folder, 'Editorial room.json')
  writeFileSync(snapshot, JSON.stringify(synthetic))
  await chooser(d, snapshot)
  await d.call('service', { type: 'import' })
  const appId = await importFixture(d, name, true)
  await d.show(name, false)
  const c = control(d, name)
  const { press, wait, review, has, click, run, input } = c
  await wait('Read my day')
  await press('Sources')
  const clip = resolve(folder, 'Print schedule.md')
  writeFileSync(clip, excerpt)
  await chooser(d, clip)
  await press('Add document')
  await until(async () => (await d.state()).approvals.length)
  if ((await d.state()).approvals[0].capability === 'files.pick') await review('files.pick', 'once')
  await review('documents.extract', 'once')
  await wait('Saved an excerpt')
  await press('Read my day')
  for (const id of ['calendar.events.read', 'tasks.list', 'mail.messages.search']) await review(id)
  await wait('Harbour walking tour')
  await delay(240)
  await capture(d, name, false, 'morning')
  await click('.meeting:nth-of-type(3) summary')
  await wait('Overlaps another meeting')
  await click('.letter summary')
  await wait('The proofs are ready')
  await press('Draft a reply')
  await input('[aria-label="Reply"]', 'Thank you. I will pick them up this afternoon.')
  await press('Keep locally')
  await wait('Draft saved on this PC.')
  await press('Publish')
  await press('Publish this edition')
  await review('datasets.publish')
  await review('actions.publish')
  await wait('Agenda and briefing published')
  await press('Archive')
  await wait('Harbour walking tour')
  await press('Today')
  assert.equal(await run('lab.data.collection("editions").all().then(r=>r.length)'), 1)
  assert.equal(await has('Private task detail'), false)
  return { appId, name, ...c }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const d = await openFixture('brief2')
  try {
    await d.app.evaluate(({ Notification }) => {
      Notification.prototype.show = function () {}
    })
    const { name, press, review, wait, run, click } = await installBrief(d)
    await press('Schedule')
    await click('.edit-plan label:nth-of-type(4) input')
    await capture(d, name, false, 'morning-delivery')
    await press('Schedule delivery')
    await review('automations.schedule')
    await wait('Delivery scheduled')
    const f = (await d.state()).flows[0]
    assert.ok(
      f.enabled &&
        f.steps.some((s) => s.id === 'story') &&
        !f.steps.some((s) => s.capability.startsWith('ai.')),
    )
    await d.close(name)
    await d.call('automation', { id: f.id, action: 'run' })
    for (const id of [
      'calendar.events.read',
      'tasks.list',
      'mail.messages.search',
      'datasets.publish',
      'actions.publish',
      'notifications.show',
    ])
      await review(id, 'allow', true)
    await until(async () => (await d.state()).executions[0]?.end)
    const r = (await d.state()).executions[0]
    assert.equal(r.state, 'Completed', r.issue)
    await d.show(name, false)
    await wait('Harbour walking tour')
    const edition = await run('lab.data.collection("editions").all().then(r=>r[0])')
    assert.ok(
      edition.docs.length === 1 &&
        edition.events.length === 4 &&
        edition.mail.length === 3 &&
        edition.tasks.length === 4,
    )
    assert.ok(!JSON.stringify(edition).includes('Private '))
    await click('button.m-link')
    assert.ok(await run('document.querySelector("textarea").value.startsWith("Thank you.")'))
    console.log(
      'Morning Brief imported event, task and mail snapshots plus a real document. Local draft, UI publications, closed-window scheduled steps, projected fields, archive and restart verified. Notifications intercepted. No external actions.',
    )
  } catch (e) {
    console.log(((await d.guest('Morning Brief', false, 'document.body.innerText')) || '').slice(-650))
    console.log(
      (await d.state()).approvals.map((x) => x.capability),
      (await d.state()).executions
        .slice(0, 1)
        .map((x) => [x.state, x.issue, x.steps.map((s) => s.state)]),
    )
    throw e
  } finally {
    await d.app.close()
  }
}
