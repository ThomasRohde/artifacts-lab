// Real renderer, UI, broker, compiler, Windows links and SQLite. Only the OS
// dialog paths and answers are supplied by the test. No live agent prompts.
import { desktop, isolated, inspector, until, delay } from './electron.mjs'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
const root = isolated('offline', { fresh: true })
const report = []
function ok(msg) {
  console.log(msg)
  report.push(msg)
}
import { archive, unpack } from '../src/core/build.ts'
const fixture = unpack(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8'))
fixture.manifest.capabilities.optional = ['ai.text.generate']
const exported = resolve('.local/offline-daybreak.artifact.json')
writeFileSync(exported, archive(fixture))
const sample = JSON.parse(readFileSync(exported, 'utf8'))
let d = await desktop(root)
try {
  const { page, app, ready, click, call, state } = d
  const { project, guest, show, close } = inspector(d)
  await ready()
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  }, exported)
  await click('Import an app')
  await page.locator('.studio').waitFor()
  const p = await project('Daybreak')
  const id = p.id
  assert.equal(p.draftHash, sample.hash)
  assert.equal(p.installed, undefined)
  assert.deepEqual(await call('source', { id }), sample.source)
  await click('Install')
  await click('Install on Windows')
  await until(async () => !!(await project('Daybreak')).installed)
  const link = JSON.parse(readFileSync(join(root, 'Profiles/Personal/Links', p.id + '.json'), 'utf8'))[0]
  assert.ok(existsSync(link))
  await show('Daybreak', false)
  const live = (code) => guest('Daybreak', false, code)
  await live('lab.data.set("fixture",{revision:1})')
  assert.equal(await guest('Daybreak', true, 'lab.data.get("fixture")'), null)
  ok(
    'Imported an SDK v2 example with an optional runtime capability into an empty library. Built, installed and launched it with a private empty store and a real isolated Start shortcut.',
  )
  let hits = 0
  const server = createServer((_req, res) => {
    hits++
    res.end('fixture')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const value = await live(
      'fetch("http://127.0.0.1:' +
        server.address().port +
        '/synthetic").then(()=>"reached",()=>"denied")',
    )
    assert.equal(value, 'denied')
    assert.equal(hits, 0)
    assert.equal(
      await live('typeof require+":"+typeof process+":"+typeof desktop'),
      'undefined:undefined:undefined',
    )
    assert.equal(await live('window.open("about:blank")===null'), true)
  } finally {
    server.closeAllConnections()
    server.close()
  }
  ok(
    'Guest could not access Node, trusted commands, popups or the synthetic loopback listener. Listener received zero requests.',
  )
  const handle = () =>
    app.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Daybreak')?.id,
    )
  const before = await handle()
  const next = JSON.parse(readFileSync('examples/v2/Daybreak-edited.artifact.json', 'utf8'))
  await call('saveSource', { id, source: next.source })
  assert.equal((await project('Daybreak')).installed.hash, p.draftHash)
  await click('Update app')
  await until(async () => (await project('Daybreak')).installed.hash === next.hash)
  await until(() => live('!!document.querySelector("#calcTitle")'))
  await delay(350)
  assert.equal(await handle(), before)
  assert.deepEqual(await live('lab.data.get("fixture")'), { revision: 1 })
  const older = (await call('studio', { id, limit: 10 })).versions.find((v) => v.kind === 'release')
  await call('restore', { id, version: older.id })
  assert.equal(await handle(), before)
  assert.equal((await project('Daybreak')).installed.hash, p.draftHash)
  ok(
    'Updated and rolled back the two real exported builds in the same native window, preserving saved data.',
  )
  const fake = 'sk-fixture-' + randomUUID()
  await call('key', { command: 'save', value: fake, model: 'gpt-5.4', label: 'Fixture' })
  const key = (await state()).key
  await call('runtime', { id, route: { provider: 'copilot', keyId: key.id, model: key.model } })
  const pending = live(
    'lab.ai.generate({input:"Synthetic billing test"}).then(()=>"unexpected",e=>e.message)',
  )
  await until(async () => (await state()).approvals.length > 0)
  const a = (await state()).approvals[0]
  assert.equal(a.onceOnly, false)
  assert.equal(a.metered, true)
  assert.ok(!a.yolo)
  await assert.rejects(call('respond', { id: a.id, choice: 'allow' }), /not available/)
  assert.ok(
    a.service.includes('OpenAI / gpt-5.4') &&
      a.service.includes('GitHub Copilot') &&
      a.service.includes('Metered API') &&
      a.detail.includes('Synthetic billing test') &&
      !JSON.stringify(a).includes(fake),
  )
  const frame = app.windows().find((w) => w.url().endsWith('/frame.html'))
  assert.ok(frame)
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.getTitle() === 'Daybreak')
      .focus()
  })
  await frame.getByRole('button', { name: 'Always allow' }).waitFor({ timeout: 5000 })
  await frame.screenshot({ path: '.local/runtime-metered.png' })
  await click('Always allow', frame)
  await frame.getByRole('button', { name: 'Allow paid requests' }).waitFor()
  await click('Go back', frame)
  await click('Deny', frame)
  assert.match(await pending, /denied/i)
  assert.equal((await state()).grants.length, 0)
  assert.equal(key.verified, false)
  await call('key', { command: 'remove' })
  const error = await live('lab.ai.generate({input:"Invalidated key"}).catch(e=>e.message)')
  assert.match(error, /changed/i)
  assert.equal((await state()).approvals.length, 0)
  await call('runtime', { id })
  await call('settings', { runtime: undefined })
  assert.match(await live('lab.ai.generate({input:"Disabled"}).catch(e=>e.message)'), /is off/i)
  ok(
    'Explicit metered runtime choice showed agent, provider, model and key label. Denied before any external request. Removing key blocked reuse. Off disabled runtime.',
  )
  await close('Daybreak')
  await call('remove', { id, erase: false })
  assert.ok(!existsSync(link))
  await click('Settings')
  await click('Restore')
  await until(() => existsSync(link))
  await show('Daybreak', false)
  assert.deepEqual(await live('lab.data.get("fixture")'), { revision: 1 })
  await close('Daybreak')
  ok('Archive removed shortcuts. Restore recreated the shortcut and recovered private data.')
  await app.close()
  const db = new Registry(policyFor('Personal', root))
  db.atomic(() => {
    for (let i = 1; i <= 180; i++) {
      db.put('message', {
        id: randomUUID(),
        appId: id,
        provider: 'codex',
        at: Date.now() + i,
        stage: 'complete',
        response: '**Fixture reply ' + i + '**\n\n```ts\nconst saved = ' + i + '\n```',
        request: { id: randomUUID(), text: 'Fixture prompt ' + i, media: [] },
        events: [],
      })
    }
  })
  db.close()
  d = await desktop(root)
  await d.ready()
  const demo = inspector(d)
  await demo.show('Daybreak')
  const keyEvent = (type) => demo.guest('Daybreak', true, { type, keyCode: 'B', modifiers: ['control'] })
  await keyEvent('keyDown')
  await keyEvent('keyUp')
  await d.page.locator('.chat').waitFor({ state: 'hidden', timeout: 3000 })
  await d.click('Toggle conversation · Ctrl B')
  const turns = d.page.locator('.turn')
  await until(async () => (await turns.count()) === 24)
  assert.ok(await d.page.locator('code.hljs').count())
  const field = d.page.getByLabel('Studio prompt')
  await field.fill('Preserve unsent text')
  await d.page.locator('.timeline').evaluate((el) => {
    el.scrollTop = 0
  })
  await d.click('Load earlier messages')
  await until(async () => (await turns.count()) === 59)
  await delay(400)
  const pos = await d.page.locator('.timeline').evaluate((el) => el.scrollTop)
  assert.ok(pos > 0)
  await d.call('pin', id)
  await delay(400)
  assert.equal(await d.page.locator('.timeline').evaluate((el) => el.scrollTop), pos)
  assert.equal(await field.inputValue(), 'Preserve unsent text')
  const attach = async (kind) =>
    field.evaluate((el, kind) => {
      const data = new DataTransfer()
      data.items.add(new File(['Text context'], kind + '.txt', { type: 'text/plain' }))
      el.dispatchEvent(
        kind === 'drop'
          ? new DragEvent(kind, { bubbles: true, dataTransfer: data })
          : new ClipboardEvent(kind, { bubbles: true, clipboardData: data }),
      )
    }, kind)
  for (const kind of ['paste', 'drop']) {
    await attach(kind)
    await until(async () =>
      (await demo.project('Daybreak')).input.media.some((m) => m.name === kind + '.txt'),
    )
  }
  await d.click('Attach preview screenshot')
  await until(async () => (await demo.project('Daybreak')).input.media.length === 3)
  await d.click('Library')
  await demo.show('Daybreak')
  assert.equal(await field.inputValue(), 'Preserve unsent text')
  assert.equal((await demo.project('Daybreak')).input.media.length, 3)
  ok(
    '180 controlled messages. Initial 24, 35 more loaded on demand, reading position retained. Paste and drop events plus screenshot and unsent prompt survived navigation.',
  )
  await d.call('remove', { id, erase: false })
  await d.app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  await d.call('remove', { id, erase: true })
  assert.equal((await d.state()).projects.length, 0)
  assert.ok(!existsSync(link))
  await assert.rejects(() => d.call('source', { id }))
  ok(
    'Erased only the disposable app after confirmation. No project, shortcut or accessible source remains.',
  )
  writeFileSync('evidence/offline.json', JSON.stringify(report, null, 2))
} catch (e) {
  console.error(String(e.stack).slice(0, 1000))
  await d.shot('offline-failure', '.local').catch(() => {})
  process.exitCode = 1
} finally {
  await d.app.close().catch(() => {})
}
