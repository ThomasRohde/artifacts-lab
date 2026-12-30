import { chromium } from 'playwright'
import { randomBytes } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { spawn, execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const channel = process.argv[2] || 'chrome'
const dest = resolve('.local/w4', channel)
mkdirSync(dest, { recursive: true })
const root = mkdtempSync(join(dest, 'profile-'))
const gateway = process.argv.includes('--gateway')
const dir = join(root, 'Studio sample Ø')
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
const start = performance.now()
const host = spawn(process.execPath, [resolve('out/work/host.cjs'), '--no-open'], {
  cwd: root,
  env: { ...process.env, ...scoped, ARTIFACTS_LAB_WORK_HOME: root },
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
    const t = setTimeout(() => fail(Error('No address')), 8000)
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
  await p.locator('.gw-examples').click()
  const pulse = p.locator('.gw-example').filter({ hasText: 'Developer Pulse' }).first()
  await shot(p, 'examples')
  const before = performance.now()
  await pulse.locator('.primary').click()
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
    await example.locator('button.primary').click()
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
    const exe = join(root, 'Profiles', 'Work', 'Gateway', 'lab-work-client.cjs')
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
    await sleep(900)
    await shot(app, 'observations')
    await app.close()
    fixture(2)
    assert.equal((await summary()).count, 2)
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
    console.log((await page.locator('body').innerText()).slice(-400))
  }
  throw e
} finally {
  await browser.close()
  if (host.exitCode === null) {
    host.kill()
    await once(host, 'exit')
  }
}
