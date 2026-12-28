// Manual, opt-in. Sends two brief requests through the user's active Codex ChatGPT route.
// No keys, tool requests, web or external service actions. Reuse an existing fixture after a test interruption.
import { openFixture, capture, wide } from './apps.mjs'
import { desktop, inspector, isolated, until, delay } from './electron.mjs'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
if (!process.argv.includes('--authorized-codex'))
  throw Error('Explicit approval is required for live model tests.')
const name = 'Laplight',
  prompt =
    'Make a tiny lap counter named Laplight. Big number in output#laps starts at 0. A lime button#add adds one lap, remembers laps via lab.data. Dark ink track, clean type and one simple CSS oval. No services. Use a click check. Keep the whole reply under 640 tokens.'
const edit =
  'Add a reset button#reset and preserve the counter. Only the changed file please. Keep under 430 tokens.'
const resume = process.argv.includes('--resume')
const use = async (root) => {
  const d = await desktop(root)
  await d.page.waitForSelector('nav')
  return { ...d, ...inspector(d), root }
}
let d = resume ? await use(isolated('lap2')) : await openFixture('lap2')
const status = async (p, count) => {
  const last = (await d.thread(p.id)).at(-1)
  if (!last || last.stage === 'running') return false
  const current = (await d.state()).projects.find((x) => x.id === p.id)
  if (current.active || (await d.thread(p.id)).length < count) return false
  if (!last.hash)
    throw Error(
      'No built draft. ' +
        last.events
          .map((e) => e.title)
          .slice(-5)
          .join(' → ') +
        ' ' +
        (last.error || '').slice(0, 240),
    )
  return true
}
const app = (code, preview = true) => d.guest(name, preview, code)
const read = (preview = true) => app('document.querySelector("#laps")?.textContent?.trim()', preview)
const click = (id, preview = true) => app('document.querySelector("#' + id + '").click()', preview)
const pos = (set = false) =>
  d.app.evaluate(
    ({ BrowserWindow, screen }, { name, set }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith(name))
      if (set) {
        const a = screen.getPrimaryDisplay().workArea
        w.setBounds({ x: a.x + 42, y: a.y + 76, width: 744, height: 534 })
      }
      return w.getNormalBounds()
    },
    { name, set },
  )
try {
  await wide(d)
  await d.ready()
  const start = await d.state()
  const agent = start.agents.find((a) => a.id === 'codex')
  console.log(
    start.agents.map((a) => [a.id, a.available, !!a.identity, a.models.length, a.status]).join(' | '),
  )
  let p = start.projects.find((x) => x.goal === prompt)
  if (!p) {
    assert.ok(!resume && agent.available && agent.identity && !start.key)
    const model =
      agent.models.find((m) => /mini/.test(m.id)) ||
      agent.models.find((m) => m.default) ||
      agent.models[0]
    assert.ok(model)
    await d.page.locator('#idea').fill(prompt)
    await d.page.locator('.agentPicker').selectOption('codex')
    await d.click('Choose model and mode')
    await d.page
      .locator('dialog label')
      .filter({ hasText: 'Model' })
      .locator('select')
      .selectOption(model.id)
    if (model.efforts.includes('low'))
      await d.page
        .locator('dialog label')
        .filter({ hasText: 'Effort' })
        .locator('select')
        .selectOption('low')
    await d.click('Apply')
    console.log('Selected', model.id)
    await d.click('Create app')
    await d.page.waitForSelector('.studio')
    p = (await d.state()).projects.find((x) => x.goal === prompt)
    assert.equal(p.settings.provider, 'codex')
    assert.ok(!p.settings.keyId)
  } else if (p.manifest.name === name) await d.show(name, true)
  assert.ok(p)
  await until(() => status(p, 1), 155000)
  const turns = await d.thread(p.id)
  if (turns.length === 1) {
    console.log('Generated, checked and mounted.')
    await until(async () => (await read()) === '0')
    await click('add')
    await until(async () => (await read()) === '1')
    await capture(d, name, true, 'laplight-v1')
    await d.page.getByLabel('Studio prompt').fill(edit)
    await d.click('Send prompt')
    await until(() => status(p, 2), 155000)
  }
  await until(() => app('!!document.querySelector("#reset")'))
  await click('reset')
  await until(async () => (await read()) === '0')
  await d.native('studio-generated')
  const actual = await d.project(name)
  if (!actual.installed) {
    await d.click('Install')
    await d.click('Install on Windows')
    await until(async () => !!(await d.project(name)).installed)
  }
  await d.show(name, false)
  await pos(true)
  await click('reset', false)
  await until(async () => (await read(false)) === '0')
  await click('add', false)
  await until(async () => (await read(false)) === '1')
  await app('lab.settings.set("view","large")', false)
  await delay(700)
  const bounds = await pos(),
    root = d.root
  const evidence = (await d.thread(p.id)).map((m) => ({
    stage: m.stage,
    files: m.changed,
    steps: m.events.map((e) => e.title),
    hash: m.hash,
  }))
  writeFileSync('.local/generated.json', JSON.stringify(evidence, null, 2))
  await d.app.close()
  d = await use(root)
  await d.show(name, false)
  await until(async () => (await read(false)) === '1')
  const after = await pos()
  for (const k of Object.keys(bounds)) assert.ok(Math.abs(after[k] - bounds[k]) <= 1)
  assert.equal(await app('lab.settings.get("view")', false), 'large')
  await capture(d, name, false, 'laplight-installed')
  console.log(
    'Journey A verified. Generation, conversation edit, clicks, installation, full restart, count, preference and placement. Turns:',
    evidence.length,
  )
} catch (e) {
  await d.shot('first-failed', '.local').catch(() => {})
  throw e
} finally {
  await d.app.close()
}
