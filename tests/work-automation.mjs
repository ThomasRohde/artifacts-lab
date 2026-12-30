import { browserWork } from './work-fixture.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const root = mkdtempSync(join(tmpdir(), 'Work-views-'))
const start = () =>
  browserWork(root, { policy: { background: true, localPackages: true }, channel: 'chrome' })
let c = await start()
async function completed(flow) {
  for (let i = 0; i < 100; i++) {
    const s = await c.state()
    const result = s.executions.find((x) => x.flow === flow)
    if (result?.end) {
      assert.equal(result.state, 'Completed', JSON.stringify(result))
      return
    }
    await sleep(100)
  }
  throw Error('Expected the automation to finish')
}
try {
  const { page, call, click, shot } = c
  const id = await call('blank')
  await call('saveSource', {
    id,
    source: {
      manifest: {
        name: 'Engineering handover and capacity',
        sdkVersion: 2,
        checks: ['h1'],
        capabilities: { required: ['data.get', 'data.set'], optional: [] },
        background: true,
      },
      tsx: 'function App(){const [v,set]=useState("Waiting");useEffect(()=>{lab.data.get<string>("sample").then(x=>set(x||"No data"))},[]);return <h1>{v}</h1>}',
      css: '',
    },
  })
  await call('install', { id, desktop: false })
  await call('settings', { theme: 'Dark' })
  await page.setViewportSize({ width: 830, height: 690 })
  await page.keyboard.press('Control+k')
  await page.waitForSelector('#search:focus')
  await shot('narrow-work')
  await page.keyboard.press('Escape')
  const add = (type) =>
    call('saveFlow', {
      appId: id,
      recipe: {
        name: 'Refresh handover ' + type,
        trigger: { type },
        steps: [
          {
            id: 'sample',
            capability: 'data.set',
            input: { key: type === 'manual' ? 'sample' : type, value: 'Worked' },
          },
        ],
      },
    })
  for (const type of ['login', 'unlock', 'resume'])
    await assert.rejects(add(type), /browser cannot observe/)
  const manual = await add('manual')
  await click('Automations')
  await click('Run now')
  await completed(manual)
  await page.getByText('Completed', { exact: true }).first().waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /tray/i)
  await shot('narrow-automation')
  const opened = await add('open')
  const restarted = await add('startup')
  const tab = page.waitForEvent('popup')
  await call('launch', id)
  const app = await tab
  await app.frameLocator('iframe.installed').getByText('Worked').waitFor({ timeout: 6000 })
  await completed(opened)
  await app.close()
  assert.equal((await c.state()).executions.length, 2)
  await call('settings', { theme: 'Light' })
  await click('Settings')
  await page.getByText('Lab updates', { exact: true }).waitFor()
  await shot('narrow-settings')
  await c.close()
  c = await start()
  await completed(restarted)
  assert.equal((await c.state()).executions.length, 3)
  console.log(
    'Work automations passed · closed app, application launch, server restart, Windows-only trigger rejection, keyboard search and themes',
  )
} finally {
  await c.close()
}
