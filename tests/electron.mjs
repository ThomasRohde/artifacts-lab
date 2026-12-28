import { execFileSync } from 'node:child_process'
import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, relative } from 'node:path'
export const delay = (ms) => new Promise((r) => setTimeout(r, ms))
export function isolated(name, { fresh = false } = {}) {
  const pointer = resolve('.local', name + '.path')
  mkdirSync('.local', { recursive: true })
  if (!fresh)
    try {
      return readFileSync(pointer, 'utf8').trim()
    } catch {}
  const path = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-' + name + '-'))
  writeFileSync(pointer, path)
  return path
}
export async function desktop(root, opts = {}) {
  if (!root || !/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), resolve(root))))
    throw Error('Use an isolated test profile')
  const env = { ...process.env, ARTIFACTS_LAB_TEST_ROOT: root, ARTIFACTS_LAB_AUTOMATED: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  for (const k of Object.keys(env))
    if (/TOKEN|SECRET|API.?KEY|PASSWORD|PRIVATE_KEY/i.test(k)) delete env[k]
  const app = await electron.launch({ cwd: resolve('.'), args: opts.args || ['.'], env, timeout: 25000 })
  app.process().stderr.on('data', (data) => {
    if (
      /exception|error|failed/i.test(String(data)) &&
      !/DevTools|GPU|certificate|ExperimentalWarning/i.test(String(data))
    )
      console.warn(String(data).slice(0, 600))
  })
  const page = await app.firstWindow({ timeout: 18000 }).catch(async (e) => {
    await app.close()
    throw e
  })
  page.setDefaultTimeout(11000)
  page.on('pageerror', (err) => console.error('renderer', err.message.slice(0, 400)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error('UI', msg.text().slice(0, 500))
  })
  const button = (name, root = page) => root.getByRole('button', { name, exact: true })
  const click = (name, root = page) => button(name, root).click()
  const call = (cmd, value = null) =>
    page.evaluate(([cmd, value]) => window.desktop.call(cmd, value), [cmd, value])
  const state = () => call('snapshot')
  const native = async (name, title = 'Artifacts Lab · Personal') => {
    if (!process.env.LAB_CIRRO) return
    const hwnd = await app.evaluate(({ BrowserWindow }, title) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === title)
      if (!w) throw Error('Missing native window ' + title)
      w.show()
      w.focus()
      return w.getNativeWindowHandle().readUInt32LE(0)
    }, title)
    await delay(500)
    try {
      execFileSync(
        'pwsh.exe',
        [
          '-NoProfile',
          '-File',
          resolve('tests/native.ps1'),
          '-Launcher',
          process.env.LAB_CIRRO,
          '-OutputPath',
          resolve('.local', name + '.png'),
          '-WindowId',
          String(hwnd),
          '-Title',
          title,
        ],
        { windowsHide: true, timeout: 18000 },
      )
    } catch {
      console.warn('Capture failed', name, hwnd)
    }
  }
  const shot = async (name, folder = 'evidence') => {
    mkdirSync(folder, { recursive: true })
    await delay(400)
    const file = join(folder, name + '.png')
    const image = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find(
        (w) => w.webContents.getURL() === 'lab-shell://ui/index.html',
      )
      return (await w.capturePage())
        .resize({ width: Math.round(w.getContentSize()[0]) })
        .toPNG()
        .toString('base64')
    })
    writeFileSync(file, Buffer.from(image, 'base64'))
  }
  async function ready() {
    await page.waitForSelector('nav', { timeout: 12000 })
    for (let n = 0; n < 240; n++) {
      const snap = await state()
      if (!snap.discovering && snap.agents.length === 4) return
      await delay(280)
    }
    throw Error('Agent discovery timed out')
  }
  return { app, page, click, button, call, shot, state, ready, native }
}

export async function until(fn, timeout = 14000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (await fn()) return
    await delay(200)
  }
  throw Error('Timed out waiting for ' + fn.toString().slice(0, 170))
}
export function inspector(test) {
  const { app, page, state, call, click } = test
  const project = async (name) => (await state()).projects.find((p) => p.manifest.name === name)
  const thread = async (id) => (await call('studio', { id, limit: 70 })).messages
  const guest = (name, preview, action) =>
    app.evaluate(
      async ({ webContents, BrowserWindow }, { name, preview, action }) => {
        for (const w of webContents.getAllWebContents()) {
          if (w.isDestroyed() || !w.getURL().startsWith('artifact://')) continue
          if (
            !BrowserWindow.getAllWindows().some((win) =>
              win.contentView.children.some((view) => view.webContents === w),
            )
          )
            continue
          let env
          try {
            env = await w.executeJavaScript('lab.env')
          } catch {
            continue
          }
          if (env?.name !== name || env.preview !== preview) continue
          if (typeof action === 'string') return await w.executeJavaScript(action, true)
          w.focus()
          w.sendInputEvent(action)
          return true
        }
        return null
      },
      { name, preview, action },
    )
  const show = async (name, preview = true) => {
    if (preview) {
      await click('Library')
      await page.locator('.tile').filter({ hasText: name }).first().click({ button: 'right' })
      await page.getByRole('button', { name: /^Edit in Studio/ }).click()
    } else {
      await call('launch', (await project(name)).id)
    }
    await until(() => guest(name, preview, '!!document.querySelector("#root > *")'))
    await delay(350)
  }
  const close = async (name) => {
    await app.evaluate(
      ({ BrowserWindow }, name) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.getTitle().startsWith(name))
          ?.close(),
      name,
    )
    await delay(400)
  }
  const input = (name, preview, selector, value) =>
    guest(
      name,
      preview,
      '(()=>{const n=document.querySelector(' +
        JSON.stringify(selector) +
        ');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n),"value").set.call(n,' +
        JSON.stringify(value) +
        ');n.dispatchEvent(new Event("input",{bubbles:true}));return n.value})()',
    )
  const press = (name, preview, text) =>
    guest(
      name,
      preview,
      '(()=>{const node=[...document.querySelectorAll("button")].find(n=>n.innerText.trim().toLowerCase()===' +
        JSON.stringify(text.toLowerCase()) +
        ');if(!node)throw Error("Missing button: "+[...document.querySelectorAll("button")].map(b=>b.innerText).join("|"));node.click();return true})()',
    )
  return { project, thread, guest, show, close, input, press }
}
