import { browserWork } from './work-fixture.mjs'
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
let d = await desktop(root, { args: ['.', '--disable-audio-output'] })
try {
  await d.ready()
  const w = await show(d)
  assert.equal(await w.title(), 'Lab Guide · Personal')
  await d.call('guide')
  await delay(250)
  assert.equal(guides(d).length, 1)
  assert.equal((await d.state()).projects.length, 0)
  console.log('Sidebar, singleton and no app or shell privileges passed')
  const transcript = JSON.parse((await import('node:fs')).readFileSync('guide/lessons.json', 'utf8'))
  assert.equal(transcript.length, 11)
  const screenshot = async (name) => w.screenshot({ path: '.local/guide-' + name + '.png' })
  const issues = []
  w.on('pageerror', (err) => issues.push(err.message))
  w.on('request', (req) => {
    if (/^https?:/.test(req.url())) issues.push('External request')
  })
  const review = async (position) => {
    await w.locator('audio').evaluate((a, t) => {
      a.currentTime = t
    }, position)
    await w.waitForFunction(
      (t) => Math.abs(+document.querySelector('.transport input').value - t) < 0.1,
      position,
    )
    const result = await w.evaluate(() => {
      const top = document.querySelector('.movie').getBoundingClientRect()
      const current = document.querySelector('.replica [data-hit="yes"]')?.getBoundingClientRect()
      const caption = document.querySelector('.captions').getBoundingClientRect()
      return {
        focusInside:
          !!current &&
          current.x > top.x &&
          current.y > top.y &&
          current.right < top.right &&
          current.bottom < caption.y + 1,
        captionsFit: caption.bottom < top.bottom + 1,
        noClip: [
          ...document.querySelectorAll('.movie,.replica,.teach-content,.lessonList,.transport'),
        ].every((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1),
      }
    })
    assert.deepEqual(
      result,
      { focusInside: true, captionsFit: true, noClip: true },
      'Playback at ' + position + ' ' + JSON.stringify(result),
    )
  }
  for (let i = 0; i < transcript.length; i++) {
    if (i && i % 3 === 0)
      await w
        .locator('.courseSections button')
        .nth(Math.floor(i / 3))
        .click()
    else if (i)
      await w
        .locator('.lesson')
        .nth(i % 3)
        .click()
    if ([0, 3, 4, 5, 6, 7, 8, 9, 10].includes(i)) await screenshot('start-' + i)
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
    assert.equal(
      await w
        .locator('audio')
        .evaluate(
          (a) =>
            /^data:(?:application|audio)\/ogg;base64,/.test(a.src) && Math.abs(a.duration - 24.5) < 0.05,
        ),
      true,
    )
    const rows = transcript[i]
    for (const [start, end, line] of rows) {
      await review(Math.round((start + end) * 10) / 20)
      assert.equal(await w.locator('.captions').innerText(), line)
    }
    await w.getByText('Transcript', { exact: true }).click()
    await w.locator('.script button').nth(1).click()
    await w.waitForFunction((x) => {
      const a = document.querySelector('audio')
      return !a.paused && a.currentTime >= x && a.currentTime < x + 2
    }, rows[1][0])
    await w.getByTitle('Pause', { exact: true }).click()
    if (i === 3) {
      await w.getByTitle('Playback speed').click()
      assert.equal(await w.locator('audio').evaluate((a) => a.playbackRate), 1.25)
    }
    await w.getByText('Practice', { exact: true }).click()
    if (i >= 3) {
      await review([0, 0, 0, 11.3, 10.6, 18.3, 15.2, 15.3, 9, 20.25, 16.4][i])
      await delay(460)
      await screenshot('scene-' + i)
    }
    const correct = [1, 2, 2, 1, 2, 0, 1, 2, 0, 1, 2][i]
    await w
      .locator('.answers button')
      .nth((correct + 1) % 3)
      .click()
    await w.locator('.answers .wrong').waitFor()
    await w.locator('.answers button').nth(correct).click()
    await w.getByText('Try it here').click()
    if (i === 0) {
      await w.locator('.task input').fill('42')
      await w.locator('.task .act').click()
      await w.locator('.practice .act').click()
    } else if (i < 3) {
      await w.locator(i === 1 ? '.task .selectNum' : '.task .act').click()
      await w.locator('.task .act').click()
    } else {
      await w
        .locator('.task .choice')
        .nth(i % 2)
        .click()
      await w.waitForFunction(
        () => document.querySelector('.practice [role=status]')?.innerText.length > 0,
      )
      for (let j = 1; j <= 2; j++)
        await w
          .locator('.task .choice')
          .nth((i + j) % 2)
          .click()
    }
    await w.locator('.passed').waitFor()
    if (i === 6) await screenshot('done-' + i)
    console.log('Audible playback and captions', i + 1)
  }
  await w.locator('.finder input').fill('who pays for an AI answer')
  await w.locator('.lessonResult').first().click()
  assert.match(await w.locator('.movie h1').innerText(), /Who pays/)
  await w.getByRole('button', { name: 'Related help' }).click()
  await w.locator('.article').waitFor()
  await w.getByText('Lessons', { exact: true }).first().click()
  await w.locator('.lesson').first().waitFor()
  assert.deepEqual(issues, [])
  await w.getByTitle('Mute', { exact: true }).click()
  await w.locator('.finder input').fill('quota')
  await w.locator('.topic .tool').first().click()
  await w.close()
  const again = await show(d, true)
  assert.equal(await again.locator('.playlistTop span').innerText(), '11/11')
  await again.getByTitle('Unmute', { exact: true }).click()
  await again.getByRole('button', { name: /Bookmarks/ }).click()
  assert.equal(await again.locator('article').count(), 1)
  await d.app.close()
  const web = await browserWork(root)
  try {
    const next = web.page.waitForEvent('popup')
    await web.page.keyboard.press('F1')
    const guide = await next
    await guide.getByText('Watch and try').waitFor({ timeout: 5000 })
    assert.equal(await guide.title(), 'Lab Guide · Work')
    assert.equal(await guide.locator('.courseList button').count(), 3)
    assert.equal(await guide.getByText('Remove bookmark').count(), 0)
  } finally {
    await web.close()
  }
  d = await desktop(root)
  await d.ready()
  const saved = await show(d, true)
  assert.equal(await saved.locator('.playlistTop span').innerText(), '11/11')
  assert.equal((await d.state()).projects.length, 0)
  console.log('F1, saved progress, mute control, bookmarks, Work isolation and full restart passed')
} finally {
  await d.app.close()
}
