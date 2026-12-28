import { openFixture, importFixture, wide, capture } from './apps.mjs'
import { until, delay } from './electron.mjs'
import { starter } from '../src/shared/project.ts'
import { archive } from '../src/core/build.ts'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const d = await openFixture('explore2')
try {
  const { page, click } = d
  const by = (label) => page.getByLabel(label, { exact: true })
  page.setDefaultTimeout(5800)
  await wide(d, 1290, 878)
  await click('Explorer')
  await page.getByText('What to expect', { exact: true }).waitFor()
  await d.shot('explorer', '.local')
  await click('Select Read calendar events')
  await click('Select Read tasks')
  await click('Playground')
  await click('Run example')
  await page.getByText('Simulated result', { exact: false }).first().waitFor()
  await page.locator('.ex-response').scrollIntoViewIfNeeded()
  await delay(200)
  await d.shot('playground', '.local')
  await d.call('settings', { theme: 'Dark' })
  await wide(d, 920, 650)
  await d.shot('explorer-small', '.local')
  assert.ok(
    await page.locator('.ex-build').evaluate((el) => el.offsetWidth <= el.parentElement.clientWidth),
  )
  await wide(d, 1290, 878)
  await d.call('settings', { theme: 'Light' })
  await by('Example scenario').selectOption('Sign-in expired')
  await click('Run example')
  await page.getByText('Simulated result · SIGN_IN').waitFor()
  await click('Reference')
  assert.match(await page.locator('.ex-code').innerText(), /lab\.calendar\.events/)
  await by('Search capabilities').fill('system.resources.read')
  await click('Playground')
  await click('Live read')
  await click('Review live read')
  await click('Allow once')
  await page.getByText('Live read · Completed').waitFor()
  assert.equal((await d.state()).grants.length, 0)
  await click('Components')
  await page.locator('.gallery-live table').waitFor()
  await page.getByRole('button', { name: 'Tasks', exact: true }).click()
  assert.match(
    await page.locator('.gallery-live tbody tr:first-child input').inputValue(),
    /Weekly review/,
  )
  await d.shot('components', '.local')
  const list = page.locator('.gallery-index button')
  assert.equal(await list.count(), 47)
  for (let i = 0; i < (await list.count()); i++) {
    const button = list.nth(i),
      name = await button.innerText()
    await button.click()
    await until(
      async () => (await page.locator('.gallery-content h2').first().innerText()) === name,
      2000,
    )
    if (name === 'Audio')
      await until(() =>
        page.locator('.gallery-live audio').evaluate((a) => a.readyState > 0 && a.duration > 0),
      )
    if (name === 'Markdown') await page.locator('.gallery-live strong').waitFor()
    if (name === 'Tabs') {
      await page.getByRole('tab', { name: 'Day', exact: true }).click()
      await page.keyboard.press('ArrowRight')
      await page.getByRole('tabpanel', { name: 'Week' }).getByText('Five upcoming meetings').waitFor()
    }
  }
  await click('Capabilities')
  await click('Build with 2 selected')
  const brief = await by('Studio prompt').inputValue()
  assert.ok(brief.includes('calendar.events.read') && brief.includes('tasks.list'))
  assert.equal((await d.state()).projects[0].queue.length, 0)
  await click('Library')
  const folder = resolve('out', 'fixture-gallery')
  mkdirSync(folder, { recursive: true })
  const file = resolve(folder, 'Notebook.artifact.json')
  writeFileSync(
    file,
    archive({
      ...starter,
      manifest: { ...starter.manifest, name: 'Notebook', checks: ['h1'] },
      tsx: 'function App(){ return <LabPage title="Notebook"><UI.Markdown text={"**Design notes**\\n\\n- Review the prototype\\n- Plan the workshop"}/><UI.DataGrid rows={[{title:"Agenda",pages:2},{title:"Proposal",pages:5}]}/></LabPage> }',
    }),
  )
  await importFixture(d, 'Notebook', true, file)
  await d.show('Notebook', true)
  const read = (js) => d.guest('Notebook', true, js)
  await until(() => read('!!document.querySelector(".ui-md strong")'))
  assert.equal(await read('document.querySelector(".ui-md strong").innerText'), 'Design notes')
  await click('Change simulation')
  await by('Simulation scenario').selectOption('Quota exhausted')
  await until(
    async () => (await read('lab.testing.scenario()').catch(() => undefined)) === 'Quota exhausted',
  )
  await until(() => read('!!document.querySelector(".ui-md strong")'))
  await capture(d, 'Notebook', true, 'sdk-components')
  await d.show('Notebook', false)
  assert.equal(await d.guest('Notebook', false, 'lab.testing.scenario()'), null)
  console.log(
    'Explorer 47 controls, playground, live one-shot review, unsent Studio draft, simulated scenario change and local lazy Markdown passed.',
  )
} catch (e) {
  await d.shot('explorer-fail', '.local').catch(() => {})
  console.log((await d.page.locator('body').innerText()).slice(-900))
  throw e
} finally {
  await d.app.close()
}
