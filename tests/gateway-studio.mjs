import { openFixture, wide } from './apps.mjs'
import { delay, until } from './electron.mjs'
import { control } from './flagship.mjs'
import { execFile } from 'node:child_process'
import { strict as assert } from 'node:assert'
const d = await openFixture('gateway-studio')
d.page.setDefaultTimeout(5800)
const page = d.page,
  name = 'Build Journal',
  preview = control(d, name, true),
  installed = control(d, name)
const shot = (n) => d.shot(n, '.local')
try {
  await wide(d, 1220, 860)
  await d.call('settings', { theme: 'Light', desktop: false })
  await d.click('Examples')
  const examples = page.getByRole('dialog', { name: 'Examples' })
  await examples.waitFor()
  const layout = await examples.evaluate((dialog) => ({
    columns: new Set([...dialog.querySelectorAll('article')].map((card) => card.offsetLeft)).size,
    overflow: dialog.scrollWidth - dialog.clientWidth,
    count: dialog.querySelectorAll('article').length,
  }))
  assert.equal(layout.columns, 3)
  assert.equal(layout.overflow, 0)
  assert.equal(layout.count, 9)
  assert.equal(await page.getByRole('button', { name: 'Install Lab', exact: true }).count(), 0)
  await shot('gw-examples')
  await d.click('Create in Studio', page.locator('.gw-example').filter({ hasText: name }))
  await preview.wait('Release notes', 20000)
  await d.click('Test Gateway')
  const trial = page.locator('dialog[open]')
  const field = trial.getByLabel('Capability', { exact: true })
  await trial
    .getByLabel('Test input')
    .fill(JSON.stringify({ label: 'Studio preview', outcome: 'failure' }))
  await d.click('Send test event', trial)
  await trial.getByText('Validated response', { exact: true }).waitFor()
  await shot('gw-studio')
  await d.click('Malformed input', trial)
  await d.click('Send test event', trial)
  await until(
    async () =>
      !!(await trial.locator('.gw-result pre').innerText()).match(
        /unexpected|unknown|required|field|missing|invalid|schema/i,
      ),
  )
  await field.selectOption('build.summary')
  await d.click('Read result', trial)
  await until(async () => (await trial.innerText()).includes('"failure": 1'))
  await trial.getByLabel('Simulated client').selectOption('deny')
  await d.click('Read result', trial)
  await until(async () => (await trial.innerText()).includes('no permission'))
  await trial.getByLabel('Simulated client').selectOption('allow')
  await field.selectOption('build.changed')
  await d.click('Read changes', trial)
  await until(async () => (await trial.innerText()).includes('"source": "build.finished"'))
  await field.selectOption('notes.create')
  await trial.getByLabel('Test input').fill('{"text":"Preview only"}')
  await d.click('Run action', trial)
  await trial.getByText('Validated response', { exact: true }).waitFor()
  await d.click('Close', trial)
  await preview.wait('Studio preview')
  await preview.wait('Preview only')
  await d.click('Install')
  await d.click('Install on Windows')
  await until(async () => !!(await d.project(name))?.installed)
  const app = (await d.project(name)).id
  await d.click('Connections')
  await d.click('Gateway')
  await d.click('Connect a client')
  await trial.locator('button').filter({ hasText: 'Command line' }).click()
  await d.click('Choose access', trial)
  for (const name of ['Build summary', 'Record build', 'Add a note', 'Release notes']) {
    await trial.locator('.gw-choice').filter({ hasText: name }).locator('input').check()
  }
  for (const name of ['build.finished', 'notes.create', 'notes.list'])
    await trial.getByLabel('Permission for ' + name).selectOption('always')
  await shot('gw-permissions')
  await d.click('Approve 4 operations', trial)
  await trial.getByText('Connection ready').waitFor()
  await d.click('Done', trial)
  await shot('gw-service')
  const st = await d.call('gatewayStatus')
  assert(st.enabled && !st.port)
  await page
    .getByText(/^Capabilities and schemas ·/)
    .first()
    .click()
  await page.getByText(app, { exact: true }).first().waitFor()
  const helper = st.helper
  function run(op, name, input) {
    return new Promise((ok, reject) => {
      const c = execFile(
        helper,
        ['--json', op, app, name, ...(input ? ['--stdin'] : [])],
        { timeout: 10000, windowsHide: true },
        (e, out, err) => (e ? reject(Error(err)) : ok(JSON.parse(out))),
      )
      c.stdin.end(input ? JSON.stringify(input) : '')
    })
  }
  assert.equal((await run('query', 'build.summary')).count, 0)
  assert.equal((await run('query', 'notes.list')).items.length, 0)
  await run('invoke', 'notes.create', { text: 'Ready for review' })
  await run('emit', 'build.finished', { label: 'Windows build', outcome: 'success' })
  assert.equal((await run('query', 'build.summary')).success, 1)
  await assert.rejects(run('query', 'build.list'))
  await d.show(name, false)
  await installed.wait('Ready for review')
  await installed.wait('Windows build')
  assert.equal(await installed.has('Preview only'), false)
  const p = await d.project(name)
  assert.equal(p.id, app)
  assert.equal((await d.call('exampleCopies')).journal, app)
  assert.equal(await d.call('example', { name: 'journal', install: true }), app)
  // An unrelated app can share the title but cannot stand in for the bundled example.
  const source = await d.call('source', { id: app })
  source.manifest.description = 'Independently edited copy'
  await d.call('saveSource', { id: app, source })
  await d.call('install', { id: app, desktop: false })
  assert.equal((await d.call('exampleCopies')).journal, undefined)
  const bundled = await d.call('example', { name: 'journal', install: true })
  assert.notEqual(bundled, app)
  assert.equal((await d.call('exampleCopies')).journal, bundled)
  assert.equal((await d.call('source', { id: app })).manifest.description, source.manifest.description)
  console.log(
    'PASS · Studio isolation, preview test event, malformed input, denial, topic replay, action, install, wizard, CLI and persisted state',
  )
} catch (e) {
  console.warn(
    'Panel',
    await page
      .locator('body')
      .innerText()
      .then((s) => s.slice(-540)),
  )
  await shot('gw-check')
  throw e
} finally {
  await d.app.close()
}
