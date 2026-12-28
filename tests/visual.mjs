import { openFixture, capture, wide } from './apps.mjs'
import { desktop, inspector, isolated, until, delay } from './electron.mjs'
import { makeBoard } from './dashboard.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'

const args = process.argv.slice(2)
const root = await (async () => {
  if (args.includes('--reuse')) return isolated('visual-v2')
  const d = await openFixture('visual-v2')
  try {
    await makeBoard(d)
    return d.root
  } finally {
    await d.app.close()
  }
})()
if (args.includes('--seed-only')) process.exit(0)
const scales = args.filter((x) => ['100', '125', '150', '200'].includes(x))
const report = []
const dimensions = () => {
  const shell =
    location.protocol === 'lab-shell:' ? document.querySelector('.workspace > header,.appBar') : null
  const over = []
  const scrolling = []
  for (const el of document.querySelectorAll('button,a,input,select,textarea,[role=button]')) {
    const r = el.getBoundingClientRect()
    if (
      !r.width ||
      !r.height ||
      r.right < 0 ||
      r.top > innerHeight + 30 ||
      r.bottom < 0 ||
      getComputedStyle(el).visibility === 'hidden'
    )
      continue
    const name = String(el.ariaLabel || el.title || el.innerText || el.tagName)
      .trim()
      .slice(0, 42)
    if (r.left < -2 || r.right > innerWidth + 2 || (shell?.contains(el) && r.right > innerWidth - 133)) {
      let scrolled = false
      for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
        if (
          /auto|scroll/.test(getComputedStyle(node).overflowX) &&
          node.scrollWidth > node.clientWidth + 1
        ) {
          scrolled = true
          break
        }
      }
      ;(scrolled ? scrolling : over).push([name, Math.round(r.left), Math.round(r.right)])
    }
  }
  const panel = document.querySelector('.appApproval[open]')
  if (panel) {
    const bounds = panel.getBoundingClientRect()
    for (const el of panel.querySelectorAll('.actions > button')) {
      const r = el.getBoundingClientRect()
      if (
        r.bottom > bounds.bottom ||
        r.top < bounds.top ||
        !r.width ||
        !r.height ||
        !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
      )
        over.push([el.innerText, 'inaccessible'])
    }
    const detail = panel.querySelector('.permissionBody')
    const before = detail.scrollTop
    detail.scrollTop = detail.scrollHeight
    if (detail.scrollTop + detail.clientHeight < detail.scrollHeight - 2)
      over.push(['Inaccessible permission details'])
    detail.scrollTop = before
  }
  const guest = document.querySelector('.guest')?.getBoundingClientRect()
  return {
    dpr: devicePixelRatio,
    w: innerWidth,
    h: innerHeight,
    x: Math.max(
      0,
      document.documentElement.scrollWidth - innerWidth,
      document.body.scrollWidth - innerWidth,
    ),
    bar: shell?.getBoundingClientRect().height,
    over,
    scrolling,
    guest: guest && [guest.x, guest.y, guest.width, guest.height],
  }
}
const home = 'Artifacts Lab · Personal'
const mounted = ['Morning Brief', 'Document Intelligence', 'Personal Dashboard', 'Quota']
const screenDir = '.local/visual'
mkdirSync(screenDir, { recursive: true })
const short = (x) => x.toLowerCase().split(' ')[0]
const modes = scales.length ? scales.map(Number) : [100, 125, 150, 200]
for (const pct of modes) {
  const scale = pct / 100
  const desktopApp = await desktop(root, { args: ['.', '--force-device-scale-factor=' + scale] })
  const d = { ...desktopApp, ...inspector(desktopApp) }
  const { app, page, click, call } = d
  const file = (label) => 'visual/' + pct + '-' + label
  const resize = async (title, w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [title, w, h]) => {
        const a = BrowserWindow.getAllWindows().find((x) => x.getTitle() === title)
        if (!a) throw Error('Missing window ' + title)
        a.unmaximize()
        a.setSize(w, h)
        a.center()
        a.focus()
      },
      [title, w, h],
    )
    await delay(310)
  }
  async function check(label, title = home, child = false, native = false) {
    await delay(175)
    const result = await app.evaluate(
      async ({ BrowserWindow }, { title, child, fn }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === title)
        if (!w) throw Error('Window closed ' + title)
        const view = w.contentView.children[0]
        const wc = child ? view.webContents : w.webContents
        const metrics = await wc.executeJavaScript('(' + fn + ')()')
        if (metrics.guest) {
          const b = view?.getBounds()
          metrics.alignment = b
            ? Math.max(...[b.x, b.y, b.width, b.height].map((x, i) => Math.abs(x - metrics.guest[i])))
            : 100
        }
        return {
          metrics,
          data: (await wc.capturePage()).resize({ width: metrics.w }).toPNG().toString('base64'),
        }
      },
      { title, child, fn: dimensions.toString() },
    )
    const row = { label, pct, title, ...result.metrics }
    console.log(
      pct,
      label,
      row.w,
      row.h,
      row.over.length || row.x || row.alignment > 2 ? JSON.stringify(row) : '',
    )
    report.push(row)
    writeFileSync(join('.local', file(label) + '.png'), Buffer.from(result.data, 'base64'))
    if (native) await d.native(file(label + '-windows'), title)
    return row
  }
  const theme = pct === 125 || pct === 200 ? 'Dark' : 'Light'
  try {
    page.setDefaultTimeout(7500)
    await d.ready()
    await call('settings', { theme })
    assert.equal((await d.state()).projects.length, 4)
    if (!args.includes('--apps')) {
      await wide(d, 930, 660)
      await click('Library')
      await check('library')
      assert.equal(
        await page
          .locator('.tileBody > span')
          .evaluateAll((names) => names.some((el) => el.scrollHeight > el.clientHeight + 1)),
        false,
        'The four app names should fit in Library',
      )
      await click('Toggle navigation')
      await check('expanded')
      await click('Explorer')
      await page.getByText('What to expect', { exact: true }).waitFor()
      await check('explorer')
      await click('Playground')
      await click('Run example')
      await page.getByText('Simulated result', { exact: false }).first().waitFor()
      await check('playground')
      await click('Components')
      await page.locator('.gallery-live table').waitFor()
      await check('gallery')
      await click('Automations')
      await click('New automation')
      const by = (label) => page.getByLabel(label, { exact: true })
      await by('Run for app').selectOption({ label: 'Quota' })
      await by('Automation name').fill('Weekday usage check')
      await by('Add a step').selectOption('ai.usage.sources')
      await by('Result name').fill('sources')
      await by('Add a step').selectOption('data.set')
      await by('Key').fill('tracked')
      await by('Value source').selectOption('sources')
      await check('workflow')
      await click('Cancel')
      await click('Settings')
      await check('settings')
      await d.show('Quota')
      await check('split', home, false, true)
      await check('phone', 'Artifacts Lab · Personal', true)
      await click('Toggle navigation')
      await wide(d, 1560, 940)
      await check('wide', home, false, pct === 100 || pct === 200)
      await check('quota-preview', home, true)
      await click('Library')
      await check('wide-library')
      await page.keyboard.press('F1')
      const guide = () => app.windows().find((w) => w.url().startsWith('lab-shell://guide/'))
      await until(() => !!guide())
      const w = guide()
      await w.locator('.lesson').first().waitFor()
      await w.locator('.courseSections button').nth(1).click()
      for (const size of [
        [360, 320],
        [1180, 800],
      ]) {
        await resize('Lab Guide · Personal', ...size)
        await check(size[0] === 360 ? 'guide-min' : 'guide', 'Lab Guide · Personal')
      }
      await w.close()
    }
    if (!args.includes('--shell')) {
      for (const name of mounted) {
        await d.show(name, false)
        const id = short(name)
        await resize(name, 1240, 805)
        await check(id, name, true, pct === 150 && name === 'Personal Dashboard')
        await resize(name, 360, 320)
        await check(id + '-min', name, true)
        await check(id + '-frame', name, false, pct === 125 && name === 'Document Intelligence')
        if (name === 'Quota') {
          const pending = d.guest(
            name,
            false,
            'lab.actions.publish({name:"quota.activity",rows:[{date:"2026-12-28",requests:5,tokens:2400}]}).catch(e=>e.code)',
          )
          await until(async () =>
            (await d.state()).approvals.some((x) => x.capability === 'actions.publish'),
          )
          await delay(400)
          await check('permission-min', name, false, pct === 200)
          await resize(name, 850, 675)
          await check('permission', name, false, pct === 100)
          const request = (await d.state()).approvals.find((x) => x.capability === 'actions.publish')
          await call('respond', { id: request.id, choice: 'deny' })
          assert.equal(await pending, 'DENIED')
        }
        await d.close(name)
      }
    }
    assert.equal((await d.state()).approvals.length, 0)
  } catch (e) {
    console.error('At', pct, e.message)
    await d.shot('failure-' + pct, screenDir).catch(() => {})
    throw e
  } finally {
    writeFileSync(
      join(
        screenDir,
        'report-' +
          pct +
          (args.includes('--shell') ? '-shell' : args.includes('--apps') ? '-apps' : '') +
          '.json',
      ),
      JSON.stringify(
        report.filter((x) => x.pct === pct),
        null,
        2,
      ),
    )
    await app.close()
  }
}
const failed = report.filter(
  (x) => Math.abs(x.dpr - x.pct / 100) > 0.01 || x.x > 2 || x.alignment > 2 || x.over.length,
)
assert.deepEqual(failed, [])
console.log('Passed', report.length, 'rendered views at', modes)
