import { desktop, isolated, inspector, until, delay } from './electron.mjs'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const profile = isolated('displays', { fresh: true })
execFileSync(process.execPath, ['--import', 'tsx', 'tests/seed.ts', 'create'], {
  env: { ...process.env, ARTIFACTS_LAB_TEST_ROOT: profile },
  windowsHide: true,
})
const report = []
for (const scale of [1, 1.25, 1.5, 2]) {
  const d = await desktop(profile, { args: ['.', '--force-device-scale-factor=' + scale] })
  const { app, call, page, click, ready, native, shot } = d
  const { show, guest } = inspector(d)
  const size = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) => {
        const w = BrowserWindow.getAllWindows()[0]
        w.setSize(width, height)
        w.center()
      },
      [width, height],
    )
    await delay(500)
  }
  async function layout(mode) {
    const row = await page.evaluate(() => {
      const clipped = []
      const controls = document.querySelectorAll(
        'header button,nav button,.toolbar button,.composerTools button,.composerTools select,.create,.previewFoot .link,.tile',
      )
      for (const e of controls) {
        const r = e.getBoundingClientRect()
        if (!r.width || !r.height) continue
        if (
          r.left < -2 ||
          r.right > innerWidth + 2 ||
          (e.closest('header') && r.right > innerWidth - 133) ||
          r.top < -2 ||
          r.bottom > innerHeight + 2
        )
          clipped.push([e.ariaLabel || e.title || e.innerText, r.x, r.y, r.width, r.height])
      }
      const bar = document.querySelector('.workspace > header').getBoundingClientRect()
      const logo = document.querySelector('nav .logo').getBoundingClientRect()
      const rail = document.querySelector('nav').getBoundingClientRect()
      const firstIcon = document.querySelector('.tileImage')?.getBoundingClientRect()
      const guest = document.querySelector('.guest')?.getBoundingClientRect()
      return {
        css: [innerWidth, innerHeight],
        scale: devicePixelRatio,
        barHeight: bar.height,
        railWidth: rail.width,
        logoOffset: Math.abs(logo.top + logo.height / 2 - bar.height / 2),
        firstIconY: firstIcon?.top,
        clipped,
        space: document.documentElement.scrollWidth - innerWidth,
        guest: guest && [guest.x, guest.y, guest.width, guest.height],
      }
    })
    if (row.guest) {
      const bounds = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().startsWith('lab-shell:'),
        )
        const b = w.contentView.children[0]?.getBounds()
        if (b) return [b.x, b.y, b.width, b.height]
      })
      row.alignment = bounds ? Math.max(...bounds.map((x, i) => Math.abs(x - row.guest[i]))) : 100
    }
    report.push({ mode, ...row })
    console.log(JSON.stringify({ mode, ...row }))
  }
  try {
    await ready()
    await call('settings', { theme: scale === 1.25 || scale === 2 ? 'Dark' : 'Light' })
    await size(930, 660)
    await layout('minimum library')
    await page.keyboard.press('Control+k')
    await page.waitForSelector('#search:focus', { timeout: 2000 })
    await page.keyboard.press('Control+n')
    await page.waitForSelector('#idea:focus', { timeout: 2000 })
    await show('Daybreak')
    const field = page.getByLabel('Studio prompt')
    await field.fill('Keep this draft')
    await layout('minimum studio')
    if (scale === 1.25) await native('scale-minimum')
    await click('Toggle navigation')
    await delay(420)
    await layout('expanded navigation')
    if (scale === 2) await native('scale-expanded')
    await click('Toggle navigation')
    await size(1230, 800)
    await page.locator('.splitHandle').press('ArrowRight')
    await delay(380)
    await layout('resized conversation')
    await click('Phone preview')
    await delay(340)
    await layout('phone')
    await click('Fit preview')
    assert.equal(await field.inputValue(), 'Keep this draft')
    if (scale === 1) {
      const before = (await d.state()).grants
      assert.equal(before[0]?.capability, 'clipboard.writeText')
      const preview = (expr) => guest('Daybreak', true, expr)
      await preview('lab.clipboard.writeText("synthetic")')
      assert.equal(await preview('lab.clipboard.readText()'), 'synthetic')
      await preview('lab.files.save({name:"test.txt",text:"only in preview"})')
      assert.match(await preview('lab.files.pick().then(f=>f.name)'), /Workshop/)
      await click('Preview options')
      await shot('preview-options', '.local')
      await click('Review next eligible action')
      await until(async () => !!(await d.state()).realPreview)
      const action = preview('lab.clipboard.readText().then(()=>"unexpected",e=>e.message)')
      await click('Deny')
      assert.match(await action, /denied/i)
      assert.equal(await preview('lab.clipboard.readText()'), 'synthetic')
      assert.deepEqual((await d.state()).grants, before)
      console.log('Isolated clipboard, file simulation, one-time review and denial passed.')
    }
    await click('Library')
  } finally {
    await app.close()
    writeFileSync('.local/scales.json', JSON.stringify(report, null, 2))
  }
}
for (const row of report) {
  assert.ok(row.barHeight >= 39 && row.barHeight <= 42 && row.logoOffset <= 2, JSON.stringify(row))
  if (row.mode === 'minimum library') {
    assert.ok(row.railWidth <= 56 && row.firstIconY < 240, JSON.stringify(row))
  }
  assert.ok(
    row.space === 0 && !row.clipped.length && (row.alignment == null || row.alignment <= 2),
    JSON.stringify(row),
  )
}
assert.equal(new Set(report.map((r) => r.scale)).size, 4)
