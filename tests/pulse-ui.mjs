import { delay, until } from './electron.mjs'
import { control } from './flagship.mjs'
export const pulse = 'Developer Pulse'
export const q = (d) => control(d, pulse)
export async function windowSize(d, width, height, name = pulse) {
  await d.app.evaluate(
    ({ BrowserWindow }, { name, width, height }) => {
      const w = BrowserWindow.getAllWindows().find((w) => w.title.startsWith(name))
      if (!w) throw Error('Missing installed app')
      w.unmaximize()
      w.setSize(width, height)
      w.center()
      w.show()
      w.focus()
    },
    { name, width, height },
  )
  await delay(350)
}
export async function gesture(d, text, name = pulse) {
  const guest = control(d, name)
  await guest.wait(text)
  await d.app.evaluate(
    ({ BrowserWindow }, name) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.title.startsWith(name))
        ?.focus(),
    name,
  )
  const box = await guest.run(
    '(()=>{const el=[...document.querySelectorAll("button")].find(e=>e.innerText.trim()===' +
      JSON.stringify(text) +
      ');if(!el)throw Error("Missing button");el.scrollIntoView({block:"center"});const b=el.getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()',
  )
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp'])
    await d.guest(name, false, { ...box, type, button: 'left', clickCount: 1 })
  await delay(280)
}
export async function connect(d, dir) {
  const cmd = q(d)
  await cmd.wait('Connect repository')
  await gesture(d, 'Connect repository')
  await cmd.wait('Choose repository')
  await d.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async (options) => {
      if (!options.properties?.includes('openDirectory')) throw Error('Expected repository review')
      return { canceled: false, filePaths: [dir] }
    }
    dialog.showMessageBox = async (...args) => {
      const options = args.at(-1)
      if (!options.buttons.includes('Connect repository') || !options.message.includes(dir))
        throw Error('Expected explicit review of only the demo directory')
      return { response: options.buttons.indexOf('Connect repository') }
    }
  }, dir)
  await gesture(d, 'Choose repository')
  try {
    await until(
      async () => (await d.call('gatewayStatus')).clients.some((c) => c.type === 'repository'),
      8000,
    )
  } catch (e) {
    throw Error(
      'Could not connect repository. ' + String(await cmd.run('document.body.innerText')).slice(-380),
    )
  }
  await cmd.wait('Test')
}
export async function approve(d, type, names, app, repository) {
  const status = await d.call('gatewayStatus')
  const result = await d.call('gatewayManage', {
    op: 'approve',
    app,
    label: 'Demo ' + type,
    revision: status.services.find((s) => s.id === app).revision,
    type,
    grants: names.map((name) => ({ name, mode: 'always' })),
    ...(repository ? { repository } : {}),
  })
  if (!result.client) throw Error('Expected a client registration')
  return result.client
}
