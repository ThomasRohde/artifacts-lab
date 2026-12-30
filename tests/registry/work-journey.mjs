import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { performance } from 'node:perf_hooks'

// Test driver only. The consumer installation has no dependency on this file or Playwright.
const localApp = {
  manifest: {
    name: 'Counter Ø',
    sdkVersion: 2,
    checks: ['h1', 'button'],
    capabilities: { required: [], optional: [] },
  },
  css: 'button {padding: 14px}',
  tsx: `function App() {
  const [n,set] = useState(-1)
  useEffect(()=>{lab.data.get<number>("count").then(x=>set(x??0))},[])
  return <main><h1>Local counter</h1><button disabled={n<0} onClick={async()=>{await lab.data.set("count",n+1);set(n+1)}}>Count {n}</button></main>
}`,
}
export async function desktopJourney(url, child, previous) {
  const browser = await chromium.launch({ channel: previous ? 'msedge' : 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1080, height: 736 } })
  const external = []
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin === url || u.protocol === 'data:' || u.protocol === 'blob:') return route.continue()
    external.push(u.origin)
    return route.abort()
  })
  context.setDefaultTimeout(14000)
  try {
    const page = await context.newPage()
    page.on('pageerror', (e) => console.log(e.message.slice(0, 200)))
    await page.goto(url)
    await page.waitForFunction(() => document.querySelector('.workPair strong')?.textContent.length > 7)
    child.stdin.write((await page.locator('.workPair strong').textContent()).replaceAll(' ', '') + '\n')
    await page.locator('.gw-examples').waitFor()
    const call = (key, arg = null) => page.evaluate(([k, v]) => window.desktop.call(k, v), [key, arg])
    const snapshot = await call('snapshot')
    assert.equal(snapshot.policy.profile, 'Work')
    assert.equal(snapshot.projects.length, previous ? 1 : 0)
    const id = previous || (await call('blank'))
    if (!previous) {
      const start = performance.now()
      await call('saveSource', { id, source: localApp })
      await call('saveCheckpoint', { id, label: 'Registry check' })
      await call('install', { id, desktop: false })
      await call('draft', { id, input: { text: 'Offline review', media: [] } })
      console.log(
        'React build with isolated check and install',
        Math.round(performance.now() - start),
        'ms',
      )
    } else {
      assert.equal(snapshot.projects[0].id, id)
      assert.equal(snapshot.projects[0].input.text, 'Offline review')
    }
    const popup = page.waitForEvent('popup')
    await call('launch', id)
    const app = await popup
    const frame = app.frameLocator('iframe.installed')
    await frame.getByRole('button', { name: previous ? 'Count 1' : 'Count 0' }).waitFor()
    if (!previous) {
      await frame.getByRole('button').click()
      await frame.getByRole('button', { name: 'Count 1' }).waitFor()
      await app.reload()
      await frame.getByRole('button', { name: 'Count 1' }).waitFor()
    }
    assert.equal(
      await frame.locator('h1').evaluate(() => {
        let parentBlocked = false,
          storageBlocked = false
        try {
          void parent.document.title
        } catch {
          parentBlocked = true
        }
        try {
          void sessionStorage.length
        } catch {
          storageBlocked = true
        }
        return parentBlocked && storageBlocked && !window.desktop && !window.process && !window.require
      }),
      true,
    )
    await page.bringToFront()
    await page.goto(url + '/#Studio/' + id)
    const preview = page.frameLocator('iframe.preview')
    await preview.getByRole('button', { name: 'Count 0' }).waitFor()
    await preview.getByRole('button', { name: 'Count 0' }).press('Enter')
    await preview.getByRole('button', { name: 'Count 1' }).press('Space')
    await preview.getByRole('button', { name: 'Count 2' }).waitFor()
    await frame.getByRole('button', { name: 'Count 1' }).waitFor()
    await call('preview', {
      id,
      select: false,
      reset: true,
      restart: true,
      bounds: { x: 400, y: 95, width: 600, height: 580 },
    })
    await preview.getByRole('button', { name: 'Count 0' }).waitFor()
    assert.deepEqual(external, [])
    console.log(
      previous ? 'Offline relaunch' : 'Clean install',
      'verified, local app and independent Studio preview in browser',
    )
    return id
  } finally {
    await browser.close()
  }
}
