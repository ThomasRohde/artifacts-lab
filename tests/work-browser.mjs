import { assertLocalForms } from './work-forms.mjs'
import { chromium } from 'playwright'
import { DatabaseSync } from 'node:sqlite'
import { deflateSync } from 'node:zlib'
import { randomUUID, randomBytes } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { spawn, execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const channel = process.argv[2] || 'chrome'
const dest = resolve('.local/w4', channel)
mkdirSync(dest, { recursive: true })
const packed = process.argv.includes('--packed')
const root = mkdtempSync(join(packed ? tmpdir() : dest, 'profile-Work-'))
const gateway = process.argv.includes('--gateway')
const canonical = realpathSync.native(root)
console.log('Workspace path expanded:', canonical.toLowerCase() !== root.toLowerCase())
const dir = join(canonical, 'Studio sample Ø')
const policy = join(root, 'policy.json')
const randomKey = () => randomBytes(32).toString('base64url')
const cliKey = randomKey(),
  mcpKey = randomKey(),
  hookKey = randomKey()
const scoped = gateway
  ? {
      ARTIFACTS_LAB_WORK_POLICY: policy,
      ARTIFACTS_LAB_WORK_KEYS: JSON.stringify({
        'cli:Script': cliKey,
        'mcp:Reader': mcpKey,
        ['repository:' + dir]: hookKey,
        backup: randomKey(),
      }),
    }
  : {}
const original = JSON.stringify({ hooks: { Stop: [] } }, null, 2) + '\n'
if (gateway) {
  mkdirSync(join(dir, '.codex'), { recursive: true })
  execFileSync('git', ['init', '-q', dir], { windowsHide: true })
  writeFileSync(join(dir, '.codex', 'hooks.json'), original)
  writeFileSync(
    policy,
    JSON.stringify({
      exchangeFolders: ['Review'],
      legacyImport: process.argv.includes('--migration'),
      background: true,
      localPackages: true,
      sharing: true,
      attachments: true,
      gateway: {
        clients: ['cli', 'mcp', 'repository', 'artifact'],
        repositories: [dir],
        capabilities: ['development.event', 'development.summary', 'development.activity'],
        mcp: true,
        collection: true,
      },
    }),
  )
}
const local = join(root, 'old')
const legacy = join(local, 'Artifacts Lab', 'Profiles', 'Work', 'library.sqlite')
const migrate = process.argv.includes('--migration')
const sample = JSON.parse(readFileSync('examples/v2/Daybreak.artifact.json', 'utf8'))
const project = randomUUID()
if (migrate) {
  mkdirSync(join(legacy, '..'), { recursive: true })
  const db = new DatabaseSync(legacy)
  db.exec(
    'CREATE TABLE records(kind TEXT,id TEXT,at INTEGER,value TEXT);CREATE TABLE blobs(kind TEXT,hash TEXT,payload BLOB);',
  )
  db.prepare("INSERT INTO records VALUES('project',?,0,?)").run(
    project,
    JSON.stringify({
      installed: { hash: sample.hash },
      goal: 'PRIVATE DO NOT COPY',
      permissions: ['unsafe'],
    }),
  )
  db.prepare("INSERT INTO blobs VALUES('bundle',?,?)").run(
    sample.hash,
    deflateSync(JSON.stringify({ ...sample, js: "throw Error('Legacy code must never run')" })),
  )
  db.close()
}
const launchEnv = { ...process.env, LOCALAPPDATA: local, ARTIFACTS_LAB_WORK_HOME: root }
for (const k of Object.keys(launchEnv))
  if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY|WORK_KEYS?|WORK_POLICY/i.test(k)) delete launchEnv[k]
let args = [resolve('out/work/host.cjs')]
const cwd = join(root, 'empty')
mkdirSync(cwd)
if (packed) {
  launchEnv.npm_config_update_notifier = 'false'
  const npm =
    process.env.npm_execpath || join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
  const [pack] = JSON.parse(
    execFileSync(
      process.execPath,
      [npm, 'pack', './out/work', '--ignore-scripts', '--json', '--pack-destination', root],
      { encoding: 'utf8', env: launchEnv },
    ),
  )
  args = [
    join(dirname(npm), 'npx-cli.js'),
    '--offline',
    '--yes',
    '--ignore-scripts',
    '--package=' + join(root, pack.filename),
    'artifacts-lab',
  ]
  Object.assign(launchEnv, {
    npm_config_cache: join(root, 'cache'),
    npm_config_update_notifier: 'false',
    npm_config_ignore_scripts: 'true',
  })
}
const start = performance.now()
const host = spawn(process.execPath, [...args, '--no-open'], {
  cwd,
  env: { ...launchEnv, ...scoped },
  windowsHide: true,
})
host.stderr.on('data', (d) => console.log('server', String(d).slice(-600)))
const browser = await chromium.launch({ channel, headless: true })
const context = await browser.newContext({ viewport: { width: 1250, height: 800 } })
context.on('page', (p) => {
  p.on('pageerror', (e) => console.log('browser', e.message.slice(0, 200)))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 210))
  })
})
const shot = async (p, id) => p.screenshot({ path: join(dest, id + '.png') })
const p = await context.newPage()
try {
  if (host.exitCode !== null) throw Error('Host closed')
  const url = await new Promise((ok, fail) => {
    const t = setTimeout(() => fail(Error('No address')), packed ? 35000 : 10000)
    host.once('exit', (code) => {
      clearTimeout(t)
      fail(Error('Exited before startup: ' + code))
    })
    host.stdout.on('data', (d) => {
      const m = String(d).match(/http:\/\/127\.0\.0\.1:\d+/)
      if (m) {
        clearTimeout(t)
        ok(m[0])
      }
    })
  })
  console.log('Work listening', Math.round(performance.now() - start))
  await p.goto(url)
  await p.waitForFunction(() => document.querySelector('.workPair strong')?.textContent.length > 7)
  await shot(p, 'pair')
  host.stdin.write((await p.locator('.workPair strong').textContent()).replaceAll(' ', '') + '\n')
  await p.locator('.gw-examples').waitFor({ timeout: 8000 })
  await shot(p, 'library')
  if (process.argv.includes('--guide')) {
    const next = p.waitForEvent('popup', { timeout: 5000 })
    await p.keyboard.press('F1')
    const guide = await next
    await guide.getByRole('button', { name: 'Save lesson' }).click({ timeout: 4000 })
    for (const text of ['Create an app', 'Search a document', 'Connect Developer Pulse']) {
      await guide.locator('.courseList button').filter({ hasText: text }).first().click()
      await guide.locator('audio').evaluate(async (a) => {
        a.muted = true
        await a.play()
      })
      await guide.waitForFunction(() => document.querySelector('audio').currentTime > 0.5, null, {
        timeout: 3500,
      })
    }
    await shot(guide, 'guide')
    await guide.close()
    console.log('Work guide · F1 and all three local audio tracks advanced while muted')
  }
  if (migrate) {
    const old = readFileSync(legacy)
    await p.getByRole('button', { name: 'Settings', exact: true }).click()
    await p.getByText('Review old library').click()
    await p.getByText('Import draft').waitFor({ timeout: 4000 })
    await p
      .getByText('Import draft')
      .evaluate((el) => el.closest('section').scrollIntoView({ block: 'center' }))
    await shot(p, 'migration')
    await p.getByText('Import draft').click()
    await p.waitForURL(/#Studio\//, { timeout: 16000 })
    await p.frameLocator('iframe').locator('h1').first().waitFor({ timeout: 8000 })
    await shot(p, 'studio')
    await p.getByRole('button', { name: 'Select', exact: true }).click()
    await p.frameLocator('iframe').locator('html[data-lab-pick]').waitFor({ timeout: 3500 })
    await p.frameLocator('iframe').locator('h1').first().click()
    await p.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === 'Studio prompt',
      null,
      { timeout: 3500 },
    )
    await shot(p, 'selection')
    const state = await p.evaluate(() => window.desktop.call('snapshot', null))
    assert.ok(!JSON.stringify(state).includes('PRIVATE DO NOT COPY'))
    assert.equal(state.projects.length, 1)
    assert.equal(state.projects[0].draftHash, sample.hash)
    assert.equal(state.projects[0].installed, undefined)
    assert.notEqual(state.projects[0].id, project)
    assert.deepEqual(old, readFileSync(legacy))
    assert.deepEqual(
      JSON.parse(
        readFileSync(
          join(root, 'Profiles', 'Work', 'Recovery', 'Legacy-Work-' + sample.hash + '.artifact.json'),
          'utf8',
        ),
      ),
      sample,
    )
    assert.equal(
      await p.evaluate((v) => window.desktop.legacy.import(v), { id: project, hash: sample.hash }),
      state.projects[0].id,
    )
    console.log(
      'Work migration preview, backup, recompile, verification, repeat and original unchanged passed',
    )
    await p.getByRole('button', { name: 'Library', exact: true }).first().click()
  }
  await p.locator('.gw-examples').click()
  const pulse = p.locator('.gw-example').filter({ hasText: 'Developer Pulse' }).first()
  await shot(p, 'examples')
  const before = performance.now()
  await pulse.getByRole('button', { name: 'Install & open' }).click()
  await p.waitForTimeout(600)
  for (let i = 0; i < 75 && !context.pages()[1]; i++) {
    if (await p.locator('.gw .warn').count()) throw Error(await p.locator('.gw .warn').innerText())
    await sleep(250)
  }
  const app = context.pages()[1]
  assert.ok(app, 'Expected installed Pulse tab')
  await app
    .frameLocator('iframe')
    .getByRole('button', { name: /Repositories/ })
    .first()
    .waitFor({ timeout: 12000 })
  console.log('Pulse installed and rendered', Math.round(performance.now() - before))
  await app
    .frameLocator('iframe')
    .getByText('Reading local observations…')
    .waitFor({ state: 'hidden', timeout: 10000 })
  await sleep(600)
  console.log((await app.frames()[1].locator('body').innerText()).slice(-400))
  await assertLocalForms(app, app.frameLocator('iframe.labView.installed'))
  await shot(app, 'pulse')
  assert.doesNotMatch(
    await app.frames()[1].locator('body').innerText(),
    /Couldn’t load|Blocked by profile|Could not load/,
  )
  await shot(p, 'installed')
  if (process.argv.includes('--documents')) {
    await p.bringToFront()
    await p.locator('.gw-examples').click()
    const example = p.locator('.gw-example').filter({ hasText: 'Document Intelligence' })
    await example.getByRole('button', { name: 'Install & open' }).click()
    const next = await context.waitForEvent('page', { timeout: 14000 })
    await next.bringToFront()
    const frame = next.frameLocator('iframe')
    const upload = frame.getByRole('button', { name: /Import file/i }).first()
    await upload.click({ timeout: 9000 })
    const picker = next.locator('dialog input[type=file]')
    await picker.waitFor({ timeout: 4500 })
    await picker.setInputFiles({
      name: 'Review notes.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Architecture review\nThe release checkpoint is Thursday.'),
    })
    await frame.getByText('Review notes.md', { exact: false }).first().waitFor({ timeout: 10000 })
    await sleep(900)
    await shot(next, 'documents')
    if (gateway) {
      const directory = join(root, 'Profiles', 'Work', 'Exchange', 'Review')
      mkdirSync(join(directory, 'sub'), { recursive: true })
      writeFileSync(join(directory, 'sub', 'excluded.md'), 'fixture')
      writeFileSync(join(directory, 'secrets.md'), 'fixture')
      writeFileSync(join(directory, 'agenda.md'), '# Agenda for tomorrow')
      await frame.getByRole('button', { name: 'Import folder' }).first().click({ timeout: 5000 })
      await frame.getByRole('button', { name: 'Choose folder' }).click({ timeout: 3500 })
      await next
        .locator('.workReview button')
        .filter({ hasText: /Exchange/ })
        .click({ timeout: 4800 })
      await frame.getByText('agenda.md', { exact: false }).first().waitFor({ timeout: 5000 })
      assert.doesNotMatch(await frame.locator('body').innerText(), /secrets\.md|excluded\.md/)
      await shot(next, 'folder')
      await frame.getByRole('button', { name: /Import selection/ }).click()
      await frame.getByText('Agenda for tomorrow', { exact: false }).first().waitFor({ timeout: 8000 })
    }
    await next.reload()
    await frame.getByText('Review notes.md', { exact: false }).first().waitFor({ timeout: 10000 })
    await next.close()
    console.log('Work documents · local Markdown import and reload passed')
  }
  if (gateway) {
    const work = (key, v) => p.evaluate(([key, v]) => window.desktop.call(key, v), [key, v])
    const status = () => work('gatewayStatus', null)
    const manage = (v) => work('gatewayManage', v)
    const service = (await status()).services[0]
    const approve = (type, label) =>
      manage({
        op: 'approve',
        app: service.id,
        revision: service.revision,
        type,
        label,
        grants: [{ name: 'development.summary', mode: 'always' }],
      })
    const cli = await approve('cli', 'Script'),
      mcp = await approve('mcp', 'Reader')
    const exe = join(canonical, 'Profiles', 'Work', 'Gateway', 'lab-work-client.cjs')
    const command = async (key, ...args) =>
      JSON.parse(
        (
          await promisify(execFile)(process.execPath, [exe, ...args], {
            env: { ...process.env, ARTIFACTS_LAB_WORK_KEY: key },
            timeout: 6000,
            windowsHide: true,
          })
        ).stdout,
      )
    const summary = () => command(cliKey, 'query', 'developer-pulse', 'development.summary', '--json')
    assert.equal((await summary()).count, 0)
    await assert.rejects(command(randomKey(), 'apps'))
    await assert.rejects(command(cliKey, 'query', 'developer-pulse', 'development.activity'))
    const integrate = (command, repository) =>
      manage({
        op: 'integration',
        app: service.id,
        request: { name: 'development.event', command, repository },
      })
    const consent = async (promise, matcher) => {
      const btn = p.locator('.workReview button').filter({ hasText: matcher })
      await btn.waitFor({ timeout: 4000 })
      await btn.click()
      return promise
    }
    const link = await consent(integrate('connect'), /Studio sample/)
    const config = JSON.parse(readFileSync(join(dir, '.codex', 'hooks.json'), 'utf8'))
    const entry = config.hooks.PostToolUse[0].hooks[0]
    assert.ok(entry.command.includes(exe))
    const client = entry.command.match(/--client ([a-f0-9]{32})/)[1]
    function fixture(n) {
      execFileSync(process.execPath, [exe, 'hook', '--profile', 'work', '--client', client], {
        cwd: dir,
        input: JSON.stringify({
          cwd: dir,
          hook_event_name: 'PostToolUse',
          tool_name: 'exec_command',
          tool_input: {
            cmd: n === 1 ? 'node --import tsx --test test.ts' : 'node --test --import tsx test.ts',
          },
          tool_response: 'ℹ tests 12\nℹ suites 0\nℹ pass 12\nℹ fail 0\n',
          session_id: 'fixture-private',
          tool_use_id: 'op' + n,
        }),
        env: { ...process.env, ARTIFACTS_LAB_WORK_KEY: hookKey },
        timeout: 4000,
        windowsHide: true,
      })
    }
    fixture(1)
    const first = await summary()
    console.log('Work fixture summary', first)
    assert.equal(first.count, 1)
    await app
      .frames()[1]
      .locator('body')
      .getByText(/1 succeeded · 0 unknown/)
      .first()
      .waitFor({ timeout: 8000 })
    await sleep(900)
    await shot(app, 'observations')
    await app.close()
    fixture(2)
    assert.equal((await summary()).count, 2)
    const opened = context.waitForEvent('page', { timeout: 10000 })
    await work('launch', service.id)
    const restored = await opened
    await restored
      .frameLocator('iframe')
      .getByText(/2 succeeded · 0 unknown/)
      .first()
      .waitFor({ timeout: 12000 })
    await shot(restored, 'restored')
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [exe, 'mcp', '--stdio'],
      env: { ...process.env, ARTIFACTS_LAB_WORK_KEY: mcpKey },
    })
    const reader = new Client({ name: 'Work-test', version: '1' })
    try {
      await reader.connect(transport)
      const tools = (await reader.listTools()).tools
      assert.equal(tools.length, 1)
      const result = await reader.callTool({ name: tools[0].name, arguments: {} })
      console.log('MCP', JSON.stringify(result).slice(0, 320))
      assert.ok(!result.isError)
      assert.match(JSON.stringify(result), /count.{1,5}2/)
      await manage({ op: 'revoke', client: mcp.client })
      await assert.rejects(reader.listTools())
    } finally {
      await reader.close()
    }
    await consent(integrate('remove', link.repository), /Confirm/)
    assert.equal(readFileSync(join(dir, '.codex', 'hooks.json'), 'utf8'), original)
    fixture(3)
    assert.equal((await summary()).count, 2)
    await manage({ op: 'revoke', client: cli.client })
    await assert.rejects(summary())
    console.log(
      'Work Gateway · approved CLI, MCP, synthetic hooks with tab closed, removal and revocation passed',
    )
  }
} catch (e) {
  for (const [i, page] of context.pages().entries()) {
    await shot(page, 'failure' + i)
    for (const frame of page.frames()) {
      console.log(
        (
          await frame
            .locator('body')
            .innerText({ timeout: 1500 })
            .catch(() => 'No frame text')
        ).slice(-700),
      )
    }
  }
  throw e
} finally {
  await browser.close()
  if (host.exitCode === null) {
    const end = once(host, 'exit')
    host.stdin.end('stop\n')
    const timeout = setTimeout(() => host.kill(), 9000)
    const [code] = await end
    clearTimeout(timeout)
    assert.equal(code, 0, 'server should close cleanly')
  }
}
