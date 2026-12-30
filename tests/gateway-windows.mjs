import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  renameSync,
  readdirSync,
  symlinkSync,
} from 'node:fs'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  ResourceUpdatedNotificationSchema,
  ToolListChangedNotificationSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { fixture, tool } from './gateway-support.ts'
import { uid, mac } from '../src/gateway/pipe.ts'

function call(exe, args, data) {
  return new Promise((ok, fail) => {
    const child = execFile(
      exe,
      args,
      { encoding: 'utf8', timeout: 15000, windowsHide: true },
      (e, out, err) => (e ? fail(Object.assign(e, { out, err })) : ok(out.trim())),
    )
    child.stdin.end(data ? JSON.stringify(data) : '')
  })
}
test('real Windows helper, authenticated pipe and MCP stdio share one scope and withdraw active sessions', async (t) => {
  const f = fixture(),
    { host, app } = f
  const mcp = new Client({ name: 'lab-acceptance', version: '1' }, { capabilities: {} })
  t.after(async () => {
    await mcp.close()
    f.close()
  })
  const cli = f.client('cli', ['summary', 'activity', 'save', 'notes']),
    r = f.client('mcp', ['summary', 'snapshot'])
  await host.provision(cli)
  await host.provision(r)
  await assert.rejects(call(host.exe, ['apps', '--client', uid()]))
  await assert.rejects(call(host.exe, ['apps', '--profile', 'work']))
  assert.equal(JSON.parse(await call(host.exe, ['apps', '--json']))[0].id, app)
  await call(host.exe, ['emit', app, 'activity', '--stdin', '--id', 'a1', '--json'], tool)
  await call(host.exe, ['invoke', 'observatory', 'save', '--stdin', '--json'], {
    label: 'Ø',
    note: '你好',
  })
  assert.equal(
    JSON.parse(await call(host.exe, ['query', app, 'notes', '--json'])).items[0].data.note,
    '你好',
  )
  const transport = new StdioClientTransport({
    command: host.exe,
    args: ['mcp', '--stdio', '--client', r.id],
    stderr: 'pipe',
  })
  await mcp.connect(transport, { timeout: 5000 })
  const list = await mcp.listTools()
  assert.equal(list.tools.length, 1)
  assert.equal(list.tools[0].annotations.readOnlyHint, true)
  const name = list.tools[0].name,
    progress = []
  const result = await mcp.callTool({ name, arguments: {} }, undefined, {
    onprogress: (n) => progress.push(n.progress),
  })
  assert.equal(result.structuredContent.count, 1)
  assert.deepEqual(progress, [0, 1])
  const resources = await mcp.listResources(),
    uri = resources.resources[0].uri
  assert.equal(JSON.parse((await mcp.readResource({ uri })).contents[0].text).failure, 1)
  let notified = false
  mcp.setNotificationHandler(ResourceUpdatedNotificationSchema, (e) => {
    if (e.params.uri === uri) notified = true
  })
  await mcp.subscribeResource({ uri })
  await call(host.exe, ['emit', app, 'activity', '--stdin', '--id', 'a2'], tool)
  await delay(350)
  assert.equal(notified, true)
  notified = false
  r.grants.find((g) => g.name === 'snapshot').repository = 'selected'
  const alternate = f.client('cli', ['activity'])
  alternate.repository = 'different'
  f.router.register(alternate)
  await f.router.call(alternate, { op: 'emit', app, name: 'activity', input: tool })
  await call(host.exe, ['invoke', app, 'save', '--stdin'], { label: 'unrelated', note: 'not observed' })
  await delay(360)
  assert.equal(notified, false)
  assert.equal(JSON.parse((await mcp.readResource({ uri })).contents[0].text).count, 0)
  alternate.repository = 'selected'
  await f.router.call(alternate, { op: 'emit', app, name: 'activity', input: tool })
  await delay(360)
  assert.equal(notified, true)
  assert.equal(JSON.parse((await mcp.readResource({ uri })).contents[0].text).count, 1)
  assert.equal((await mcp.callTool({ name: 'undeclared', arguments: {} })).isError, true)
  let renamed = false
  mcp.setNotificationHandler(ToolListChangedNotificationSchema, () => {
    renamed = true
  })
  f.install('New title', f.router.service(app).spec, app)
  f.router.sync()
  await delay(230)
  assert.equal(renamed, true)
  assert.equal((await mcp.listTools()).tools[0].name, name)
  const controller = new AbortController()
  r.grants[0].mode = 'ask'
  let cancelled = false
  f.router.review = async ({ signal }) =>
    new Promise((resolve) => {
      signal.addEventListener(
        'abort',
        () => {
          cancelled = true
          resolve('deny')
        },
        { once: true },
      )
      controller.abort()
    })
  await assert.rejects(
    mcp.callTool({ name, arguments: {} }, undefined, { signal: controller.signal, timeout: 3000 }),
  )
  await delay(270)
  assert.equal(cancelled, true)
  assert.equal(f.router.status().pending, 0)
  host.revoke(r.id)
  await delay(250)
  await assert.rejects(mcp.listTools())
  host.revoke(cli.id)
  await assert.rejects(call(host.exe, ['apps']))
})
test('HTTP loopback signature bound to instance, exact bytes and path. SSE replay, revocation and no browser origins', async (t) => {
  const f = fixture(),
    { http, host, app } = f
  t.after(f.close)
  const r = f.client('http', ['summary', 'activity', 'changed'])
  await host.provision(r)
  await http.open()
  const endpoint = JSON.parse(readFileSync(join(host.root, 'endpoint.json')))
  const url = 'http://127.0.0.1:' + endpoint.port
  function request(path, data, more = {}) {
    const method = data ? 'POST' : 'GET',
      body = data ? JSON.stringify(data) : undefined,
      time = String(Date.now()),
      nonce = uid()
    const digest = createHash('sha256')
      .update(body || '')
      .digest('hex')
    const sig = mac(
      host.keys.get(r.id),
      ['Personal', endpoint.instance, method, path, time, nonce, digest].join('|'),
    )
    return [
      url + path,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Lab ' + r.id + ':' + time + ':' + nonce + ':' + sig,
          ...more,
        },
        body,
        signal: AbortSignal.timeout(6000),
      },
    ]
  }
  // node fetch sends sec-fetch-mode like a browser. Use a raw non-browser client.
  const { request: send } = await import('node:http')
  const run = ([endpoint, options], sse = false) =>
    new Promise((ok, fail) => {
      const req = send(
        endpoint,
        {
          ...options,
          headers: { ...options.headers, 'Content-Length': Buffer.byteLength(options.body || '') },
        },
        (res) => {
          if (sse) return ok(res)
          let buf = ''
          res.on('data', (v) => (buf += v))
          res.on('end', () => ok({ code: res.statusCode, data: JSON.parse(buf) }))
        },
      )
      req.on('error', fail)
      req.end(options.body)
    })
  const args = request('/v1/apps')
  assert.equal((await run(args)).data[0].id, app)
  assert.equal((await run(args)).code, 403)
  assert.equal(
    (await run(request('/v1/apps', undefined, { Origin: 'https://example.invalid' }))).code,
    403,
  )
  assert.equal((await run(request('/v1/apps', undefined, { Host: 'example.invalid' }))).code, 403)
  assert.equal((await run(request('/v1/apps', undefined, { Authorization: 'Lab none' }))).code, 403)
  assert.equal((await run(request('/v1/openapi.json'))).data.openapi, '3.1.0')
  const path = '/v1/apps/' + app
  const api = JSON.parse(await call(host.exe, ['gateway', 'openapi', '--http', '--json']))
  assert.ok(api.paths[path + '/capabilities'])
  assert.ok(api.paths[path + '/batches/activity'])
  assert.ok(api.paths[path + '/subscriptions/changed'])
  assert.equal(api.paths[path + '/actions/save'], undefined)
  assert.equal((await run(request(path + '/events/activity', { ...tool, extra: true }))).code, 400)
  assert.equal((await run(request('/v1/request', { op: 'apps', input: {} }))).code, 400)
  assert.equal(
    (await run(request('/v1/request', { op: 'query', app, name: 'summary', meta: { id: 'stray' } })))
      .code,
    400,
  )
  assert.equal(
    (
      await run(
        request('/v1/request', {
          op: 'emit',
          app,
          name: 'activity',
          input: tool,
          batch: [{ input: tool }],
        }),
      )
    ).code,
    400,
  )
  assert.equal(
    (await run(request('/v1/request', { op: 'query', app, name: 'summary', repository: 'ignored' })))
      .code,
    400,
  )
  assert.equal((await run(request(path + '/events/activity', { test: 'x'.repeat(530000) }))).code, 413)
  assert.equal((await run(request(path + '/actions/save', { label: 'x', note: 'y' }))).code, 403)
  const stream = await run(request(path + '/subscriptions/changed', { cursor: 0 }), true)
  const delta = new Promise((ok) => stream.once('data', (d) => ok(d.toString())))
  assert.equal((await run(request(path + '/events/activity', tool))).code, 200)
  assert.match(await delta, /event: change/)
  assert.equal((await run(request(path + '/queries/summary', {}))).data.count, 1)
  assert.equal(JSON.parse(await call(host.exe, ['query', app, 'summary', '--http', '--json'])).count, 1)
  const closed = new Promise((ok) => stream.once('close', ok))
  host.revoke(r.id)
  await closed
  assert.equal(http.streams, 0)
  http.close()
  assert.equal(existsSync(join(host.root, 'endpoint.json')), false)
})
test('repository integration preserves existing hooks, minimizes sensitive input, recovers protected spool, stops collection', async (t) => {
  const f = fixture(),
    { app, links, host, router } = f
  t.after(f.close)
  const dir = join(f.base, 'Demo Å repo'),
    file = join(dir, '.codex', 'hooks.json')
  mkdirSync(join(dir, '.git'), { recursive: true })
  mkdirSync(join(dir, '.codex'))
  const original =
    '{\n "hooks": { "Stop": [{ "hooks": [{ "type":"command","command":"unrelated-observer" }] }] }\n}\n'
  writeFileSync(file, original)
  const alias = join(f.base, 'Redirected checkout')
  symlinkSync(dir, alias, 'junction')
  await assert.rejects(links.install(app, 'activity', alias), /without directory links/)
  assert.equal(readFileSync(file, 'utf8'), original)
  const r = await links.install(app, 'activity', dir)
  assert.equal(links.inspect(r), true)
  await host.probe(r)
  const args = ['hook', '--profile', 'personal', '--client', r.id]
  const payload = {
    cwd: dir,
    hook_event_name: 'PostToolUse',
    session_id: 'private-session',
    tool_name: 'Bash',
    tool_use_id: 'call-1',
    tool_input: { command: 'node --test # sensitive-command' },
    tool_response: 'private-output\nℹ tests 3\nℹ suites 0\nℹ pass 2\nℹ fail 1\nℹ cancelled 0\n',
    prompt: 'private-prompt',
    env: { X: 'user-key' },
  }
  assert.equal(await call(host.exe, args, payload), '')
  assert.equal(await call(host.exe, args, { ...payload, cwd: f.base, tool_use_id: 'blocked' }), '')
  mkdirSync(join(dir, 'nested', '.git'), { recursive: true })
  await call(host.exe, args, { ...payload, cwd: join(dir, 'nested'), tool_use_id: 'nested-checkout' })
  await call(host.exe, args, { ...payload, cwd: '.', tool_use_id: 'relative' })
  const page = router.owner(app, { op: 'query', name: 'events' })
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0].data.outcome, 'failure')
  assert.equal(page.items[0].data.failedTests, 1)
  assert.doesNotMatch(JSON.stringify(page), /private-|user-key|node --test|sensitive-/)
  host.stop()
  r.enabled = false
  host.refresh(r)
  await call(host.exe, args, { ...payload, tool_use_id: 'private-while-paused' })
  assert.equal(host.backlog(r.id).queued, 0)
  r.enabled = true
  host.refresh(r)
  const next = { ...payload, tool_use_id: 'call-2' }
  assert.equal(await call(host.exe, args, next), '')
  assert.equal(await call(host.exe, args, next), '')
  assert.equal(host.backlog(r.id).queued, 2)
  await host.start()
  for (let n = 0; n < 40 && host.backlog(r.id).queued; n++) await delay(100)
  assert.equal(host.backlog(r.id).queued, 0)
  assert.equal(router.owner(app, { op: 'query', name: 'summary' }).count, 2)
  assert.equal(router.metrics(app).duplicates, 1)
  await links.remove(r)
  assert.deepEqual(router.store.repositoryNames(app), { [r.repository]: 'Demo Å repo' })
  assert.equal(readFileSync(file, 'utf8'), original)
  assert.equal(await call(host.exe, args, { ...next, tool_use_id: 'call-3' }), '')
  assert.equal(router.owner(app, { op: 'query', name: 'summary' }).count, 2)
  router.store.clear(app, { repository: r.repository })
  assert.deepEqual(router.store.repositoryNames(app), {})
})

test('Node test summaries follow the runner flag in either option order, never script arguments', async (t) => {
  const f = fixture()
  t.after(f.close)
  const { host, links, app, router } = f
  const dir = join(f.base, 'Node tests')
  mkdirSync(join(dir, '.git'), { recursive: true })
  await host.start()
  const r = await links.install(app, 'activity', dir)
  const args = ['hook', '--profile', 'personal', '--client', r.id]
  const summary = 'ℹ tests 12\r\nℹ suites 0\r\nℹ pass 12\r\nℹ fail 0\r\nℹ cancelled 0\r\n'
  let count = 0
  async function observe(command, output = summary) {
    const observation = {
      cwd: dir,
      session_id: 'node-flags',
      tool_name: 'exec_command',
      tool_use_id: 'operation-' + ++count,
      hook_event_name: 'PostToolUse',
      tool_input: { command },
      tool_response: output,
    }
    assert.equal(await call(host.exe, args, observation), '')
    const result = router.owner(app, { op: 'query', name: 'events' })
    assert.equal(result.items.length, count)
    return result.items[0].data
  }
  for (const command of [
    'node --test --import tsx tests/gateway.test.ts',
    'node --import tsx --test tests/gateway.test.ts',
    'node.exe --no-warnings --import=tsx --test',
    String.raw`& 'C:\Program Files\nodejs\node.exe' -r "local helper" --test`,
  ]) {
    const data = await observe(command)
    assert.equal(data.category, 'Tests', command)
    assert.equal(data.outcome, 'success', command)
    assert.equal(data.tests, 12)
    assert.equal(data.failedTests, 0)
    assert.equal(data.evidence, 'Test summary')
    assert.equal(data.exitCode, undefined)
    assert.doesNotMatch(JSON.stringify(data), /tsx|gateway\.test|local helper/)
  }
  for (const command of [
    'node script.js --test',
    'node --import tsx -- --test',
    'node --test-reporter=tap script.js',
    'node -e "console.log(1)" --test',
    'node --import tsx; echo --test',
    'echo "node --test"',
  ]) {
    const data = await observe(command)
    assert.notEqual(data.category, 'Tests', command)
    assert.equal(data.outcome, 'unknown', command)
    assert.equal(data.tests, undefined)
  }
  const noSummary = await observe('node --import tsx --test', 'not enough evidence')
  assert.equal(noSummary.category, 'Tests')
  assert.equal(noSummary.outcome, 'unknown')
  await links.remove(r)
})

test('a renamed checkout needs its original entry, keeps history and preserves other hooks during repairs', async (t) => {
  const f = fixture(),
    { app, links, host } = f
  t.after(f.close)
  const dir = join(f.base, 'old'),
    moved = join(f.base, 'new name Å'),
    other = join(f.base, 'unrelated')
  for (const root of [dir, other]) mkdirSync(join(root, '.git'), { recursive: true })
  const r = await links.install(app, 'activity', dir)
  const id = r.repository
  assert.throws(() => links.relocate(r, other))
  renameSync(dir, moved)
  assert.equal(links.inspect(r), false)
  assert.throws(() => links.relocate(r, other))
  assert(!existsSync(join(other, '.codex')))
  links.relocate(r, moved)
  assert.equal(r.repository, id)
  assert.equal(r.label, 'new name Å')
  assert(links.inspect(r))
  const path = join(moved, '.codex', 'hooks.json'),
    unrelated = { hooks: [{ type: 'command', command: 'existing-local-hook' }] }
  for (let i = 0; i < 6; i++) {
    const changed = JSON.parse(readFileSync(path, 'utf8'))
    changed.hooks.Stop = [unrelated]
    writeFileSync(path, JSON.stringify(changed))
    await links.patch(r)
    assert(links.inspect(r))
  }
  const cfg = JSON.parse(readFileSync(path, 'utf8')),
    item = cfg.hooks.Stop[1].hooks[0]
  cfg.hooks.Stop[1].hooks[0] = Object.fromEntries(Object.entries(item).reverse())
  writeFileSync(path, JSON.stringify(cfg))
  assert(links.inspect(r))
  await links.remove(r)
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { hooks: { Stop: [unrelated] } })
  assert(readdirSync(join(host.root, 'backups')).length <= 4)
})
test('simultaneous live Windows pipes and HTTP listeners keep identical app names isolated', async (t) => {
  const p = fixture(),
    w = fixture(
      'Work',
      JSON.stringify({
        background: true,
        gateway: {
          clients: ['cli', 'http'],
          http: true,
          capabilities: ['activity', 'events'],
          collection: true,
        },
      }),
    )
  t.after(p.close)
  t.after(w.close)
  const activate = async (f, profile) => {
    const a = f.client('cli', ['activity', 'events']),
      b = f.client('http', ['events'])
    await f.host.provision(a)
    await f.host.provision(b)
    await f.http.open()
    const run = (args, input) =>
      call(f.host.exe, ['--profile', profile, '--json', ...args], input).then(JSON.parse)
    return { a, run }
  }
  const [a, b] = await Promise.all([activate(p, 'Personal'), activate(w, 'Work')])
  assert.notEqual(p.host.name, w.host.name)
  assert.notEqual(p.http.port, w.http.port)
  await Promise.all([
    a.run(['emit', p.app, 'activity', '--stdin'], { ...tool, session: 'p' }),
    b.run(['emit', w.app, 'activity', '--stdin'], { ...tool, session: 'w' }),
  ])
  for (const via of [[], ['--http']]) {
    const query = ['query', 'observatory', 'events', ...via]
    assert.deepEqual(
      (await a.run(query)).items.map((v) => v.data.session),
      ['p'],
    )
    assert.deepEqual(
      (await b.run(query)).items.map((v) => v.data.session),
      ['w'],
    )
  }
  await assert.rejects(a.run(['query', w.app, 'events']))
  await assert.rejects(b.run(['query', p.app, 'events']))
  await assert.rejects(b.run(['apps', '--client', a.a.id]))
  await assert.rejects(a.run(['apps', '--client', b.a.id]))
  await assert.rejects(call(w.host.exe, ['apps', '--profile', 'Personal']))
  await assert.rejects(w.host.provision(w.client('mcp', ['events'])))
})

import { hookPath } from '../src/gateway/hooks.ts'
test('preview adapters consume narrowed Windows fixture events and restore unrelated configuration', async (t) => {
  const f = fixture(),
    { app, links, host, router } = f
  t.after(f.close)
  for (const [agent, example, outcome, category] of [
    [
      'Claude Code',
      {
        hook_event_name: 'PostToolUseFailure',
        tool_name: 'Bash',
        tool_input: { command: 'pytest' },
        error: 'private text',
        tool_use_id: 'example',
        session_id: 'private',
      },
      'failure',
      'Tests',
    ],
    [
      'Copilot',
      {
        hook_event_name: 'PostToolUse',
        tool_name: 'powershell',
        tool_input: { command: 'dotnet build' },
        tool_result: { result_type: 'success', text_result_for_llm: 'private text' },
        session_id: 'private',
      },
      'success',
      'Build',
    ],
    [
      'Antigravity',
      {
        hookEventName: 'PostToolUse',
        toolCall: { id: 'private', name: 'run_command', args: { CommandLine: 'node --test' } },
        conversationId: 'private',
        rootConversationId: 'private',
        result: 'private output',
        error: '',
      },
      'success',
      'Tests',
    ],
  ]) {
    const dir = join(f.base, agent + ' Δ'),
      file = join(dir, hookPath[agent])
    mkdirSync(join(dir, '.git'), { recursive: true })
    mkdirSync(join(file, '..'), { recursive: true })
    const original = agent === 'Antigravity' ? '{"existing":{"Stop":[]}}' : '{ "hooks": { "Stop": [] } }'
    writeFileSync(file, original)
    const r = await links.install(app, 'activity', dir, false, agent)
    assert(links.inspect(r))
    const cfg = JSON.parse(readFileSync(file, 'utf8'))
    const groups = (agent === 'Antigravity' ? cfg['artifacts-lab-' + r.id] : cfg.hooks).PostToolUse
    const hook = agent === 'Copilot' ? groups[0] : groups[0].hooks[0]
    const data = { ...example, cwd: dir, prompt: 'private input' }
    let output
    if (agent === 'Claude Code') {
      assert.equal(hook.shell, 'powershell')
      output = await call('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command', hook.command], data)
    } else if (agent === 'Antigravity') {
      const [, program, args] = /^"([^"]+)" (.*)$/.exec(hook.command)
      output = await call(program, args.split(' '), data)
    } else output = await call(hook.exec, hook.args, data)
    assert.equal(output, agent === 'Antigravity' ? '{}' : '')
    const event = router.owner(app, { op: 'query', name: 'events' }).items[0]
    assert.equal(event.repository, r.repository)
    assert.equal(event.data.agent, agent)
    assert.equal(event.data.category, category)
    assert.equal(event.data.outcome, outcome)
    assert.doesNotMatch(JSON.stringify(event), /private|command|dotnet|pytest|node --test/i)
    await links.remove(r)
    assert.equal(readFileSync(file, 'utf8'), original)
  }
})
