// Real Electron UI and Studio IPC. The fixture injects only a local, deterministic
// gateway in a temporary test host. It cannot discover accounts or make model calls.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { build } from 'esbuild'
import { desktop, inspector, isolated, until } from './electron.mjs'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { compile } from '../src/core/build.ts'
const root = isolated('studio-sessions', { fresh: true })
const host = join(root, 'studio-fixture.cjs')
const old = 'ChatGPT · 1234abcd'
const identity = old + ' · abcdef123456'
const model = 'gpt-test'
const result = await build({
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['electron', 'koffi'],
  target: 'node24',
  write: false,
  define: { __dirname: JSON.stringify(resolve('dist')) },
  stdin: {
    resolveDir: resolve('.'),
    loader: 'ts',
    contents: `
    import {Gateway} from './src/agents'
    import {app} from 'electron'
    if (process.env.ARTIFACTS_LAB_TEST_ROOT !== ${JSON.stringify(root)}) throw Error('Profile refused')
    app.setAppPath(${JSON.stringify(resolve('.'))})
    Gateway.prototype.discover = async function () {
      for (const id of ['codex','claude','copilot','agy']) {
        const ok=id==='codex'
        this.agents.set(id,{id,version:'fixture',auth:ok?'ChatGPT':'Offline',runtime:ok,
          available:ok,detail:'Fixture',identity:ok?${JSON.stringify(identity)}:undefined,
          models:ok?[{id:'gpt-test',name:'GPT Test',default:true,efforts:['high'],images:true}]:[]})
      }
      return [...this.agents.values()]
    }
    Gateway.prototype.turn = async function(t) {
      this.validate(t)
      if(t.prompt.includes('earlier private message')) throw Error('Previous context leaked')
      return 'Fresh **session** confirmed.'
    }
    require('./src/desktop/main')
    `,
  },
})
writeFileSync(host, result.outputFiles[0].contents)
const db = new Registry(policyFor('Personal', root))
const sample = JSON.parse(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8')).source
const b = await compile(sample, resolve('node_modules/@esbuild/win32-x64/esbuild.exe'), root)
const p = db.add(
  'Make a coffee timer',
  { provider: 'codex', identity: old, model, effort: 'high', review: true },
  'studio',
)
const id = p.id
db.publishDraft(id, b, p.goal)
db.release(id, b.hash)
const prompt = 'Add a second brew timer'
const message = {
  id: randomUUID(),
  appId: id,
  at: 1,
  provider: 'codex',
  request: { id: randomUUID(), text: 'earlier private message', media: [] },
  stage: 'complete',
  response: 'Your coffee timer is ready.',
  events: [],
}
db.put('message', message)
db.put('message', {
  ...message,
  id: randomUUID(),
  at: 2,
  request: { id: randomUUID(), text: 'Earlier upgrade request', media: [] },
  stage: 'failure',
  response: 'Previous build failed',
})
db.put('message', {
  ...message,
  id: randomUUID(),
  at: Date.now(),
  request: { id: randomUUID(), text: prompt, media: [], route: p.settings },
  stage: 'failure',
  response: 'The active account changed. Select the connection again.',
})
db.close()
let test = await desktop(root, { args: [host] })
const project = async () => (await test.state()).projects.find((x) => x.id === id)
try {
  const { click, page, button, call, shot } = test
  await test.ready()
  await inspector(test).show('Daybreak')
  const composer = page.getByLabel('Studio prompt')
  await page.getByText('Confirm your Codex workspace to continue.').waitFor()
  const earlier = page.getByText(/Earlier attempt/)
  await earlier.waitFor()
  assert.equal(await page.getByText('Previous build failed').isVisible(), false)
  await earlier.click()
  await page.getByText('Previous build failed').waitFor()
  await earlier.click()
  await composer.fill('Kept in the first session')
  await until(async () => (await project()).input.text === 'Kept in the first session')
  await shot('studio-connection', '.local')
  await click('New session')
  await page.getByText('Confirm your Codex workspace', { exact: true }).waitFor()
  const check = page.getByRole('checkbox', { name: /Keep the unfinished/ })
  await check.waitFor()
  assert.equal(await check.isChecked(), false)
  await page.keyboard.press('Escape')
  await click('Open prompt in new session')
  await check.waitFor()
  assert.equal(await check.isChecked(), true)
  await shot('studio-new', '.local')
  await click('Start new session')
  await until(async () => (await composer.inputValue()) === prompt)
  const fresh = (await project()).sessionId
  assert.ok(fresh && fresh !== id)
  assert.equal((await project()).settings.identity, identity)
  assert.equal((await call('studio', { id, limit: 30 })).messages.length, 0)
  assert.equal((await project()).draftHash, b.hash)
  await page.getByText(/Fresh chat with/).waitFor()
  assert.equal(await page.locator('.timeline').count(), 1)
  assert.equal(await page.locator('.timeline article').count(), 0)
  assert.doesNotMatch(
    await page.locator('.chat').innerText(),
    /earlier private message|active account changed/,
  )
  await shot('studio-blank', '.local')
  await click('Send prompt')
  await page.locator('.md strong').filter({ hasText: 'session' }).waitFor()
  await click('New session')
  await until(async () => (await project()).sessionId !== fresh)
  await page.getByText(/Fresh chat with/).waitFor()
  assert.equal(await page.locator('.timeline').count(), 1)
  assert.equal(await page.locator('.timeline article').count(), 0)
  assert.doesNotMatch(
    await page.locator('.chat').innerText(),
    /earlier private message|active account changed/,
  )
  assert.equal(await composer.inputValue(), '')
  await click('Session history')
  await page.locator('.sessionList button').nth(2).waitFor()
  await shot('studio-sessions', '.local')
  await page.locator('.sessionList button').filter({ hasText: 'Kept in the first session' }).click()
  await until(async () => (await composer.inputValue()) === 'Kept in the first session')
  assert.equal((await project()).sessionId, id)
  await button('Review account').waitFor()
  assert.equal(await page.locator('.timeline').count(), 1)
  assert.match(await page.locator('.timeline').innerText(), /earlier private message/)
  assert.doesNotMatch(await page.locator('.timeline').innerText(), /session confirmed/)
  await click('Session history')
  await page.locator('.sessionList button').filter({ hasText: prompt }).click()
  await page.locator('.md strong').filter({ hasText: 'session' }).waitFor()
  assert.equal((await project()).sessionId, fresh)
  assert.equal(await page.locator('.timeline').count(), 1)
  assert.doesNotMatch(
    await page.locator('.timeline').innerText(),
    /earlier private message|active account changed/,
  )
  assert.equal((await project()).installed.hash, b.hash)
  await call('settings', { theme: 'Dark' })
  await click('Session history')
  await page.locator('.sessionList button').nth(2).waitFor()
  await shot('studio-sessions-dark', '.local')
  await page.keyboard.press('Escape')
  await composer.fill('Persist this draft')
  await until(async () => (await project()).input.text === 'Persist this draft')
  console.log(
    'PASS new session, old account review, failed draft restored only by choice, live mock reply, switching, UI history',
  )
} finally {
  await test.app.close()
}
test = await desktop(root, { args: [host] })
try {
  await test.ready()
  await inspector(test).show('Daybreak')
  await until(
    async () => (await test.page.getByLabel('Studio prompt').inputValue()) === 'Persist this draft',
  )
  assert.equal((await test.call('sessions', id)).length, 3)
  console.log('PASS persisted selected session, text, history and saved app after restart')
} finally {
  await test.app.close()
}
