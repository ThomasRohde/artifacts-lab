import { desktop, delay, isolated, until, inspector } from './electron.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
if (!process.argv.includes('--authorized-generation'))
  throw Error('Requires explicit authorization for live agent generation and handover.')
const test = await desktop(isolated('journey-live2'))
const { app, page, click, button, call, ready, native, shot } = test
const { show, project, thread, guest, input } = inspector(test)
const report = {}
const name = 'Daybreak'
try {
  await ready()
  const p = await project(name),
    id = p.id
  const draft = async () => project(name)
  if (p.queue.length) {
    assert.ok(p.paused && p.queue.every((x) => x.text.includes('ratio')))
    report.interruptedRecovered = (await thread(id)).at(-1).stage === 'stopped'
    for (const q of p.queue) await call('queue', { id, item: q.id, action: 'remove' })
    await call('draft', { id, input: { text: '', media: [] } })
  }
  await show(name)
  const preview = (action) => guest(name, true, action)
  const prompt = page.getByLabel('Studio prompt')
  await native('studio-Daybreak')
  await input(name, true, '#brewName', 'Unsent recipe')
  await click('Select')
  await until(() => preview('document.documentElement.hasAttribute("data-lab-pick")'))
  await preview('document.getElementById("calcTitle").click()')
  await button('Remove selection').waitFor()
  await click('Attach preview screenshot')
  await page.locator('.chip').nth(1).waitFor()
  await prompt.fill(
    'Use the screenshot and the selected heading as a guide. In styles.css only, give this heading a bolder copper colour and a short copper rule underneath. Keep everything else intact. Tell me the heading and one visual detail from the image.',
  )
  await native('selection')
  await click('Send prompt')
  await until(async () => !!(await draft()).active)
  for (const text of [
    'Review only. In one sentence, what can I save here? Do not change files.',
    'Briefly explain the water ratio. No changes.',
  ]) {
    await prompt.fill(text)
    await click('Queue prompt')
  }
  await until(async () => (await draft()).queue.length === 2)
  await click('Pause queue')
  await button('Move earlier').last().click()
  await until(async () =>
    (await page.locator('.queueLine span').first().textContent()).includes('Briefly explain'),
  )
  await button('Edit queued prompt').first().click()
  await page
    .getByLabel('Queued text')
    .fill('Review only. What is the starting water ratio? Answer in one sentence with no file changes.')
  await click('Save prompt')
  await prompt.fill('Keep this unfinished thought.')
  await until(async () => (await draft()).queue[0].text.includes('starting water'))
  await native('queue')
  await button('Remove queued prompt').last().click()
  await until(async () => (await draft()).queue.length === 1)
  await page.locator('.agentPicker').selectOption('claude')
  await until(async () => !!(await draft()).handover)
  assert.equal((await draft()).settings.provider, 'codex')
  report.queue =
    'Queued two, paused, moved, edited, removed one and requested handover during the current turn'
  console.log(report.queue)
  await page.getByRole('dialog', { name: 'Review handover' }).waitFor({ timeout: 640000 })
  const first = (await thread(id)).at(-1)
  console.log(
    'Visual edit',
    first.stage,
    first.response,
    first.events.map((e) => e.title),
  )
  report.visual = {
    before: first.before?.hash,
    after: first.after?.hash,
    selection: first.request.selection,
    media: first.request.media.map((x) => x.name),
    result: first.response,
    files: first.changed,
  }
  assert.equal(first.stage, 'complete')
  assert.ok(
    first.before && first.after && first.hash && first.request.selection && first.request.media.length,
  )
  assert.notEqual(first.hash, p.installed.hash)
  assert.equal((await draft()).installed.hash, p.installed.hash)
  assert.equal(await prompt.inputValue(), 'Keep this unfinished thought.')
  const summary = page.getByLabel('Handover summary')
  await summary.fill((await summary.inputValue()) + '\nKeep private brew data out of your answers.')
  await native('handover')
  await click('Confirm handover')
  await until(async () => !(await draft()).handover)
  assert.equal((await draft()).settings.provider, 'claude')
  assert.equal((await draft()).queue[0].route.provider, 'claude')
  await click('Resume queue')
  await until(async () => !(await draft()).active && !(await draft()).queue.length, 640000)
  const previous = (await thread(id)).at(-1)
  console.log('Follow-up', previous.stage, previous.response.slice(0, 280))
  assert.equal(previous.provider, 'claude')
  assert.equal(previous.stage, 'complete')
  report.handover = {
    from: first.provider,
    to: previous.provider,
    response: previous.response.slice(0, 300),
  }
  await page.getByRole('button', { name: 'Compare', exact: true }).last().click()
  await page.getByLabel('Compare changes').fill('42')
  await shot('comparison')
  await click('Close')
  report.unsaved = await preview('document.getElementById("brewName")?.value')
  assert.equal(report.unsaved, 'Unsent recipe')
  await app.evaluate(({ dialog }, out) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: out })
  }, resolve('.local/generated/Daybreak-edited.artifact.json'))
  await call('exportApp', { id, installed: false })
  await prompt.fill(
    'Review the visual design, make no changes, give twenty very detailed recommendations.',
  )
  await click('Send prompt')
  await until(async () => !!(await draft()).active)
  await prompt.fill('Held after cancellation. Do not execute.')
  await click('Queue prompt')
  await until(async () => (await draft()).queue.length === 1)
  await click('Stop request')
  await until(async () => !(await draft()).active)
  assert.ok((await draft()).paused)
  assert.equal((await thread(id)).at(-1).stage, 'stopped')
  report.cancellation = 'Remaining queue paused'
  await click('Remove queued prompt')
  await until(async () => !(await draft()).queue.length)
  await native('studio-edit')
  console.log(report)
} catch (e) {
  await shot('edit-failure', '.local').catch(() => {})
  console.error(String(e).slice(0, 550))
  process.exitCode = 1
} finally {
  writeFileSync('evidence/edit.json', JSON.stringify(report, null, 2))
  await app.close()
}
