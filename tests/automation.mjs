import { openFixture, importFixture, wide } from './apps.mjs'
import { until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
const d = await openFixture('workflow2')
try {
  const { page, click } = d
  page.setDefaultTimeout(5000)
  await wide(d, 1280, 890)
  const appId = await importFixture(d, 'Quota', true)
  await d.close('Quota')
  await click('Automations')
  await click('New automation')
  const by = (name) => page.getByLabel(name, { exact: true })
  await by('Automation name').fill('Weekday usage check')
  const add = (cap) => by('Add a step').selectOption(cap)
  await add('ai.usage.sources')
  await by('Result name').fill('sources')
  await add('data.set')
  await by('Key').fill('tracked')
  await by('Value source').selectOption('sources')
  await by('Condition').selectOption('when')
  await by('Result path').fill('sources.length')
  await by('Compare to').fill('0')
  await add('notifications.show')
  await by('Title').fill('Usage check complete')
  await by('Body').fill('Your connected sources have been refreshed.')
  await d.shot('builder', '.local')
  await d.button('Save automation').first().click()
  await until(async () => (await d.state()).flows.length)
  await click('Run now')
  await until(async () => (await d.state()).approvals.some((x) => x.background))
  await d.shot('background-review', '.local')
  await d.app.evaluate(({ Notification }) => {
    Notification.prototype.show = function () {}
  })
  await click('Always allow')
  await until(async () => (await d.state()).executions[0]?.end)
  const snapshot = await d.state()
  assert.equal(snapshot.executions[0].state, 'Completed', JSON.stringify(snapshot.executions[0]))
  await page.locator('.past summary').first().click()
  await d.shot('automations', '.local')
  await click('Pause')
  assert.equal((await d.state()).flows[0].enabled, false)
  await click('Resume')
  await d.call('revoke', snapshot.grants.find((x) => x.background).id)
  assert.equal((await d.state()).flows[0].enabled, false)
  const recipe = {
    name: 'Update from Quota',
    trigger: { type: 'event', event: 'refresh' },
    steps: [
      {
        id: 'sample',
        capability: 'data.set',
        input: { key: 'viaEvent', value: { $ref: 'event.report' } },
      },
    ],
  }
  await d.call('saveFlow', { appId, recipe })
  await d.show('Quota', false)
  const app = (js) => d.guest('Quota', false, js)
  await app('lab.events.emit({name:"refresh",data:{report:42},key:"g1"})')
  await until(async () => (await app('lab.data.get("viaEvent")')) === 42)
  await app('lab.events.emit({name:"refresh",data:{report:13},key:"g1"})')
  await delay(350)
  assert.equal(await app('lab.data.get("viaEvent")'), 42)
  console.log(
    'Desktop automation builder, closed app, background review, revocation, events and duplicate suppression passed. OS notification delivery stubbed.',
  )
} catch (e) {
  await d.shot('automation-fail', '.local')
  console.log((await d.page.locator('body').innerText()).slice(-900))
  throw e
} finally {
  await d.app.close()
}
