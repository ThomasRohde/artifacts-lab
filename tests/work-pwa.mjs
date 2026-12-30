// Use an isolated, persistent Chromium profile. --app exercises real standalone
// windows without installing a shortcut in a developer's Windows account.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { chromium } from 'playwright'

const channel = process.argv[2] || 'chrome'
const osInstall = process.argv.includes('--os-install')
if (osInstall) {
  assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(process.env.GITHUB_ACTIONS, 'true')
  assert.equal(channel, 'chrome')
}
const root = mkdtempSync(join(tmpdir(), 'Lab browser Ø '))
const env = {
  ...process.env,
  TEMP: root,
  TMP: root,
  LOCALAPPDATA: join(root, 'local'),
  ARTIFACTS_LAB_WORK_HOME: join(root, 'library'),
}
for (const k of Object.keys(env))
  if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY|WORK_KEYS?|WORK_POLICY/i.test(k)) delete env[k]
const limit = 18000
let host, context, origin, blocker
async function start() {
  host = fork(resolve('out/work/host.cjs'), [], {
    cwd: root,
    env,
    silent: true,
    windowsHide: true,
    execArgv: ['--require', resolve('tests/registry/open-fixture.cjs')],
  })
  let log = ''
  host.stdout.on('data', (chunk) => (log += chunk))
  host.stderr.on('data', (chunk) => console.error(String(chunk).slice(0, 200)))
  const [file] = await once(host, 'message', { signal: AbortSignal.timeout(limit) })
  origin = log.match(/http:\/\/127\.0\.0\.1:\d+/)[0]
  return file
}
async function stop() {
  if (!host || host.exitCode !== null) return
  const exit = once(host, 'exit', { signal: AbortSignal.timeout(limit) })
  host.stdin.end('stop\n')
  assert.deepEqual(await exit, [0, null])
}
const shot = async (p, name) => {
  if (process.argv.includes('--screenshots'))
    await p.screenshot({
      path: 'output/playwright/' + channel + '-' + name + '.png',
      animations: 'disabled',
    })
}
async function launch(path) {
  await context?.close()
  context = await chromium.launchPersistentContext(join(root, 'profile'), {
    channel,
    headless: !osInstall || !!path,
    viewport: { width: 1440, height: 879 },
    args: path ? ['--app=' + origin + path] : [],
  })
  context.setDefaultTimeout(limit)
  const p = context.pages()[0] || (await context.waitForEvent('page'))
  if (path) {
    await p.waitForURL(origin + path, { waitUntil: 'commit' })
    assert.ok(await p.evaluate(() => matchMedia('(display-mode: standalone)').matches))
  }
  return p
}
async function notifications(page) {
  // Exercise the real opt-in and snapshot paths. The operating system only sees
  // a disposable browser profile. Replace its permission and notification UI.
  const toggle = page.getByRole('checkbox', { name: /Notify me/ })
  await toggle.waitFor()
  assert.equal(await toggle.isChecked(), false)
  await page.evaluate(() => {
    let permission = 'default'
    window.fixture = { prompts: 0, notifications: [], badge: 0 }
    Object.defineProperty(Notification, 'permission', { get: () => permission, configurable: true })
    Notification.requestPermission = async () => {
      window.fixture.prompts++
      return (permission = 'granted')
    }
    ServiceWorkerRegistration.prototype.showNotification = async function (title, options) {
      window.fixture.notifications.push({ title, options })
    }
    navigator.setAppBadge = async (n) => {
      window.fixture.badge = n
    }
    navigator.clearAppBadge = async () => {
      window.fixture.badge = 0
    }
  })
  await toggle.click()
  await page.waitForFunction(() => document.querySelector('.browserInstall input')?.checked === true)
  await page.waitForFunction(
    async () => (await window.desktop.call('snapshot', null)).settings.browserAlerts,
  )
  await page.evaluate(async () => {
    const original = window.fetch
    let ids = []
    // Only the test fixture overrides snapshot results, never a service call or user action.
    window.fetch = async (url, init) => {
      const response = await original(url, init)
      if (url !== '/call' || JSON.parse(init.body).key !== 'snapshot') return response
      const result = await response.json()
      result.value.issues = ids.map((id) => ({ id, title: 'PRIVATE TEST TITLE', appId: 'PRIVATE' }))
      return Response.json(result)
    }
    let background = true
    Object.defineProperty(document, 'hidden', { get: () => background, configurable: true })
    for (const n of [1, 1, 1]) {
      ids = [n]
      await window.desktop.call('snapshot', null)
    }
    await navigator.serviceWorker.getRegistration()
    background = false
    ids = [1, 2]
    await window.desktop.call('snapshot', null)
    window.fetch = original
    delete document.hidden
  })
  const fixture = await page.evaluate(() => window.fixture)
  assert.equal(fixture.prompts, 1)
  assert.equal(fixture.badge, 2)
  assert.equal(fixture.notifications.length, 1)
  assert.doesNotMatch(JSON.stringify(fixture.notifications), /PRIVATE/)
  await toggle.click()
  await page.waitForFunction(() => document.querySelector('.browserInstall input')?.checked === false)
  await page.waitForFunction(
    async () => !(await window.desktop.call('snapshot', null)).settings.browserAlerts,
  )
  console.log(
    channel,
    'alert opt-in, private copy, deduplication, foreground suppression and badge via controlled fixtures passed',
  )
}
async function library(p) {
  await p.getByRole('heading', { name: 'Library', exact: true }).waitFor()
  await p.waitForFunction(() => window.desktop.browser.snapshot().guide === 'ready')
}
async function connect(p, file) {
  await p.goto(file, { waitUntil: 'commit' })
  await library(p)
}

// This test creates and removes a real Windows web app. Never run it in a
// developer's user account, even when the flag is passed accidentally.
async function installOnRunner(page) {
  const browser = await context.browser().newBrowserCDPSession()
  const tab = await context.newCDPSession(page)
  const manifestId = origin + '/'
  // Install from the actual Library tab. Record modes and response status
  // only. Never print keys, claims, request bodies or authentication headers.
  await tab.send('PWA.install', { manifestId })
  console.log('Chrome installed the Library manifest in Windows')
  const traced = new Set()
  context.on('response', (r) => {
    const path = new URL(r.url()).pathname
    if (/^\/(window\/(challenge|resume|link)|pair|stream)$/.test(path) && !traced.has(path)) {
      traced.add(path)
      console.log('Installed window', path, r.status())
    }
  })
  async function launchInstalled(url) {
    const opened = context.waitForEvent('page', (p) => p !== page)
    const { targetId } = await browser.send('PWA.launch', { manifestId, url })
    const launched = await opened
    // PWA.launch returns the enclosing tab ID. Playwright exposes the page
    // inside that tab. Validate the new OS launch and its actual navigation.
    assert.ok(targetId)
    await launched.waitForURL((u) => u.origin === origin && u.pathname === '/')
    await launched.waitForFunction(() => window.desktop || document.querySelector('.workPair'))
    const report = await launched.evaluate(async () => ({
      standalone: matchMedia('(display-mode: standalone)').matches,
      browser: matchMedia('(display-mode: browser)').matches,
      minimal: matchMedia('(display-mode: minimal-ui)').matches,
      keyDatabase: (await indexedDB.databases()).some((x) => x.name === 'artifacts-lab-window'),
      session: !!sessionStorage.getItem('work-session'),
      waiting: !!document.querySelector('.workPair'),
    }))
    console.log('Chrome installed launch', report)
    return launched
  }
  try {
    const status = await browser.send('PWA.getOsAppState', { manifestId })
    assert.equal(status.badgeCount, 0)
    // Check that an ordinary new visit recognizes the install, even when
    // the browser did not reparent the original Library tab.
    await page.reload()
    await page.waitForFunction(() => window.desktop?.browser?.snapshot().linked)
    console.log('Library recognized and linked the installation')
    let app = await launchInstalled()
    // DevTools can default to "open as browser tab". This setting is
    // distinct from the app manifest. Exercise the user's window choice.
    if (!(await app.evaluate(() => matchMedia('(display-mode: standalone)').matches))) {
      await app.locator('.workPair strong').waitFor()
      assert.equal(await app.evaluate(() => sessionStorage.getItem('work-session')), null)
      await app.close()
      await browser.send('PWA.changeAppUserSettings', { manifestId, displayMode: 'standalone' })
      console.log('Unrelated tab denied. Selected Open as window in disposable Chrome profile.')
      app = await launchInstalled()
    }
    await library(app)
    assert.equal(await app.evaluate(() => window.desktop.browser.snapshot().install), 'standalone')
    assert.equal(await app.locator('.workPair').count(), 0)
    await app.close()
    const examples = await launchInstalled(manifestId + '#Examples')
    await examples.getByRole('dialog', { name: 'Examples' }).waitFor()
    await examples.close()
    console.log(
      'Chrome installed the web app, opened the Library and launched the Examples shortcut on Windows',
    )
  } finally {
    await browser.send('PWA.uninstall', { manifestId })
  }
  await assert.rejects(
    browser.send('PWA.getOsAppState', { manifestId }),
    /unknown|not installed|not found/i,
  )
  console.log('Chrome uninstalled the disposable Windows web app')
}

try {
  const opening = await start()
  let page = await launch()
  await connect(page, opening)
  const dev = await context.newCDPSession(page)
  const manifest = await dev.send('Page.getAppManifest')
  assert.deepEqual(manifest.errors, [])
  assert.deepEqual((await dev.send('Page.getInstallabilityErrors')).installabilityErrors, [])
  const meta = JSON.parse(manifest.data)
  assert.equal(meta.name, 'Artifacts Lab (Browser)')
  assert.equal(meta.start_url, '/')
  assert.equal(meta.display, 'standalone')
  assert.deepEqual(
    meta.shortcuts.map((x) => x.url),
    ['/#New', '/#Examples', '/#Activity', '/guide'],
  )
  for (const icon of [...meta.icons, ...meta.screenshots])
    assert.equal(
      await page.evaluate(async (path) => {
        const img = new Image()
        img.src = path
        await img.decode()
        return img.naturalWidth + 'x' + img.naturalHeight
      }, icon.src),
      icon.sizes,
    )
  if (channel === 'chrome')
    await page.getByRole('button', { name: 'Install Lab', exact: true }).waitFor()
  await shot(page, 'library')
  for (const path of ['/window/link', '/window/challenge', '/window/resume']) {
    const send = (originHeader, data = {}) =>
      context.request.post(origin + path, {
        headers: {
          Origin: originHeader,
          'X-Lab-Work': '4',
          'X-Lab-Tab': 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        },
        data,
      })
    assert.equal((await send('https://example.invalid')).status(), 403)
    assert.equal((await send(origin, { id: 'x'.repeat(1200) })).status(), 413)
    const r = await send(origin)
    if (path === '/window/link') assert.equal(r.status(), 401)
    else assert.deepEqual(await r.json(), {})
  }
  await page.locator('.gw-examples').click()
  const modal = page.getByRole('dialog', { name: 'Examples' })
  await modal.waitFor()
  assert.equal(await modal.locator('article').count(), 5)
  assert.equal(await modal.locator('aside li').count(), 4)
  for (const [width, height, columns] of [
    [1440, 879, 3],
    [904, 762, 2],
    [412, 796, 1],
    [336, 670, 1],
  ]) {
    await page.setViewportSize({ width, height })
    const metrics = await modal.evaluate((d) => ({
      width: d.offsetWidth,
      scroll: d.scrollWidth - d.clientWidth,
      columns: new Set([...d.querySelectorAll('article')].map((a) => a.offsetLeft)).size,
      overflow: [...d.querySelectorAll('article,button')].some((a) => a.scrollWidth > a.clientWidth + 1),
    }))
    assert.equal(metrics.columns, columns)
    assert.ok(metrics.width <= width && (width < 1400 || metrics.width >= 1100))
    assert.ok(metrics.scroll <= 1 && !metrics.overflow, JSON.stringify(metrics))
    assert.ok(await page.locator('.library').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    await shot(page, 'examples-' + width)
  }
  await page.keyboard.press('Escape')
  await modal.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1320, height: 792 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.getByRole('button', { name: 'Examples', exact: true }).click()
  await modal.waitFor()
  await shot(page, 'examples-dark')
  console.log(
    channel,
    'manifest, icons, installability, responsive gallery, Escape and dark theme passed',
  )

  if (osInstall) {
    await page.keyboard.press('Escape')
    await installOnRunner(page)
    host.stdin.write('revoke\n')
    await page.locator('.workPair strong').waitFor()
  }
  // An installed window has empty sessionStorage. Explicitly connect this
  // disposable test window once, then quit the whole browser and reopen.
  page = await launch('/#Examples')
  await page.waitForFunction(() => document.querySelector('.workPair strong')?.textContent.length === 8)
  host.stdin.write((await page.locator('.workPair strong').textContent()) + '\n')
  await page.waitForFunction(() => window.desktop?.browser?.snapshot().linked)
  await page.getByRole('dialog', { name: 'Examples' }).waitFor()
  await page
    .getByRole('article', { name: 'Document Intelligence' })
    .getByRole('button', { name: 'Install & open' })
    .click()
  const frame = () => page.frameLocator('iframe.installed')
  await frame()
    .getByRole('button', { name: /Import file/i })
    .first()
    .click()
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'Private fixture.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Private fixture\nThis content must stay out of Cache Storage.'),
  })
  await frame().getByText('Private fixture.md', { exact: false }).first().waitFor()
  const route = new URL(page.url()).pathname
  assert.match(route, /^\/app\/[a-f0-9-]{36}$/)
  assert.equal(context.pages().length, 1)
  await page.getByRole('link', { name: /Library/ }).click()
  await library(page)
  page = await launch(route)
  await frame().getByText('Private fixture.md', { exact: false }).first().waitFor()
  assert.equal(await page.locator('.workPair').count(), 0)
  assert.equal(await page.evaluate(() => window.desktop.browser.snapshot().linked), true)
  const stranger = await context.newPage()
  await stranger.goto(origin)
  await stranger.locator('.workPair strong').waitFor()
  assert.equal(await stranger.evaluate(() => sessionStorage.getItem('work-session')), null)
  await stranger.close()
  await page.goto(origin + '/#New')
  await page.waitForFunction(() => document.activeElement?.id === 'idea')
  await page.goto(origin + '/#Activity')
  await page.getByRole('heading', { name: 'Activity', exact: true }).first().waitFor()
  await page.goto(origin + '/#Settings')
  await page.getByRole('heading', { name: 'Installed browser app' }).waitFor()
  await page.waitForFunction(() => window.desktop.browser.snapshot().guide === 'ready')
  await shot(page, 'installed-settings')
  await notifications(page)
  const inventory = await page.evaluate(async () => {
    const [name] = await caches.keys()
    const cache = await caches.open(name)
    return (await cache.keys()).map((x) => new URL(x.url).pathname).sort()
  })
  assert.deepEqual(
    inventory,
    [
      '/guide',
      '/guide.js',
      '/guide.css',
      '/offline.html',
      '/offline.css',
      '/offline.js',
      '/0.ogg',
      '/5.ogg',
      '/9.ogg',
      '/lab-192.png',
      '/lab-512.png',
      '/lab-maskable.png',
      '/manifest.webmanifest',
    ].sort(),
  )
  console.log(
    channel,
    'standalone app, document, cold browser relaunch, shortcut navigation, tab isolation and public cache passed',
  )

  const address = origin
  await stop()
  page = await launch(route)
  await page.getByRole('heading', { name: /Start Lab/ }).waitFor()
  await shot(page, 'reconnect')
  await page.getByRole('link', { name: /offline guide/ }).click()
  await page.locator('audio').waitFor()
  console.log(channel, 'offline guide opened')
  for (const [i, id] of [0, 5, 9].entries()) {
    await page.locator('.courseList > button').nth(i).click()
    await page.waitForFunction((id) => {
      const audio = document.querySelector('audio')
      return audio?.src.endsWith('/' + id + '.ogg') && audio.duration > 0
    }, id)
    const playable = await page.locator('audio').evaluate(async (el) => {
      el.muted = true
      el.currentTime = 1
      await Promise.race([
        el.play(),
        new Promise((_, reject) =>
          setTimeout(
            () =>
              reject(
                Error(
                  'Offline audio did not start ' +
                    el.src +
                    ' at ' +
                    el.currentTime +
                    ' ready ' +
                    el.readyState +
                    ' error ' +
                    el.error?.message,
                ),
              ),
            9000,
          ),
        ),
      ])
      el.pause()
      const range = await fetch(el.src, { headers: { Range: 'bytes=12-75' } })
      return [range.status, (await range.arrayBuffer()).byteLength]
    })
    assert.deepEqual(playable, [206, 64])
    console.log(channel, 'played offline lesson', id)
  }
  await page.goto(origin + route)
  await page.getByRole('heading', { name: /Start Lab/ }).waitFor()
  const file = await start()
  assert.equal(origin, address)
  const reconnect = await context.newPage()
  await connect(reconnect, file)
  await reconnect.waitForFunction(() => window.desktop.browser.snapshot().linked)
  await reconnect.close()
  await page.bringToFront()
  await frame().getByText('Private fixture.md', { exact: false }).first().waitFor()
  await page.getByRole('link', { name: /Library/ }).click()
  await library(page)
  host.stdin.write('revoke\n')
  await page.getByRole('heading', { name: 'Reconnect this window' }).waitFor()
  page = await launch('/')
  await page.getByRole('heading', { name: 'Reconnect this window' }).waitFor()
  assert.equal(await page.evaluate(() => sessionStorage.getItem('work-session')), null)
  await context.close()
  context = undefined
  await stop()
  console.log(channel, 'server reconnect and revocation passed')
  blocker = createServer((_req, res) => {
    res.writeHead(404)
    res.end()
  })
  await new Promise((ok, fail) =>
    blocker.on('error', fail).listen(Number(new URL(address).port), '127.0.0.1', ok),
  )
  await start()
  assert.notEqual(origin, address)
  await stop()
  blocker.closeAllConnections()
  await new Promise((ok) => blocker.close(ok))
  await start()
  assert.equal(origin, address)
  console.log(
    channel,
    'cold offline start, all three narrated lessons, restart to original app, revoke and temporary port collision passed',
  )
} finally {
  if (blocker?.listening) blocker.close()
  await context?.close()
  await stop()
  assert.equal(dirname(realpathSync(root)), realpathSync(tmpdir()))
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
}
