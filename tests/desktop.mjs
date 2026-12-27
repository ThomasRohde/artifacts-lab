import { desktop, delay, isolated } from './electron.mjs'
import { resolve, join } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { randomInt } from 'node:crypto'
const brief = {
  Daybreak: [
    'codex',
    'Create Daybreak, an elegant local coffee brew notebook and ratio calculator. A distinctive ink-blue sunrise over layered mountains and a steaming cup drawn as an original inline SVG panorama across a compact hero, warm paper below, refined editorial type and copper accents. Use the coffee icon in copper. Let me enter beans in grams (id beans), choose ratio and brewing method, see the water weight instantly, enter a brew name (id brewName), and press Save brew to keep a dated recipe. Save all brews privately in lab.storage under brews, with an empty state, list, reuse and delete. Make the name field and save button visible without scrolling at desktop size. No sample records.',
  ],
  Margin: [
    'claude',
    'Make Margin, a small AI writing desk for tightening overly long messages. Use pencil and plum for its icon. Beautiful pale lilac, deep aubergine typography, an original folded paper motif and purposeful spacing. A textarea id original with a short editable example, tone choices and a Rewrite button that calls lab.ai.ask with a short instruction and only the user text. Stream the revision into a clearly marked output area with id revision. Handle denied requests and let me retry. Show word counts. No external tools. Include a button to copy the revision using the SDK. It should work at narrow widths.',
  ],
  Lookout: [
    'agy',
    'Build Lookout, a beautifully crafted PC vitals monitor. Ocean pulse icon. Dark navy observatory with a custom alpine skyline in SVG, crisp white numerals and bright mint/orange accents, excellent contrast. Start in labelled Sample data with a Connect button. Connect calls lab.mcp.call for lab-device, tool vitals, then shows the returned CPU load, memory and uptime. Save to lab.storage as latest, load on open, add Refresh and watch latest for changes. Only after a real connection in the installed app show a Start monitoring button to schedule a real lab.jobs.schedule interval of 1 minute (name Lookout scan, server lab-device, tool vitals, args empty object, key latest). Show status from jobs.list and allow stopping. In preview explain installation is needed for background runs. Handle denial with a retry. No fabricated live history.',
  ],
}
const appName = process.argv[2] || 'Daybreak'
if (appName === 'Surprise') {
  const seed = randomInt(3, 9)
  brief.Surprise = [
    'codex',
    'I need a tiny letterpress label maker called Typecase. A navy and bright saffron desktop work table. Type a short name and a number, choose a shape and print style, then see a live sheet of ' +
      seed +
      ' labels, each with a sequential serial number. Use original CSS typography and print marks. Give me an editable text field id labelText. No network or print dialogs.',
  ]
}
const root = isolated('journey')
const { app, page, click, button, call, shot, state, ready, native } = await desktop(root)
export async function guest(action, preview = true) {
  return app.evaluate(
    async ({ webContents }, { action, preview }) => {
      for (const w of webContents.getAllWebContents()) {
        if (!w.getURL().startsWith('artifact://') || w.isDestroyed()) continue
        if ((await w.executeJavaScript('lab.env.preview')) === preview)
          return await w.executeJavaScript(action, true)
      }
      return null
    },
    { action, preview },
  )
}
async function waitFor(fn, timeout = 14000) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    if (await fn()) return
    await delay(200)
  }
  throw Error('Timed out waiting for ' + fn.toString().slice(0, 200))
}
const find = async (id) => (await state()).projects.find((x) => x.id === id)
const thread = async (id) => (await call('studio', { id, limit: 60 })).messages
async function finish(id) {
  await waitFor(async () => !(await find(id)).active, 1250000)
  const m = (await thread(id)).at(-1)
  console.log('Turn', m.stage, m.model, m.response.slice(0, 600), m.events.map((x) => x.title).join(' → '))
  await delay(700)
  return m
}
async function exportApp(p, name) {
  mkdirSync('examples', { recursive: true })
  const out = resolve('examples', name + '.artifact.json')
  await app.evaluate(({ dialog }, out) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: out })
  }, out)
  await call('exportApp', { id: p.id, installed: false })
  const content = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(content.hash, p.draftHash)
  const turns = (await thread(p.id)).map((m) => ({
    at: m.at,
    stage: m.stage,
    prompt: m.request.text,
    provider: m.provider,
    model: m.model,
    changed: m.changed,
    build: m.hash,
    events: m.events.map((e) => e.title),
    response: m.response,
    before: m.before?.hash,
    after: m.after?.hash,
    selection: m.request.selection,
    media: m.request.media.map((x) => x.name),
  }))
  writeFileSync(join('evidence', 'generation-' + name + '.json'), JSON.stringify(turns, null, 2))
}
async function install(p, desk = false) {
  if (!p.installed) {
    await click('Install')
    if (desk) await page.getByLabel('Add a desktop shortcut').check()
    await click('Install on Windows')
  } else await click('Update app')
  await waitFor(async () => (await find(p.id)).installed?.hash === p.draftHash)
  await delay(400)
  const paths = JSON.parse(readFileSync(join(root, 'Profiles/Personal/Links', p.id + '.json'), 'utf8'))
  const shortcut = await app.evaluate(({ shell }, f) => shell.readShortcutLink(f), paths[0])
  assert(
    shortcut.args.includes('--lab-profile=Personal') &&
      shortcut.args.includes(p.id) &&
      existsSync(shortcut.icon),
  )
  console.log('Release verified', paths.length, 'shortcuts')
}
async function generate(name) {
  const [provider, prompt] = brief[name]
  const before = await state()
  const agent = before.agents.find((a) => a.id === provider)
  assert.ok(agent?.available, JSON.stringify([agent?.auth, agent?.issue]))
  assert.ok(
    !before.projects.some((p) => p.goal === prompt),
    'This brief already exists. Use a fresh test profile or open its saved draft.',
  )
  await page.locator('#idea').fill(prompt)
  await page.locator('.agentPicker').selectOption(provider)
  await click('Create app')
  await page.locator('.studio').waitFor()
  const p = (await state()).projects.find((x) => x.goal === prompt)
  console.log('Started', name, p?.id, p?.settings.provider, p?.settings.model)
  assert.equal(p.settings.provider, provider)
  await delay(3000)
  await shot('building-' + name, '.local')
  const timer = setInterval(async () => {
    try {
      const latest = (await thread(p.id)).at(-1)
      console.log('Activity', latest.events.at(-1)?.title)
      await shot('progress-' + name, '.local')
    } catch {}
  }, 30000)
  timer.unref()
  const m = await finish(p.id)
  clearInterval(timer)
  const actual = await find(p.id)
  await native('studio-' + name)
  if (!m.hash) console.log(JSON.stringify(m.events).slice(-900))
  assert.ok(m.hash && actual.draftHash && m.stage === 'complete')
  assert.ok((await guest('document.body.innerText'))?.length)
  console.log('Preview', String(await guest('document.body.innerText')).slice(0, 400))
  await exportApp(actual, name)
  await install(actual, name === 'Daybreak')
  await call('pin', actual.id)
  await click('Library')
  await delay(6000)
  await shot('library')
}
try {
  await ready()
  console.log(
    'Ready',
    (await state()).agents.map((a) => [a.id, a.available, a.models.length, a.issue?.slice(0, 120)]),
  )
  await call('settings', { theme: 'Light' })
  await generate(appName)
} catch (e) {
  console.log('failure', e.message.slice(0, 900))
  await shot('failed-' + appName, '.local').catch(() => {})
  process.exitCode = 1
} finally {
  await app.close()
}
