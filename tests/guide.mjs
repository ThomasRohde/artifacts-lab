import assert from 'node:assert/strict'
import { desktop, isolated, until, delay } from './electron.mjs'
const root = isolated('builtin-guide', { fresh: true })
console.log('Isolated test', root)
const guides = (d) => d.app.windows().filter((w) => w.url().startsWith('lab-shell://guide/'))
async function show(d, shortcut = false) {
  if (shortcut) await d.page.keyboard.press('F1')
  else await d.click('Lab Guide')
  await until(() => guides(d).length > 0)
  const w = guides(d)[0]
  w.setDefaultTimeout(6000)
  await w.locator('.lesson').first().waitFor()
  assert.equal(
    await w.evaluate(() =>
      [window.desktop, window.frame, window.lab, window.require, window.process].every(
        (x) => x === undefined,
      ),
    ),
    true,
  )
  return w
}
let d = await desktop(root)
try {
  await d.ready()
  const w = await show(d)
  assert.equal(await w.title(), 'Lab Guide · Personal')
  await d.call('guide')
  await delay(250)
  assert.equal(guides(d).length, 1)
  assert.equal((await d.state()).projects.length, 0)
  console.log('Sidebar, singleton and no app or shell privileges passed')
  for (let i = 0; i < 3; i++) {
    if (i) await w.locator('.lesson').nth(i).click()
    await w.locator('.watch').click()
    await w.waitForFunction(() => document.querySelector('audio').currentTime > 0.45)
    await until(
      () =>
        d.app.evaluate(({ BrowserWindow }) => {
          const g = BrowserWindow.getAllWindows().find((w) =>
            w.webContents.getURL().startsWith('lab-shell://guide/'),
          )
          return !g.webContents.isAudioMuted() && g.webContents.isCurrentlyAudible()
        }),
      6500,
    )
    await w.getByTitle('Pause', { exact: true }).click()
    assert.ok(await w.locator('.captions').innerText())
    console.log('Audible playback and captions', i + 1)
  }
  await w.locator('.answers button').nth(2).click()
  await w.getByText('Try it here').click()
  await w.locator('.task .act').click()
  await w.locator('.task .act').click()
  await w.locator('.passed').waitFor()
  await w.getByTitle('Mute', { exact: true }).click()
  await w.locator('.finder input').fill('quota')
  await w.locator('.topic .tool').first().click()
  await w.close()
  const again = await show(d, true)
  assert.equal(await again.locator('.playlistTop span').innerText(), '1/3')
  await again.getByTitle('Unmute', { exact: true }).click()
  await again.getByRole('button', { name: /Bookmarks/ }).click()
  assert.equal(await again.locator('article').count(), 1)
  await d.app.close()
  d = await desktop(root, { args: ['.', '--lab-profile=Work'] })
  await d.ready()
  const work = await show(d, true)
  assert.equal(await work.title(), 'Lab Guide · Work')
  assert.equal(await work.locator('.playlistTop span').innerText(), '0/3')
  await work.getByRole('button', { name: /Bookmarks/ }).click()
  assert.equal(await work.locator('article').count(), 0)
  await d.app.close()
  d = await desktop(root)
  await d.ready()
  const saved = await show(d, true)
  assert.equal(await saved.locator('.playlistTop span').innerText(), '1/3')
  assert.equal((await d.state()).projects.length, 0)
  console.log('F1, saved progress, mute control, bookmarks, Work isolation and full restart passed')
} finally {
  await d.app.close()
}
