// Real renderer, native title bar and broker in a throwaway profile. The only
// clipboard read is a constant supplied by the test. No live model or tool calls.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { desktop, delay, inspector, isolated, until } from './electron.mjs'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { compile } from '../src/core/build.ts'
const root = isolated('experience', { fresh: true })
const db = new Registry(policyFor('Personal', root))
const example = JSON.parse(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8')).source
example.manifest.capabilities.optional = ['clipboard.readText', 'system.resources.read', 'web.text']
const b = await compile(example, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
const name = b.source.manifest.name
const p = db.add('Build a coffee journal and brew calculator', { provider: 'codex' }, 'studio')
const id = p.id
db.publishDraft(id, b, p.goal)
db.release(id, b.hash)
const message = {
  appId: id,
  id: randomUUID(),
  stage: 'complete',
  provider: 'codex',
  hash: b.hash,
  at: p.created,
  events: [],
  request: { id: randomUUID(), text: p.goal, media: [] },
  response: 'Built **Daybreak**. Your calculations stay on this PC.',
}
db.put('message', message)
db.close()
let d = await desktop(root)
try {
  const { app, page, click, call, state, native } = d
  const { show, close, guest } = inspector(d)
  await d.ready()
  await app.evaluate(({ clipboard }) => {
    clipboard.readText = () => 'Fixture text'
    if (clipboard.readText() !== 'Fixture text') throw Error('Clipboard mock required')
  })
  await show(name, false)
  const live = (code) => guest(name, false, code)
  const read = () => live('lab.clipboard.readText().catch(e=>e.message)')
  const front = async () => {
    await app.evaluate(({ BrowserWindow }, name) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith(name))
      w.focus()
      w.contentView.children[0].webContents.focus()
    }, name)
    await delay(200)
  }
  const host = () =>
    app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith('Artifacts Lab'))
      w.focus()
    })
  const frame = app.windows().find((w) => w.url().endsWith('/frame.html'))
  assert.ok(frame)
  frame.setDefaultTimeout(5000)
  await front()
  assert.equal(await frame.evaluate(() => typeof window.desktop), 'undefined')
  assert.equal(await live('typeof window.frame+":"+typeof window.desktop'), 'undefined:undefined')
  const bar = frame.locator('.appBar')
  await live('document.querySelector("#root > *").style.setProperty("--lab-titlebar","#1a304a")')
  await until(
    async () => (await bar.evaluate((el) => getComputedStyle(el).backgroundColor)) === 'rgb(26, 48, 74)',
  )
  await live('document.querySelector("#root > *").style.removeProperty("--lab-titlebar")')
  await until(
    async () => (await bar.evaluate((el) => getComputedStyle(el).backgroundColor)) !== 'rgb(26, 48, 74)',
  )
  assert.ok(await live('lab.system.resources().then(v=>v.cores>0)'))
  await click('Review app permissions', frame)
  await page
    .getByRole('dialog', { name: 'Permissions' })
    .getByText('Device resources', { exact: true })
    .waitFor()
  await page.keyboard.press('Escape')
  await front()
  assert.equal((await state()).approvals.length, 0)
  const ask = async () => {
    await until(async () => (await state()).approvals.some((a) => a.capability === 'clipboard.readText'))
    await frame.getByRole('button', { name: 'Always allow' }).waitFor()
    await frame.locator('.appApproval').waitFor()
  }
  let pending
  // A GET to a published public reference file is opt-in. Denial and all
  // scope checks use no external service.
  const source =
    'https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry-1.csv'
  const get = (url) =>
    live(
      'lab.web.text(' +
        JSON.stringify(url) +
        ').then(t=>t.startsWith("Address Block")?"ok":"unexpected",e=>e.message)',
    )
  const webPrompt = async () => {
    await until(async () => (await state()).approvals.some((a) => a.capability === 'web.text'))
    await frame.locator('.permissionDetail').waitFor()
  }
  pending = get(source)
  await webPrompt()
  // A resize or re-show during consent must never lift the guest over trusted controls.
  const visible = await app.evaluate(({ BrowserWindow }, name) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith(name))
    w.hide()
    w.show()
    w.focus()
    return w.contentView.children[0].getVisible()
  }, name)
  assert.equal(visible, false)
  await frame.locator('.appApproval').waitFor()
  assert.ok((await frame.locator('.permissionDetail').innerText()).includes(source))
  await click('Deny', frame)
  assert.match(await pending, /denied/i)
  assert.ok(!(await state()).grants.some((g) => g.capability === 'web.text'))
  if (process.env.LAB_PUBLIC_SMOKE === '1') {
    pending = get(source)
    await webPrompt()
    await click('Always allow', frame)
    assert.equal(await pending, 'ok')
    assert.equal(await get(source), 'ok')
    pending = get('https://example.org/data')
    await webPrompt()
    await click('Deny', frame)
    assert.match(await pending, /denied/i)
    const saved = (await state()).grants.find(
      (g) => g.capability === 'web.text' && g.service === 'www.iana.org',
    )
    assert.ok(saved && !JSON.stringify(saved).includes('-registry-1.csv'))
    await call('revoke', saved.id)
    pending = get(source)
    await webPrompt()
    await click('Deny', frame)
    assert.match(await pending, /denied/i)
    console.log(
      'PASS approved IANA CSV in installed app, saved origin only, second domain denied, revocation.',
    )
  }
  await call('policy', { key: 'publicData', enabled: false })
  assert.match(await get(source), /blocked|off/i)
  await call('policy', { key: 'publicData', enabled: true })
  assert.match(await get('http://127.0.0.1/'), /HTTPS/i)
  assert.equal((await state()).approvals.length, 0)

  pending = read()
  await ask()
  await native('app-permission', name)
  await click('Allow once', frame)
  assert.equal(await pending, 'Fixture text')
  assert.ok(!(await state()).grants.some((g) => g.capability === 'clipboard.readText'))
  pending = read()
  await ask()
  await click('Always allow', frame)
  assert.equal(await pending, 'Fixture text')
  assert.equal(await read(), 'Fixture text')
  assert.ok((await state()).grants.find((g) => g.capability === 'clipboard.readText' && !g.automatic))
  console.log('PASS everyday action, scoped once and permanent access in native frame.')
  await host()
  await click('Settings')
  const toggle = (n) => page.getByRole('switch', { name: n, exact: true })
  await toggle('Everyday access').waitFor()
  await page.locator('.appAccess').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await native('app-access')
  await toggle('Clipboard').click()
  await until(async () => !(await state()).policy.clipboard)
  assert.match(await read(), /blocked|settings|policy|disabled|turned off/i)
  await toggle('Clipboard').click()
  await until(async () => (await state()).policy.clipboard)
  await page.getByLabel('Unused preview data').selectOption('30')
  await until(async () => (await state()).settings.retention?.previewDays === 30)
  await click('Review app permissions')
  await click('Manage')
  await page
    .locator('.row')
    .filter({ hasText: 'Read clipboard' })
    .getByRole('button', { name: 'Revoke' })
    .click()
  await until(async () => !(await state()).grants.some((g) => g.capability === 'clipboard.readText'))
  await page.keyboard.press('Escape')
  await front()
  pending = read()
  await ask()
  await click('Deny', frame)
  assert.match(await pending, /denied/i)
  console.log('PASS policy overrides grants, retention, review, revoke and deny.')
  pending = read()
  await ask()
  await frame.locator('summary').click()
  await click('Enable YOLO for this window…', frame)
  assert.ok(!(await state()).yolo.length)
  await click('Enable YOLO for this window', frame)
  assert.equal(await pending, 'Fixture text')
  await until(async () => (await state()).yolo.includes(id))
  await frame.getByRole('button', { name: 'Turn off YOLO' }).waitFor()
  assert.equal(await read(), 'Fixture text')
  await host()
  await delay(250)
  pending = read()
  await ask()
  await app.evaluate(
    ({ BrowserWindow }, name) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.getTitle().startsWith(name))
        .focus(),
    name,
  )
  await click('Deny', frame)
  assert.match(await pending, /denied/i)
  await close(name)
  await until(async () => !(await state()).yolo.length)
  await show(name, false)
  pending = read().catch((e) => {
    assert.match(e.message, /disposed|closed|destroyed/)
    return 'closed'
  })
  await until(async () => (await state()).approvals.some((a) => a.capability === 'clipboard.readText'))
  await close(name)
  assert.match(await pending, /closed|denied/i)
  assert.ok(!(await state()).approvals.length)
  console.log('PASS explicit YOLO confirmation, foreground only, no permanence or abandoned request.')
  await host()
  await show(name)
  await page.locator('.turn.complete .md strong').waitFor()
  await delay(450)
  const m = {
    ...message,
    id: randomUUID(),
    stage: 'running',
    request: { id: randomUUID(), text: 'Add useful keyboard shortcuts', media: [] },
    response:
      '**Keyboard shortcuts** are ready.\n\n- Press `Enter` to calculate.\n- Use `Escape` to clear the display.\n\n```ts\nconst total = 24 * 7\n```\n\n![tracker](https://example.invalid/x) <img src="bad">',
    events: [{ time: Date.now(), title: 'Receiving app.tsx' }],
  }
  await app.evaluate(
    ({ BrowserWindow }, message) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.getTitle().startsWith('Artifacts Lab'))
        .webContents.send('lab:event', { kind: 'message', message }),
    m,
  )
  const running = page.locator('article.running .md')
  await running.locator('strong').waitFor()
  assert.equal(await running.locator('strong').innerText(), 'Keyboard shortcuts')
  assert.equal(await running.locator('li').count(), 2)
  assert.equal(await running.locator('code.hljs').count(), 1)
  assert.equal(await running.locator('img').count(), 0)
  await native('markdown-running')
  await click('Settings')
  await toggle('Device vitals').click()
  await until(async () => !(await state()).tools.some((t) => t.server === 'lab-device'))
  await app.close()
  d = await desktop(root)
  await d.page.waitForSelector('nav')
  const saved = await d.state()
  assert.equal(saved.policy.device, false)
  assert.equal(saved.settings.retention.previewDays, 30)
  assert.ok(!saved.tools.some((t) => t.server === 'lab-device'))
  console.log(
    'PASS streamed and saved formatting, no embedded content, restart persists host restrictions and retention.',
  )
} catch (error) {
  console.error(error.stack?.slice(0, 1200))
  process.exitCode = 1
} finally {
  await d.app.close().catch(() => {})
}
