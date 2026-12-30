import { browserWork } from './work-fixture.mjs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = resolve('.local/w4')
mkdirSync(dir, { recursive: true })
const root = mkdtempSync(join(dir, 'connector Ø '))
const script = join(root, 'tool.mjs')
const code = `import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
if(process.env.ARTIFACTS_LAB_WORK_OPENAI_KEY || process.env.ARTIFACTS_LAB_WORK_POLICY || process.env.ARTIFACTS_LAB_WORK_KEYS || process.env.USERPROFILE!==process.cwd())throw Error('wrong environment')
const server=new McpServer({name:'Visits',version:'1.0'})
for(const name of ['estimate','disallowed'])server.registerTool(name,{inputSchema:{}},async()=>({content:[{type:'text',text:'{"visitors":17}'}]}))
await server.connect(new StdioServerTransport())`
writeFileSync(script, code)
const config = {
  studioKey: 'synthetic-mcp-exclusion',
  policy: {
    providers: ['copilot'],
    copilotLogin: 'example-work',
    agent: {
      path: 'C:\\work-test-fixture\\copilot.exe',
      models: ['fixture'],
      studioApiModel: 'gpt-test',
    },
    connectors: [
      {
        script,
        name: 'Visitor count',
        sha256: createHash('sha256').update(code).digest('hex'),
        tools: ['estimate'],
      },
    ],
  },
}
const client = await browserWork(root, config)
const { state, call, page } = client
page.setDefaultTimeout(7500)
try {
  const initial = await state()
  assert.equal(initial.key.model, 'gpt-test')
  assert.ok(!JSON.stringify(initial).includes(config.studioKey))
  const server = initial.servers[0].id
  assert.equal(initial.servers[0].enabled, false)
  assert.equal(initial.tools.length, 0)
  await assert.rejects(call('server', { id: server, action: 'retry', command: 'denied' }))
  async function connect(answer) {
    const task = call('server', { id: server, action: 'retry' })
    await page.locator('.workReview').getByRole('button', { name: answer, exact: true }).click()
    await task
    return state()
  }
  assert.equal((await connect('Cancel')).tools.length, 0)
  const snapshot = await connect('Connect this session')
  assert.deepEqual(
    snapshot.tools.map((t) => t.tool),
    ['estimate'],
    snapshot.servers[0].error,
  )
  const spec = {
    title: 'Count visitors',
    type: 'service',
    description: 'Read the fixture',
    server,
    operation: 'estimate',
    input: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      type: 'object',
      properties: { visitors: { type: 'number' } },
      required: ['visitors'],
      additionalProperties: false,
    },
  }
  await assert.rejects(call('service', { type: 'map', spec: { ...spec, operation: 'disallowed' } }))
  await call('service', { type: 'map', spec })
  const id = await call('blank')
  await call('saveSource', {
    id,
    source: {
      manifest: {
        name: 'Footfall',
        sdkVersion: 2,
        checks: ['h1', 'button'],
        capabilities: { required: ['services.list', 'services.invoke'], optional: [] },
      },
      css: 'button {padding:20px}',
      tsx: `function App(){
 const [count,set]=useState("Check")
 return <main><h1>Footfall</h1><button onClick={async()=>{try{const [item]=await lab.services.list()
 const result=await lab.services.invoke<{visitors:number}>({action:item.id,input:{}});set("Visitors "+result.visitors)}catch(e){set(String(e))}}}>{count}</button></main>}`,
    },
  })
  await call('install', { id, desktop: false })
  const tab = page.waitForEvent('popup')
  await call('launch', id)
  const app = await tab
  const button = app.frameLocator('iframe.installed').getByRole('button')
  await button.click({ timeout: 8000 })
  await client.click('Allow once')
  await app.frameLocator('iframe.installed').getByText('Visitors 17').waitFor({ timeout: 5000 })
  await call('server', { id: server, action: 'remove' })
  const disconnected = await state()
  assert.equal(disconnected.tools.length, 0)
  assert.equal(disconnected.services.mappings[0].available, false)
  appendFileSync(script, '\n// updated fixture')
  const changed = await connect('Connect this session')
  assert.equal(changed.tools.length, 0)
  assert.match(changed.servers[0].error, /changed/)
  console.log(
    'Work MCP client passed. Decline, isolated stdio, scoped mapping, approved artifact call, disconnect and changed script.',
  )
} catch (error) {
  console.log((await page.locator('body').innerText()).slice(-400))
  await client.shot('mcp-error')
  throw error
} finally {
  await client.close()
}
