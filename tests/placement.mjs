// Real Electron windows, isolated Lab profile, no model requests.
import { desktop, isolated, inspector, until, delay } from './electron.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const root = isolated('placement', { fresh: true })
execFileSync(process.execPath, ['--import', 'tsx', 'tests/seed.ts', 'create'], {
  env: { ...process.env, ARTIFACTS_LAB_TEST_ROOT: root },
  windowsHide: true,
})
const { id } = JSON.parse(readFileSync(join(root, 'fixture.json'), 'utf8'))
const name = 'Daybreak'
let d
const run = async () => {
  d = await desktop(root)
  await d.page.waitForSelector('nav')
  if (process.platform === 'win32') {
    // A Library or tray process can own app windows later, without --lab-app at startup.
    const flags = await d.app.evaluate(({ app }) => app.commandLine.getSwitchValue('disable-features'))
    assert.ok(
      flags.split(',').includes('CalculateNativeWinOcclusion'),
      'Library starts need the Windows repaint fix',
    )
  }
  await inspector(d).show(name, false)
}
const inspect = async (title, action, value) =>
  d.app.evaluate(
    ({ BrowserWindow, screen }, { title, action, value }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith(title))
      if (action === 'set') {
        const a = screen.getPrimaryDisplay().workArea
        w.setBounds({ x: a.x + value.x, y: a.y + value.y, width: value.width, height: value.height })
      }
      if (action === 'maximize') w.maximize()
      if (action === 'unmaximize') w.unmaximize()
      if (action === 'minimize') w.minimize()
      return { bounds: w.getNormalBounds(), maximized: w.isMaximized(), minimized: w.isMinimized() }
    },
    { title, action, value },
  )
const live = (code) => inspector(d).guest(name, false, code)
const near = (actual, expected) => {
  for (const k of ['x', 'y', 'width', 'height'])
    assert.ok(Math.abs(actual[k] - expected[k]) <= 1, JSON.stringify({ actual, expected }))
}
try {
  await run()
  const original = await inspect(name)
  await inspect('Artifacts Lab', 'set', { x: 20, y: 25, width: 972, height: 680 })
  await inspect(name, 'set', { x: 63, y: 45, width: 716, height: 510 })
  await delay(500)
  // A transient size from a hidden or minimized native window must not leave the
  // child view blank on show. Disturb the real child and check the restored bounds.
  const layout = await d.app.evaluate(({ BrowserWindow }, name) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.getTitle() === name)
    const child = win.contentView.children[0]
    win.hide()
    child.setBounds({ x: 0, y: 0, width: 1, height: 1 })
    win.show()
    const [width, height] = win.getContentSize()
    return {
      expected: { x: 0, y: 40, width, height: height - 40 },
      actual: child.getBounds(),
      visible: child.getVisible(),
    }
  }, name)
  assert.deepEqual(layout.actual, layout.expected)
  assert.ok(layout.visible)
  await until(async () => await live('document.body.innerText.includes("Continuity roast")'))
  console.log('PASS native re-show repaired the stale content bounds and displayed the saved record')
  const host = await inspect('Artifacts Lab')
  const normal = await inspect(name)
  await live('lab.settings.set("view",{units:"g",compact:true})')
  await live('lab.data.set("view","separate")')
  await inspector(d).show(name)
  await inspector(d).guest(name, true, 'lab.settings.set("view","preview")')
  assert.deepEqual(await live('lab.settings.get("view")'), { units: 'g', compact: true })
  await d.app.close()
  await run()
  near((await inspect('Artifacts Lab')).bounds, host.bounds)
  near((await inspect(name)).bounds, normal.bounds)
  assert.deepEqual(await live('lab.settings.get("view")'), { units: 'g', compact: true })
  assert.equal(await live('lab.data.get("view")'), 'separate')
  console.log(
    'PASS full restart restored independent Lab and Daybreak windows, isolated settings and data',
    normal.bounds,
  )
  const { show, close } = inspector(d)
  await inspect(name, 'maximize')
  await until(async () => (await inspect(name)).maximized)
  await close(name)
  await show(name, false)
  assert.ok((await inspect(name)).maximized)
  await inspect(name, 'unmaximize')
  await until(async () => !(await inspect(name)).maximized)
  near((await inspect(name)).bounds, normal.bounds)
  await inspect(name, 'minimize')
  await until(async () => (await inspect(name)).minimized)
  await close(name)
  await show(name, false)
  const restored = await inspect(name)
  assert.ok(!restored.minimized && !restored.maximized)
  near(restored.bounds, normal.bounds)
  console.log('PASS maximized, normal and minimized relaunch')
  await live('lab.settings.remove("view")')
  await d.call('rememberWindow', { id, enabled: false })
  await close(name)
  await show(name, false)
  assert.equal(await live('lab.settings.get("view")'), null)
  const reset = await inspect(name)
  assert.equal(reset.bounds.width, original.bounds.width)
  assert.equal(reset.bounds.height, original.bounds.height)
  await d.call('rememberWindow', { id, enabled: true })
  await inspect(name, 'set', { x: 70, y: 74, width: 644, height: 489 })
  const last = await inspect(name)
  await close(name)
  await show(name, false)
  near((await inspect(name)).bounds, last.bounds)
  console.log('PASS opt-out, reset, re-enable and immediate close')
} finally {
  await d?.app.close().catch(() => {})
}
