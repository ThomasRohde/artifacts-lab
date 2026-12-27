const { app, protocol, BaseWindow } = require('electron')
const { resolve } = require('node:path')
const { Guests } = require('../dist/guest-test.cjs')
const bundle = require('../.local/vertical.json')
app.setPath('userData', resolve('.local/guest'))
protocol.registerSchemesAsPrivileged([
  { scheme: 'artifact', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])
app
  .whenReady()
  .then(async () => {
    const guests = new Guests(resolve('dist'), {
      invoke: async () => null,
      select: () => {},
      error: (_, e) => console.error(e),
    })
    console.log(await guests.check('test', bundle, 'light'))
    const w = new BaseWindow({ width: 720, height: 540, show: false })
    const { view } = await guests.create('test', bundle, 'preview', 'light', 1, w)
    w.contentView.addChildView(view)
    w.showInactive()
    view.setBounds({ x: 0, y: 0, width: 700, height: 510 })
    await new Promise((r) => setTimeout(r, 450))
    console.log(
      'Result:',
      await view.webContents.executeJavaScript('document.querySelector("output")?.textContent'),
    )
    require('node:fs').writeFileSync('.local/vertical.png', (await view.webContents.capturePage()).toPNG())
    app.exit()
  })
  .catch((e) => {
    console.error(e)
    app.exit(1)
  })
