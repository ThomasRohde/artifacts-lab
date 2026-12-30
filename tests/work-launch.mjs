import assert from 'node:assert/strict'
import { fork, execFile } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
const root = mkdtempSync(join(tmpdir(), 'Work launch Ø '))
const host = resolve('out/work/host.cjs')
const env = {
  ...process.env,
  TEMP: root,
  TMP: root,
  ARTIFACTS_LAB_WORK_HOME: root,
  LOCALAPPDATA: join(root, 'local'),
}
for (const k of Object.keys(env))
  if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY|WORK_KEYS?|WORK_POLICY/i.test(k)) delete env[k]
const child = fork(host, [], {
  execArgv: ['--require', resolve('tests/registry/open-fixture.cjs')],
  silent: true,
  windowsHide: true,
  cwd: root,
  env,
})
const launched = () =>
  once(child, 'message', { signal: AbortSignal.timeout(15000) }).then(([url]) => url)
let log = ''
for (const s of [child.stderr, child.stdout]) s.on('data', (d) => (log += d))
const again = async () => {
  const opening = launched()
  const second = await promisify(execFile)(process.execPath, [host], {
    env,
    cwd: root,
    timeout: 6000,
    windowsHide: true,
  })
  assert.match(second.stdout, /already running/)
  return opening
}
const first = launched()
const channels = process.argv.slice(2)
try {
  const file = await first
  const origin = log.match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  assert.doesNotMatch(log, /pairing|\.html|file:|[\w-]{43}/i)
  const post = (body, headers = {}) =>
    fetch(origin + '/open', {
      method: 'POST',
      headers: {
        Origin: 'null',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Sec-Fetch-Dest': 'document',
        ...headers,
      },
      body,
    })
  assert.equal(
    (await post('proof=' + 'x'.repeat(43), { Origin: 'https://example.invalid' })).status,
    403,
  )
  for (const [i, channel] of (channels.length ? channels : ['msedge', 'chrome']).entries()) {
    const browser = await chromium.launch({ channel, headless: true })
    try {
      const url = i ? await again() : file
      const path = fileURLToPath(url)
      const secret = readFileSync(path, 'utf8').match(/name="proof" value="([\w-]{43})"/)[1]
      assert.ok(!url.includes(secret) && !log.includes(secret))
      const context = await browser.newContext()
      const page = await context.newPage()
      page.setDefaultTimeout(10000)
      const seen = []
      page.on('request', (r) => seen.push(r.url()))
      page.on('response', (r) => {
        if (r.status() >= 400 && !r.url().endsWith('/stream'))
          console.log('Unexpected launch response', r.status(), new URL(r.url()).pathname)
      })
      await page.goto(url, { waitUntil: 'commit' })
      await page.getByRole('heading', { name: 'Library', exact: true }).waitFor()
      assert.equal(page.url(), origin + '/')
      assert.equal(existsSync(path), false)
      assert.ok(!seen.some((u) => u.includes(secret) || u.endsWith('/pair')))
      assert.ok(await page.evaluate(() => !!sessionStorage.getItem('work-session')))
      await page.reload()
      await page.getByRole('heading', { name: 'Library', exact: true }).waitFor()
      assert.equal(seen.filter((x) => x.endsWith('/open')).length, 1)
      assert.ok(!log.includes(secret))
      const outside = await context.newPage()
      await outside.goto(origin)
      await outside.locator('.workPair strong').waitFor()
      assert.ok(await outside.evaluate(() => !sessionStorage.getItem('work-session')))
      assert.equal(
        (
          await context.request.post(origin + '/open', {
            headers: {
              Origin: 'null',
              'Sec-Fetch-Mode': 'navigate',
              'Sec-Fetch-Dest': 'document',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            data: 'proof=' + secret,
          })
        ).status(),
        410,
      )
      child.stdin.write('revoke\n')
      await page.locator('.workPair strong').waitFor()
      console.log(
        channel,
        'Library without code, reload, browser separation, rejected replay and revocation passed',
      )
    } finally {
      await browser.close()
    }
  }
  const last = launched()
  child.stdin.write('open\n')
  const temp = fileURLToPath(await last)
  assert.ok(existsSync(temp))
  child.stdin.write('revoke\n')
  for (let i = 0; i < 50 && existsSync(temp); i++) await new Promise((r) => setTimeout(r, 30))
  assert.equal(existsSync(temp), false)
} finally {
  if (child.exitCode === null) {
    const closed = once(child, 'exit')
    child.stdin.end('stop\n')
    await closed
  }
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
