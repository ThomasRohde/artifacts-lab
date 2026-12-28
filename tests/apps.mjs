import { desktop, inspector, isolated, until, delay } from './electron.mjs'
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
export async function openFixture(id, args) {
  const root = isolated(id, { fresh: true })
  const d = await desktop(root, { args })
  await d.page.waitForSelector('nav')
  return { ...d, ...inspector(d), root }
}
export async function importFixture(
  d,
  name,
  install = false,
  file = resolve('release', 'Applications', name + '.artifact.json'),
) {
  await d.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  }, file)
  await d.call('importApp')
  const p = await d.project(name)
  assert.ok(p, 'Expected imported app ' + name)
  assert.ok(p.draftHash, 'Expected a successful build')
  if (install) {
    await d.call('install', { id: p.id, desktop: false })
    await until(async () => !!(await d.project(name)).installed)
  }
  return p.id
}
export async function capture(d, name, preview, shot) {
  const data = await d.app.evaluate(
    async ({ webContents, BrowserWindow }, args) => {
      for (const w of webContents.getAllWebContents()) {
        if (!w.getURL().startsWith('artifact://')) continue
        const win = BrowserWindow.getAllWindows().find((win) =>
          win.contentView.children.some((view) => view.webContents === w),
        )
        if (!win) continue
        const env = await w.executeJavaScript('lab.env')
        if (env.name !== args.name || env.preview !== args.preview) continue
        const dimensions = await w.executeJavaScript(
          '({width:innerWidth,height:innerHeight,max:document.body.scrollWidth})',
        )
        return {
          dimensions,
          data: (await w.capturePage()).resize({ width: dimensions.width }).toPNG().toString('base64'),
        }
      }
    },
    { name, preview },
  )
  assert.ok(data)
  writeFileSync(resolve('.local', shot + '.png'), Buffer.from(data.data, 'base64'))
  console.log(shot, JSON.stringify(data.dimensions))
}
export async function wide(d, width = 1520, height = 960) {
  await d.app.evaluate(
    ({ BrowserWindow }, size) => {
      const w = BrowserWindow.getAllWindows().find(
        (w) => w.webContents.getURL() === 'lab-shell://ui/index.html',
      )
      w.unmaximize()
      w.setSize(...size)
      w.center()
    },
    [width, height],
  )
  await delay(350)
}
