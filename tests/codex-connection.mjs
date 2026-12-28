// Optional integration with a signed-in Codex CLI. Add one fixture for the
// lifespan of these child processes. Never edit config, read keys or run a model.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { resolve, join } from 'node:path'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { isolated } from './electron.mjs'
import { inspectCodex } from '../src/agents/codex.ts'
import { Gateway } from '../src/agents/index.ts'
import { Registry } from '../src/core/registry.ts'
import { Broker } from '../src/core/broker.ts'
import { policyFor } from '../src/core/policy.ts'
import { Connectors } from '../src/core/connectors.ts'
import { hashSource } from '../src/core/build.ts'
import { obj, str, count, bool } from '../src/contracts/schema.ts'
import { starter } from '../src/shared/project.ts'
const root = isolated('codex-connection', { fresh: true })
const policy = policyFor('Personal', root)
const gateway = new Gateway(join(root, 'zero'), policy)
const db = new Registry(policy)
const connectors = new Connectors(db, gateway)
const noop = () => {}
const broker = new Broker(db, connectors, gateway, {
  changed: noop,
  approvals: noop,
  attention: noop,
  native: noop,
  storage: noop,
})
const p = db.add('Read word count', { provider: 'codex' }, 'studio')
const source = structuredClone(starter)
source.manifest.capabilities.optional = ['services.invoke']
const hash = hashSource(source)
db.publishDraft(p.id, { hash, source, js: '/*fixture*/' }, p.goal)
db.release(p.id, hash)
const caller = {
  appId: p.id,
  target: 'installed',
  windowId: 3,
  signal: AbortSignal.timeout(60000),
  focused: () => true,
  activated: () => true,
  hash,
  delta: noop,
}
const server = 'fixture_' + randomUUID().replaceAll('-', '')
const orig = childProcess.spawn
let processes = 0
childProcess.spawn = function (binary, args, opts) {
  assert.ok(binary.endsWith('codex.exe') && args[0] === 'app-server')
  const prefix = 'mcp_servers.' + server + '.'
  processes++
  return orig(
    binary,
    [
      ...args,
      '-c',
      prefix + 'command=' + JSON.stringify(process.execPath),
      '-c',
      prefix + 'args=' + JSON.stringify([resolve('tests/mcp-fixture.mjs')]),
    ],
    opts,
  )
}
syncBuiltinESMExports()
try {
  await inspectCodex(
    root,
    caller.signal,
    (all) => (gateway.connections = all.filter((t) => t.server === server)),
  )
  assert.equal(gateway.connections.length, 1, 'Codex did not export the synthetic tool')
  const tool = gateway.connections[0].public
  assert.equal(tool.tool, 'count_words')
  assert.equal(tool.server, 'codex.' + server)
  broker.services.map({
    title: 'Word count',
    description: 'Count the words in a sample sentence',
    type: 'service',
    server: tool.server,
    operation: tool.tool,
    input: obj({ text: str }),
    output: obj({ count, clean: bool }),
  })
  const [service] = await broker.invoke(caller, 'services.list')
  assert.equal(service.name, 'Word count')
  const exec = () =>
    broker.invoke(caller, 'services.invoke', { action: service.id, input: { text: 'one two three' } })
  const verify = async (choice) => {
    const req = exec()
    await new Promise((resolve) => setImmediate(resolve))
    const [a] = broker.approvals()
    assert.ok(a.detail.includes('one two three') && a.onceOnly && !a.yolo)
    assert.throws(() => broker.respond(a.id, 'allow'))
    broker.respond(a.id, choice)
    if (choice === 'deny') await assert.rejects(req, { code: 'DENIED' })
    else assert.equal((await req).count, 3)
    assert.deepEqual(db.all('grant', p.id), [])
  }
  await verify('deny')
  assert.equal(processes, 1)
  await verify('once')
  assert.equal(processes, 2)
  await verify('once')
  assert.equal(processes, 3)
  const current = gateway.connections[0].fingerprint
  gateway.connections[0].fingerprint = 'changed'
  await assert.rejects(exec(), { code: 'CHANGED' })
  assert.equal(processes, 3)
  gateway.connections[0].fingerprint = current
  db.setPolicy('codexTools', false)
  broker.reconcile()
  assert.ok(!connectors.tools.find((t) => t.server === tool.server))
  await assert.rejects(exec(), { code: 'CHANGED' })
  assert.equal(processes, 3)
  console.log(
    'PASS real Codex CLI discovery and tool calls. Local word count only. Denied, explicitly approved twice, changed binding and disabled by policy. No model turn.',
  )
} finally {
  childProcess.spawn = orig
  syncBuiltinESMExports()
  db.close()
}
