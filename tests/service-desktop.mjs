import { openFixture, importFixture, wide } from './apps.mjs'
import { until, delay } from './electron.mjs'
import { archive } from '../src/core/build.ts'
import { starter } from '../src/shared/project.ts'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const d = await openFixture('connections-v2')
const name = 'Calendar test',
  capability = 'calendar.events.read'
try {
  await wide(d, 1180, 830)
  const folder = resolve('out', 'fixture-service')
  mkdirSync(folder, { recursive: true })
  const file = resolve(folder, 'Calendar.artifact.json')
  writeFileSync(
    file,
    archive({
      ...starter,
      manifest: {
        ...starter.manifest,
        name,
        capabilities: {
          required: [capability, 'connections.connect'],
          optional: ['connections.disconnect'],
        },
      },
    }),
  )
  const id = await importFixture(d, name, true, file)
  const app = (expr) => d.guest(name, false, expr)
  await d.show(name, false)
  const available = () => app('lab.capabilities.describe("calendar.events.read")')
  assert.equal((await available()).connected, false)
  const chooseFromApp = async (choice) => {
    await d.app.evaluate(
      ({ BrowserWindow, dialog }, { name, choice }) => {
        const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === name)
        w.focus()
        w.contentView.children
          .find((c) => c.webContents.getURL().startsWith('artifact://'))
          .webContents.focus()
        const before = dialog.showMessageBox
        dialog.showMessageBox = async (options) => {
          dialog.showMessageBox = before
          // Never choose a live account. Only select the local example or cancel.
          if (!['Connect to Artifacts Lab', 'Choose a connection'].includes(options.title))
            throw Error('Expected the trusted account chooser')
          const response = options.buttons.findIndex((x) => x.includes(choice))
          if (response < 0) throw Error('Expected an option for ' + choice)
          return { response, checkboxChecked: false }
        }
      },
      { name, choice },
    )
    await delay(240)
    return app('lab.connections.connect({capability:"calendar.events.read"}).catch(e=>e.code)')
  }
  assert.equal(await chooseFromApp('Cancel'), 'CANCELLED')
  assert.equal((await available()).connected, false)
  async function addCalendar(label, title, insideApp = false) {
    const calendar = resolve(folder, label + '.ics')
    writeFileSync(
      calendar,
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:review-43',
        'SUMMARY:' + title,
        'DTSTART:20261228T093000Z',
        'DTEND:20261228T100000Z',
        'RRULE:FREQ=DAILY;COUNT=3',
        'END:VEVENT',
        'END:VCALENDAR',
        '',
      ].join('\r\n'),
    )
    await d.app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    }, calendar)
    if (insideApp) {
      const chosen = await chooseFromApp('Import a file')
      assert.equal(chosen.account, label + '.ics', JSON.stringify(chosen))
      assert.ok(chosen.connected)
    } else await d.click('Import file')
    await until(async () => !!(await d.state()).services.imports.find((i) => i.name === label + '.ics'))
  }
  await addCalendar('Design team', 'Weekly review', true)
  assert.equal((await available()).permitted, false)
  await d.click('Connections')
  await d.click('Services')
  await delay(350)
  await d.shot('connections2', '.local')
  assert.ok((await available()).connected)
  const ref = await app('lab.connections.connect({capability:"calendar.events.read"})')
  const read = (link) =>
    app(
      'lab.calendar.events({connection:' +
        JSON.stringify(link) +
        ',from:"2026-12-28T00:00:00Z",to:"2026-12-31T00:00:00Z"}).catch(e=>e.code)',
    )
  const review = async (choice) => {
    await until(async () => (await d.state()).approvals.some((a) => a.appId === id))
    const frame = d.app.windows().find((w) => w.url().endsWith('/frame.html'))
    assert.ok(frame)
    await d.click(choice, frame)
  }
  let response = read(ref.id)
  await review('Always allow')
  const first = await response
  assert.equal(first.length, 3, JSON.stringify(first))
  assert.equal(first[0].title, 'Weekly review')
  await d.close(name)
  await d.show(name, false)
  assert.deepEqual(await read(ref.id), first)
  const grant = (await d.state()).grants.find((g) => g.capability === capability)
  assert.ok(grant)
  await d.call('revoke', grant.id)
  assert.equal((await available()).permitted, false)
  response = read(ref.id)
  await review('Deny')
  assert.equal(await response, 'DENIED')
  response = read(ref.id)
  await review('Always allow')
  assert.deepEqual(await response, first)
  await addCalendar('Other team', 'New account')
  const accounts = await app('lab.connections.list("calendar.events.read")')
  const second = accounts.find((a) => a.id !== ref.id)
  assert.equal((await chooseFromApp('Other team.ics')).id, second.id)
  assert.equal((await d.state()).approvals.length, 0)
  response = read(second.id)
  await review('Allow once')
  assert.equal((await response)[0].title, 'New account')
  await d.click('Remove Design team.ics')
  await d.click('Disconnect')
  await until(async () => (await d.state()).services.imports.length === 1)
  assert.equal(await read(ref.id), 'CHANGED')
  console.log(
    'Journey B passed. Connect from the app, cancellation, private import, recurrence, explicit account choice, grant, reopen, revoke, deny, reconnect and source change.',
  )
} catch (e) {
  await d.shot('connection-fail', '.local')
  console.log((await d.page.locator('body').innerText()).slice(-900))
  console.log(String(e))
  throw e
} finally {
  await d.app.close()
}
