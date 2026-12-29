import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { desktopPc } from './pc-fixture.mjs'
import { sourceSchema } from '../src/core/build.ts'
import { executableDigest, resolveProgram } from '../src/core/pc-process.ts'
import { policyFor } from '../src/core/policy.ts'
const name = 'system.info'
const operation = {
  id: 'info',
  purpose: 'Read the Windows version',
  runtime: 'powershell',
  access: 'read',
  file: 'info.ps1',
  background: true,
}
const capability = {
  kind: 'action',
  handler: 'pc',
  name,
  version: 1,
  sensitivity: 'sensitive',
  operation: 'info',
  title: 'Windows version',
  description: 'Read the Windows version from this PC.',
  resultSchema: {
    type: 'object',
    properties: { windows: { type: 'integer' } },
    additionalProperties: false,
    required: ['windows'],
  },
}
const source = {
  manifest: {
    name: 'Version check',
    sdkVersion: 2,
    capabilities: { required: ['pc.execute', 'pc.run'] },
    pc: { operations: [operation] },
    background: true,
    gateway: { version: 1, background: true, capabilities: [capability] },
  },
  tsx: 'function App(){return <h1>Version</h1>}',
  css: '',
  native: {
    'info.ps1':
      'Write-Output "Only the owner can see this log"; Write-LabResult @{windows=[System.Environment]::OSVersion.Version.Major}',
  },
}
const expectCode = (code) => (error) => {
  assert.equal(error.code, code, error.message)
  return true
}
test('PC service rejects undeclared, elevated, argument-taking, generic and query handlers', () => {
  for (const patch of [
    { kind: 'query' },
    { sensitivity: 'private' },
    { operation: 'other' },
    { inputSchema: { type: 'object', additionalProperties: false, properties: {} } },
    { resultSchema: undefined },
    { handler: 'run' },
  ]) {
    const m = structuredClone(source)
    Object.assign(m.manifest.gateway.capabilities[0], patch)
    assert.throws(() => sourceSchema.parse(m))
  }
  for (const change of [
    { elevated: true },
    { access: 'remove' },
    { access: 'change' },
    { background: false },
    {
      inputSchema: {
        type: 'object',
        properties: { file: { type: 'string' } },
        required: ['file'],
        additionalProperties: false,
      },
    },
  ]) {
    const m = structuredClone(source)
    Object.assign(m.manifest.pc.operations[0], change)
    assert.throws(() => sourceSchema.parse(m))
  }
  assert.throws(() =>
    sourceSchema.parse({ ...source, native: { ...source.native, '../escape.ps1': 'stop' } }),
  )
  assert.throws(() =>
    sourceSchema.parse({ ...source, native: { ...source.native, 'LabStart.ps1': 'stop' } }),
  )
})
test('real PC action requires both client scope and its own Windows approval. Revoke and rebuild withdraw access', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const app = f.install(source),
    r = f.broker.gateway.router
  r.settings.enabled = true
  const client = () => ({
    id: randomUUID(),
    label: 'Test client',
    type: 'cli',
    grants: [r.grant(app, name)],
    enabled: true,
    created: Date.now(),
  })
  const a = client(),
    b = client(),
    q = { op: 'invoke', app, name }
  r.register(a)
  r.register(b)
  await assert.rejects(r.call(client(), q), expectCode('DENIED'))
  await assert.rejects(r.call(a, { ...q, input: { script: 'extra' } }))
  assert.equal(f.broker.approvals().length, 0)
  const trial = () => f.broker.gateway.trial(app, { op: 'invoke', name, input: {} })
  assert.equal((await trial()).executed, false)
  assert.throws(() => f.broker.gateway.trial(app, { op: 'invoke', name, input: { command: 'extra' } }))
  assert.throws(() => f.broker.gateway.trial(app, q, true), expectCode('DENIED'))
  assert.equal(f.broker.approvals().length, 0)
  assert.equal(r.list(a).length, 1)
  f.broker.pcAccess(app, false)
  assert.equal(r.list(a).length, 0)
  await assert.rejects(r.call(a, q))
  f.broker.pcAccess(app, true)
  const local = await f.run(f.view(app), 'info', {}, 'allow')
  assert.ok(local.stdout.includes('Only the owner'))
  const first = r.call(a, q)
  const approval = await f.review(first, 'allow')
  assert.equal(approval.yolo, false)
  assert.ok(approval.pc.external.includes(a.id.slice(0, 8)))
  assert.deepEqual(await first, { windows: local.data.windows })
  assert.deepEqual(await r.call(a, q), local.data)
  const second = r.call(b, q)
  const pending = await f.review(second, 'hold')
  assert.notEqual(pending.action, approval.action)
  r.revoke(b.id)
  await assert.rejects(second)
  assert.ok(f.db.all('grant', app).some((g) => g.pc?.client?.registration === a.id))
  assert.equal(f.broker.approvals().length, 0)
  f.install({ ...source, native: { 'info.ps1': source.native['info.ps1'] + '\n# revised' } }, app)
  await assert.rejects(r.call(a, q))
  const next = f.view(app).request('pc.execute', { operation: 'info' })
  await f.review(next, 'deny')
  await assert.rejects(next, expectCode('DENIED'))
  assert.ok(!JSON.stringify(f.db.pcAudit()).includes('Only the owner'))
})
test('personal native grants do not travel to another app, preview or Work. Per-build Work program allowlist', async (t) => {
  const p = desktopPc(),
    w = desktopPc('Work')
  t.after(p.close)
  t.after(w.close)
  const a = p.install(source),
    b = p.install(source)
  await p.run(p.view(a), 'info', {}, 'allow')
  const request = p.view(b).request('pc.execute', { operation: 'info' })
  await p.review(request, 'deny')
  await assert.rejects(request, expectCode('DENIED'))
  const preview = p.view(a, 'preview')
  const fake = await preview.request('pc.execute', { operation: 'info' })
  assert.equal(fake.simulated, true)
  const app = w.install(source),
    v = w.view(app)
  await assert.rejects(v.request('pc.execute', { operation: 'info' }), expectCode('POLICY'))
  const program = await resolveProgram('powershell'),
    digest = await executableDigest(program, AbortSignal.timeout(6000))
  const allow = {
    app,
    hash: v.caller.hash,
    operations: ['info'],
    runtimes: ['powershell'],
    executables: [digest],
  }
  function policy(change = {}) {
    const next = policyFor(
      'Work',
      w.root,
      JSON.stringify({ pc: { enabled: true, applications: [allow], ...change } }),
    )
    assert.equal(next.managed, true)
    Object.assign(w.policy, next)
  }
  policy({ locations: ['C:\\Allowed'] })
  await assert.rejects(v.request('pc.execute', { operation: 'info' }), expectCode('POLICY'))
  policy({ applications: [{ ...allow, executables: ['1'.repeat(64)] }] })
  await assert.rejects(v.request('pc.execute', { operation: 'info' }), expectCode('POLICY'))
  policy()
  await assert.rejects(
    v.request('pc.run', {
      runtime: 'powershell',
      purpose: 'Test',
      access: 'read',
      script: 'Write-LabResult 1',
    }),
    expectCode('POLICY'),
  )
  const read = v.request('pc.execute', { operation: 'info' })
  assert.equal((await w.review(read, 'allow')).yolo, false)
  assert.ok((await read).data.windows)
  policy({ enabled: false })
  await assert.rejects(v.request('pc.execute', { operation: 'info' }), expectCode('POLICY'))
})

test('native runtimes receive Unicode data without evaluation or inherited credentials', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const v = f.view(f.install(source))
  const msg = 'Ångström 🌿 $HOME $(1+5) "%data%" & | \\ ends\\'
  const named = { purpose: 'Read a fixed value', access: 'read', parameters: { msg } }
  const old = process.env.LAB_FAKE_SECRET
  process.env.LAB_FAKE_SECRET = 'private'
  t.after(() => {
    if (old === undefined) delete process.env.LAB_FAKE_SECRET
    else process.env.LAB_FAKE_SECRET = old
  })
  const frames = []
  v.caller.delta = (_k, data) => frames.push(JSON.parse(data))
  for (const runtime of ['powershell', 'pwsh', 'node', 'python', 'executable']) {
    if (
      !['powershell', 'executable'].includes(runtime) &&
      !(await resolveProgram(runtime).catch(() => undefined))
    ) {
      t.diagnostic(runtime + ' is absent')
      continue
    }
    const code =
      runtime === 'executable'
        ? {
            executable: process.execPath,
            args: [
              '-e',
              'console.log(JSON.stringify({msg:process.argv[1],safe:!process.env.LAB_FAKE_SECRET}))',
              msg,
            ],
          }
        : {
            script:
              runtime === 'node'
                ? 'const x=JSON.parse(require("fs").readFileSync(0,"utf8"));console.error("note");console.log(JSON.stringify({msg:x.msg,safe:!process.env.LAB_FAKE_SECRET}));process.exitCode=9'
                : runtime === 'python'
                  ? 'import json,sys,os\nprint(json.dumps({"msg":json.load(sys.stdin)["msg"],"safe":"LAB_FAKE_SECRET" not in os.environ}))'
                  : 'Write-LabProgress 50 "Working" 10; Write-LabResult @{msg=$LabInput.msg; safe=($null -eq $env:LAB_FAKE_SECRET)}',
          }
    const p = v.request('pc.run', { ...named, ...code, runtime, workingDirectory: f.root })
    const review = await f.review(p)
    assert.ok(review.pc.command.length > 1)
    assert.equal(review.pc.directory, f.root)
    const result = await p
    assert.equal(result.exitCode, runtime === 'node' ? 9 : 0)
    assert.deepEqual(result.data, { msg, safe: true })
    t.diagnostic(runtime + ' ' + result.elapsedMs + ' ms')
  }
  assert.ok(frames.some((x) => x.type === 'started' && x.pid))
  assert.ok(frames.some((x) => x.type === 'progress' && x.percent === 50))
  assert.ok(frames.some((x) => x.type === 'stdout' && x.text))
  assert.ok(frames.some((x) => x.type === 'stderr' && x.text.includes('note')))
  await assert.rejects(
    v.request('pc.run', {
      ...named,
      runtime: 'node',
      script: 'console.log(1)',
      parameters: { password: 'dummy' },
    }),
  )
  assert.equal(f.broker.approvals().length, 0)
})
test('stop closes a native process tree, time and output are bounded, genuine preview and YOLO stay separate', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const id = f.install(source),
    v = f.view(id),
    pv = f.view(id, 'preview')
  const input = (script) => ({ runtime: 'node', purpose: 'Test operation', access: 'read', script })
  f.broker.reviewNative(pv.caller, true)
  const live = pv.request('pc.run', input('console.log(31)'))
  const a = await f.review(live, 'hold')
  assert.ok(a.onceOnly && a.preview)
  assert.throws(() => f.broker.respond(a.id, 'allow'))
  f.broker.respond(a.id, 'once')
  assert.equal((await live).data, 31)
  const p = v.request('pc.run', input('console.log(31)'))
  assert.ok((await f.review(p, 'yolo')).yolo)
  await p
  assert.equal((await v.request('pc.run', input('console.log(32)'))).data, 32)
  const destructive = v.request('pc.run', { ...input('console.log(33)'), access: 'remove' })
  const once = await f.review(destructive, 'deny')
  assert.ok(once.onceOnly && !once.yolo)
  await assert.rejects(destructive)
  const elevated = v.request('pc.run', { ...input('console.log(34)'), elevated: true })
  assert.ok((await f.review(elevated, 'deny')).onceOnly)
  await assert.rejects(elevated)
  await assert.rejects(
    v.request('pc.run', input('setTimeout(()=>{},6000)'), 1200),
    expectCode('TIMEOUT'),
  )
  await assert.rejects(
    v.request('pc.run', input('process.stdout.write("B".repeat(17*1024*1024))')),
    expectCode('LIMIT'),
  )
  let child
  v.caller.delta = (_k, frame) => {
    const f = JSON.parse(frame)
    if (f.type === 'stdout') child = Number(f.text.trim())
  }
  const pidFile = join(f.root, 'child-test.txt')
  const task = v.request(
    'pc.run',
    input(
      'const p=require("child_process").spawn(process.execPath,["-e",' +
        JSON.stringify(
          'setTimeout(()=>require("fs").writeFileSync(' + JSON.stringify(pidFile) + ',"child"),3000)',
        ) +
        '],{windowsHide:true,stdio:"ignore"});console.log(p.pid);setTimeout(()=>{},6000)',
    ),
  )
  for (let i = 0; i < 500 && !child; i++) await delay(15)
  assert.ok(child > 0)
  const running = f.broker.operations().find((o) => o.appId === id)
  assert.ok(running)
  f.broker.stopOperation(running.id)
  await assert.rejects(task, expectCode('CANCELLED'))
  for (let i = 0; i < 100; i++) {
    try {
      process.kill(child, 0)
    } catch {
      break
    }
    await delay(25)
  }
  assert.throws(() => process.kill(child, 0))
  assert.equal(existsSync(pidFile), false)
  assert.equal(f.broker.operations().length, 0)
  v.abort.abort()
  assert.equal(f.broker.pcYolo().length, 0)
})
test('PC approvals have exact inputs, revoke cancels active work and blocking never resets trust in other apps', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const id = f.install(source),
    other = f.install(source),
    v = f.view(id),
    sibling = f.view(other)
  const read = { operation: 'info', parameters: { paths: [f.root] } }
  const saved = v.request('pc.execute', read)
  await f.review(saved, 'allow')
  await saved
  const g = f.db.all('grant', id).find((x) => x.pc)
  assert.equal(g.pc.scope, 'One selected location')
  assert.ok(!JSON.stringify(g).includes(JSON.stringify(f.root).slice(1, -1)))
  assert.equal((await v.request('pc.execute', read)).exitCode, 0)
  const change = v.request('pc.execute', {
    operation: 'info',
    parameters: { paths: [join(f.root, 'Elsewhere')] },
  })
  await f.review(change, 'deny')
  await assert.rejects(change, expectCode('DENIED'))
  f.broker.temporaryGrant(v.caller, true, true)
  f.broker.temporaryGrant(sibling.caller, true, true)
  f.broker.revoke(g.id)
  assert.deepEqual(f.broker.pcYolo(), [other])
  const input = {
    runtime: 'node',
    purpose: 'Wait for cancellation',
    access: 'read',
    script: 'console.log("ready");setTimeout(()=>{},9500)',
  }
  const task = v.request('pc.run', input, 12000)
  await f.review(task, 'allow')
  for (let i = 0; i < 200 && !f.broker.operations().length; i++) await delay(15)
  assert.ok(f.broker.operations().length)
  f.broker.revoke(f.db.all('grant', id).find((x) => x.pc).id)
  await assert.rejects(task, expectCode('DENIED'))
  const pending = v.request('pc.execute', read)
  await f.review(pending, 'hold')
  f.broker.temporaryGrant(v.caller, true, true)
  f.broker.pcAccess(id, false)
  await assert.rejects(pending, expectCode('DENIED'))
  assert.equal(f.broker.approvals().length, 0)
  assert.equal(f.db.require('project', id).pcDisabled, true)
  assert.deepEqual(f.broker.pcYolo(), [other])
  assert.throws(() => f.broker.temporaryGrant(v.caller, true, true))
  await assert.rejects(v.request('pc.execute', read), expectCode('DENIED'))
  assert.equal((await sibling.request('pc.execute', read)).exitCode, 0)
  f.broker.pcAccess(id, true)
  const again = v.request('pc.execute', read)
  await f.review(again, 'allow')
  await again
  f.broker.pcAccess(id, false)
  assert.ok(!f.db.all('grant', id).some((g) => g.pc))
  assert.ok(!f.broker.pcYolo().includes(id))
})
