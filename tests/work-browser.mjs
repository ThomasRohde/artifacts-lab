import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
const channel = process.argv[2] || 'chrome'
const dest = resolve('.local/w4', channel)
mkdirSync(dest, { recursive: true })
const root = mkdtempSync(join(dest, 'profile-'))
const start = performance.now()
const host = spawn(process.execPath, [resolve('out/work/host.cjs'), '--no-open'], {
  cwd: root,
  env: { ...process.env, ARTIFACTS_LAB_WORK_HOME: root },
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
