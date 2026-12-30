// Controlled CLI boundary, using the shipped SDK's own stdio protocol.
const assert = require('node:assert/strict')
const processes = require('node:child_process')
const { join } = require('node:path')
const { readFileSync, appendFileSync, realpathSync } = require('node:fs')
if (require.main !== module) {
  const root = process.env.USERPROFILE
  for (const op of ['spawn', 'execFile']) {
    const launch = processes[op]
    processes[op] = function (file, args, options, ...rest) {
      assert.equal(file, realpathSync.native(join(root, 'cli', 'copilot.exe')))
      const { env } = options
      assert.equal(env.COPILOT_HOME, join(root, '.copilot'))
      assert.notEqual(env.USERPROFILE, root)
      assert.ok(env.GH_CONFIG_DIR.endsWith('empty-gh'))
      assert.ok(!env.GH_TOKEN && !env.GITHUB_TOKEN && !env.OPENAI_API_KEY && !env.COPILOT_GITHUB_TOKEN)
      assert.ok(!options.shell)
      if (op === 'spawn') {
        assert.ok(args.includes('--disable-builtin-mcps') && args.includes('--no-custom-instructions'))
        assert.ok(!env.COPILOT_DISABLE_KEYTAR)
      }
      appendFileSync(join(root, 'invocations'), op + '\n')
      return launch(process.execPath, [__filename, root, ...args], options, ...rest)
    }
  }
  require('node:module').syncBuiltinESMExports()
} else if (process.argv.includes('--version')) console.log('1.0.130-test')
else {
  const root = process.argv[2]
  const mode = readFileSync(join(root, 'state'), 'utf8').trim()
  const send = (msg) => {
    const data = JSON.stringify({ jsonrpc: '2.0', ...msg })
    process.stdout.write('Content-Length: ' + Buffer.byteLength(data) + '\r\n\r\n' + data)
  }
  let session
  function handle({ method, id, params }) {
    if (id === undefined) return
    appendFileSync(join(root, 'invocations'), method + '\n')
    let result = {}
    if (method === 'connect' || method === 'ping') result = { protocolVersion: 4 }
    if (method === 'auth.getStatus')
      result = {
        isAuthenticated: mode !== 'logged-out',
        login: mode === 'switched' ? 'someone-else' : 'octo-dev',
        host: 'https://github.com',
        authType: mode === 'fallback' ? 'gh' : 'user',
      }
    if (method === 'models.list')
      result = {
        models:
          mode === 'restricted'
            ? []
            : [
                {
                  id: 'fixture-gpt',
                  name: 'Fixture GPT',
                  provider: { kind: 'copilot' },
                  policy: { state: 'enabled' },
                },
                { id: 'fixture-second', name: 'Fixture second', provider: { kind: 'copilot' } },
                {
                  id: 'private',
                  name: 'Private',
                  provider: { kind: 'copilot' },
                  policy: { state: 'disabled' },
                },
                {
                  id: 'unrelated',
                  name: 'Unrelated',
                  provider: { kind: 'openai' },
                  policy: { state: 'enabled' },
                },
              ],
      }
    if (method === 'account.getQuota')
      result = {
        quotaSnapshots:
          mode === 'unknown'
            ? {}
            : {
                premium_interactions: {
                  isUnlimitedEntitlement: false,
                  remainingPercentage: mode === 'exhausted' ? 0 : 80,
                  usedRequests: mode === 'exhausted' ? 300 : 60,
                  entitlementRequests: 300,
                  overageAllowedWithExhaustedQuota: mode === 'plan',
                },
              },
      }
    if (method === 'session.create') {
      assert.equal(mode, 'generate', 'Connection checks must never create sessions')
      assert.equal(params.model, 'fixture-second')
      assert.equal(params.events.streaming, true)
      session = params.sessionId || 'test-session'
      result = { sessionId: session }
    }
    if (method === 'session.sendAndWait') {
      assert.equal(mode, 'generate')
      assert.ok(session && session === params.sessionId)
      assert.match(params.prompt, /Sketch a notebook while offline/)
      const response =
        'Here is a **local notebook**.\n<<<manifest.json>>>\n' +
        JSON.stringify({
          name: 'Mini notebook',
          sdkVersion: 2,
          checks: ['h1', 'textarea'],
          capabilities: { required: [], optional: [] },
        }) +
        '\n<<<app.tsx>>>\nfunction App(){return <main><h1>My notebook</h1><textarea aria-label="Note"/></main>}\n<<<styles.css>>>\nmain{padding:24px}\n<<<end>>>'
      const event = (type, data) => {
        const evt = {
          id: require('node:crypto').randomUUID(),
          timestamp: new Date().toISOString(),
          type,
          data,
        }
        send({ method: 'session.event', params: { sessionId: session, event: evt } })
        return evt
      }
      event('assistant.message_delta', { messageId: 'synthetic', deltaContent: response.slice(0, 29) })
      setTimeout(() => {
        event('assistant.message_delta', { messageId: 'synthetic', deltaContent: response.slice(29) })
        const message = event('assistant.message', { messageId: 'synthetic', content: response })
        const completionEventId = event('session.idle', {}).id
        send({ id, result: { response: message, completionEventId } })
      }, 550)
      return
    }
    if (mode === 'slow' && method === 'auth.getStatus') setTimeout(() => send({ id, result }), 650)
    else send({ id, result })
    if (method === 'runtime.shutdown') process.stdin.unref()
  }
  let pending = Buffer.alloc(0)
  process.stdin.on('data', (d) => {
    pending = Buffer.concat([pending, d])
    for (;;) {
      const offset = pending.indexOf('\r\n\r\n')
      if (offset < 0) return
      const length = Number(
        pending
          .subarray(0, offset)
          .toString()
          .match(/Content-Length:\s*(\d+)/i)[1],
      )
      const end = offset + 4 + length
      if (pending.length < end) return
      handle(JSON.parse(pending.subarray(offset + 4, end).toString()))
      pending = pending.subarray(end)
    }
  })
}
