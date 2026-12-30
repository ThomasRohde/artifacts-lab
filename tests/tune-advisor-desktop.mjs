// Real renderer + Lab permissions. Substitute only the private startup roots and
// the optional model transport. The fixture cannot talk to a model or alter login.
import assert from 'node:assert/strict'
import { join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { openFixture, importFixture, capture } from './apps.mjs'
import { until, delay } from './electron.mjs'
import { control } from './flagship.mjs'
import { nativeSource } from './pc-fixture.mjs'
import { archive } from '../src/core/build.ts'
const name = 'Tune my PC',
  d = await openFixture('tune-advisor-desktop'),
  app = control(d, name)
const original = join(d.root, 'Owned Startup Æ'),
  inactive = join(d.root, 'Paused Ø'),
  title = 'Notebook test.lnk'
const before = join(original, title),
  after = join(inactive, title)
const read = () => app.run('lab.data.get("tune-advisor-v2")')
const nav = async (label) => {
  await app.click('nav button[aria-label="' + label + '"]')
  await delay(200)
}
const key = async (keyCode) => {
  for (const type of ['keyDown', 'keyUp']) await app.run({ type, keyCode })
  await delay(240)
}
const reopen = async () => {
  await delay(300)
  await d.close(name)
  await d.show(name, false)
  await delay(450)
}
const press = async (label) => {
  await app.wait(label)
  await app.press(label)
  await delay(240)
}
const shot = async (label) => {
  await delay(300)
  assert.ok(
    await app.run(
      'Array.from(document.querySelectorAll("main,dialog[open]")).every(n=>n.scrollWidth<=n.clientWidth+1)',
    ),
    label,
  )
  await capture(d, name, false, 'tune-advisor-' + label)
}
const stored = (k, v) =>
  app.run('lab.data.set(' + JSON.stringify(k) + ',' + JSON.stringify(v) + ').then(()=>true)')
const modelState = (x) => stored('fixture-model', x)
const sent = () => app.run('lab.data.get("fixture-calls")')
let id
const approve = async (op, choice = 'once', move) => {
  let a
  await until(async () => !!(a = (await d.state()).approvals.find((a) => a.appId === id)))
  assert.equal(a.capability, 'pc.execute')
  assert.equal(a.pc.operation, op)
  assert.ok(!a.background && !a.metered && !a.pc.elevated)
  const args = JSON.parse(a.pc.parameters)
  if (op === 'startup-change') {
    assert.equal(args.startup, original)
    assert.equal(args.inactive, inactive)
    assert.equal(args.name, title)
    assert.equal(args.mode, move)
    assert.match(args.stamp, /-[A-F0-9]{64}$/)
  } else if (op === 'workload') assert.equal(args.window, 'focus')
  else assert.equal(op, 'startup')
  await d.call('respond', { id: a.id, choice })
}
function makeFixture() {
  assert.match(relative(tmpdir(), d.root), /^ArtifactsLab-test-tune-[\w-]+$/)
  mkdirSync(original)
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$ErrorActionPreference='Stop'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LAB_TEST_FILE); $s.TargetPath=(Join-Path $env:SystemRoot 'System32\\notepad.exe'); $s.Save()",
    ],
    { windowsHide: true, env: { ...process.env, LAB_TEST_FILE: before } },
  )
  assert.ok(readFileSync(before).length > 72)
  const source = nativeSource('apps/tune')
  const literal = (x) => "'" + x.replaceAll("'", "''") + "'"
  for (const file of ['startup.ps1', 'startup-change.ps1']) {
    const ps = source.native[file]
      .replace(/^\$startup=.*$/m, () => '$startup=' + literal(original))
      .replace(/^\$inactive=.*$/m, () => '$inactive=' + literal(inactive))
      .replace("[Environment]::GetFolderPath('CommonStartup')", literal(join(d.root, 'Shared')))
      .replace("foreach ($scope in 'HKCU','HKLM')", 'foreach ($scope in @())')
      .replace('$boot=Get-BootSamples', '$boot=@{ok=$false;samples=@()}')
    assert.ok(
      ps.includes('$startup=' + literal(original)) && ps.includes('$inactive=' + literal(inactive)),
    )
    assert.doesNotMatch(ps, /GetFolderPath|in 'HKCU'/)
    source.native[file] = ps
  }
  // No real model route, billing identity, or provider is involved.
  source.tsx = source.tsx
    .replace('lab.ai.models.list()', 'fixtureModels()')
    .replace("lab.connections.list('ai.structured.generate')", 'fixtureLinks()')
    .replace('lab.ai.structured<AgentResponse>', 'fixtureTurn')
  assert.doesNotMatch(source.tsx, /lab\.(ai|connections)\./)
  source.manifest.capabilities.optional = source.manifest.capabilities.optional.filter(
    (k) => !k.startsWith('ai.'),
  )
  source.tsx +=
    '\n' +
    `
 async function fixtureModels(){
  const state=await lab.data.get<string>('fixture-model')
  return state==='blocked'?[]:[{active:true,profile:'Personal',id:'offline-test',agent:'Fixture agent',provider:'Example',model:'fixture-model',account:state==='new'?'Different':'Test account',billing:'Subscription',verified:false,operations:['ai.structured.generate']}]
 }
 async function fixtureLinks(){return [{id:'offline-test',connected:true}]}
 async function fixtureTurn(request:any,_options:any):Promise<AgentResponse>{
  const calls=await lab.data.get<any[]>('fixture-calls')||[]
  await lab.data.set('fixture-calls',[...calls,request.input])
  const state=await lab.data.get<string>('fixture-model')
  if(state==='quota')throw {code:'QUOTA'}
  return {interpretation:'The workload had little free memory.',uncertainty:'The timing may reflect an active development task.',next:'performance',citations:[{id:request.input.measurements[0].id,metric:'availableMiB',value:state==='invalid'?923:512}]}
 }`
  const file = join(d.root, 'offline.artifact.json')
  writeFileSync(file, archive(source), { flag: 'wx' })
  return file
}
async function moveShortcut() {
  const bytes = readFileSync(before)
  await nav('Startup')
  await press('Inspect startup')
  await approve('startup')
  await app.wait('Pause shortcut', 45000)
  await press('Pause shortcut')
  await app.wait('Review pause')
  await key('Escape')
  assert.ok(!(await app.run('!!document.querySelector("dialog[open]")')))
  assert.ok(existsSync(before) && !existsSync(after))
  await press('Pause shortcut')
  await press('Review pause')
  await approve('startup-change', 'deny', 'disable')
  await app.wait('PC Access was declined')
  assert.deepEqual(readFileSync(before), bytes)
  assert.ok(!existsSync(after) && !(await read()).rows.some((x) => x.shortcut))
  await app.click('button[aria-label="Dismiss error"]')
  await press('Pause shortcut')
  await press('Review pause')
  await approve('startup-change', 'once', 'disable')
  await app.wait('You can restore it here.', 45000)
  assert.ok(!existsSync(before))
  assert.deepEqual(readFileSync(after), bytes)
  assert.equal((await read()).rows[0].shortcut.verified, true)
  await shot('paused')
  await reopen()
  await app.wait('Refresh startup evidence')
  await press('Refresh startup evidence')
  await approve('startup')
  await app.wait('Paused by Tune', 45000)
  await press('Restore')
  await press('Review restore')
  await approve('startup-change', 'once', 'restore')
  await app.wait('restored to Startup.', 45000)
  assert.deepEqual(readFileSync(before), bytes)
  assert.ok(!existsSync(after))
  assert.deepEqual(
    (await read()).rows.filter((x) => x.shortcut).map((x) => x.shortcut.mode),
    ['restore', 'disable'],
  )
  await shot('restored')
  console.log(
    'PASS Startup · real disposable Windows link, Escape, deny, pause, reopen, inspect, undo and byte check',
  )
}
async function cancelAndPause() {
  const count = (await read()).rows.length
  await nav('Performance')
  await press('Check for 30 seconds')
  await approve('workload')
  await app.wait('Local sample', 30000)
  await press('Stop')
  await app.wait('Operation stopped.')
  assert.equal((await read()).rows.length, count)
  await nav('History')
  await app.click('.privacyBox summary')
  await press('Pause saving')
  await nav('Startup')
  await press('Refresh startup evidence')
  await approve('startup')
  await until(() => app.run('!document.querySelector(".progress")'), 45000)
  assert.equal((await read()).rows.length, count)
  await nav('History')
  await reopen()
  await app.wait('Saving paused')
  await app.click('.privacyBox summary')
  await press('Resume saving')
  await app.select('[aria-label="Keep checks for"]', '7')
  await press('Apply retention')
  assert.equal((await read()).keep, 7)
  await app.select('[aria-label="When Tune opens"]', 'home')
  await press('Clear checks…')
  await press('Clear checks')
  assert.equal((await read()).rows.length, 0)
  console.log(
    'PASS real cancellation in progress, pause/resume, retention and clearing only Advisor readings',
  )
}
async function syntheticAdvisor() {
  const privateText = 'PRIVATE_DO_NOT_SEND'
  const power = { power: 'AC', mode: 'Balanced', plan: 'Balanced', battery: 65 }
  const work = {
    window: 'focus',
    ramMB: 32000,
    cores: 8,
    power,
    endPower: { ...power },
    tasks: [{ name: privateText, pid: 926, age: 4, cpu: 20, bytes: 1024 ** 3, parentGone: null }],
    points: Array.from({ length: 30 }, (_, i) => ({
      elapsed: (i + 1) * 1000,
      available: 512,
      cpu: 34,
      outgoing: 2,
      incoming: 100,
      diskMs: 1,
      queue: 0,
      commit: 65,
    })),
    elapsed: 30000,
    limited: 1,
    seen: 5,
    disk: null,
    cpuMs: 800,
    peakMB: 30,
  }
  const item = { id: 'P1234ABC', at: Date.now() - 3 * 3600000, kind: 'work', work, rule: '2.0.0' }
  const storeRow = async (row) => stored('tune-advisor-v2', { ...(await read()), rows: [row] })
  await storeRow(item)
  await reopen()
  await app.wait('Your last check is ready to revisit')
  await storeRow({ ...item, at: Date.now() })
  await reopen()
  await app.wait('Check memory headroom')
  await press('Evidence & options')
  await press('Snooze 1 day')
  assert.equal((await read()).marks[0].mode, 'Snoozed')
  await app.click('.planList details.readout summary')
  await press('Restore')
  await app.wait('Check memory headroom')
  await modelState('blocked')
  await press('Ask an agent')
  await app.wait('No usable Runtime AI')
  await app.input('textarea', 'Explain the available memory')
  await key('Escape')
  await modelState('ok')
  await press('Ask an agent')
  await app.wait('Test account')
  assert.equal(await app.run('document.querySelector("textarea").value'), 'Explain the available memory')
  await app.input('textarea', 'A private path C:\\development\\project')
  await app.wait('Keep the question general')
  assert.ok(!(await sent()))
  await press('Why is my PC slow today?')
  const preview = async () => {
    await press('Review before sending')
    await app.wait('Exactly which data')
    const s = await app.run('document.querySelector(".packet").textContent')
    assert.ok(!s.includes(privateText) && s.includes('availableMiB'))
    assert.ok(await app.run('document.querySelector(".agentPane .primary").disabled'))
  }
  const approveOne = async () => {
    await app.click('input[aria-label="Approve this request"]')
    await press('Send to Fixture agent')
  }
  await preview()
  await shot('confirmation')
  await modelState('new')
  await approveOne()
  await app.wait('Your selected account')
  assert.ok(!(await sent()))
  await modelState('quota')
  await press('Refresh Runtime AI')
  await preview()
  await approveOne()
  await app.wait('No other account')
  assert.equal((await sent()).length, 1)
  assert.equal(await app.run('document.querySelector("textarea").value'), 'Why is my PC slow today?')
  await modelState('invalid')
  await preview()
  await approveOne()
  await app.wait('Unsupported answer')
  assert.equal((await sent()).length, 2)
  await modelState('ok')
  await preview()
  await approveOne()
  await app.wait('Agent interpretation')
  assert.ok(await app.has('P1234ABC · availableMiB = 512'))
  await app.input('textarea', 'What else would explain this?')
  await preview()
  await approveOne()
  await app.wait('Earlier replies')
  const calls = await sent()
  assert.equal(calls.length, 4)
  assert.deepEqual(calls[3].measurements, calls[2].measurements)
  assert.deepEqual(calls[3].previouslyCited, [{ id: 'P1234ABC', metric: 'availableMiB' }])
  assert.ok(!JSON.stringify(calls).includes(privateText))
  await d.call('settings', { theme: 'Dark' })
  await d.app.evaluate(({ BrowserWindow, webContents }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.title.startsWith('Tune my PC'))
    win.unmaximize()
    win.setSize(675, 650)
    webContents
      .getAllWebContents()
      .find(
        (w) =>
          w.getURL().startsWith('artifact://') &&
          win.contentView.children.some((c) => c.webContents === w),
      )
      .setZoomFactor(1.25)
  })
  await delay(400)
  await shot('dark-zoom')
  await press('Open Performance to review')
  await app.wait('During the check')
  await shot('dark-compact')
  assert.equal((await d.state()).approvals.length, 0)
  console.log(
    'PASS offline agent panel · stale, snooze, review, route change, quota, unsupported answer, redacted follow-up, suggested view only, dark and 125% zoom',
  )
}
try {
  const file = makeFixture()
  await d.call('settings', { theme: 'Light', desktop: false })
  id = await importFixture(d, name, true, file)
  await d.show(name, false)
  await app.wait('Quick check')
  await moveShortcut()
  await cancelAndPause()
  await syntheticAdvisor()
  assert.ok(!(await d.state()).grants.some((g) => g.pc))
} catch (e) {
  console.error(await app.run('document.body.innerText.slice(0,760)').catch(() => null))
  await capture(d, name, false, 'tune-advisor-error').catch(() => {})
  throw e
} finally {
  await d.app.close()
}
