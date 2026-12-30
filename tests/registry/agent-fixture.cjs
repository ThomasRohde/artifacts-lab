// Test-only subprocess at the stdio boundary. No provider, sign-in or network.
const assert = require('node:assert/strict')
const processes = require('node:child_process')
const path = 'C:\\work-test-fixture\\codex.exe'
if (require.main !== module) {
  for (const op of ['spawn', 'execFile']) {
    const launch = processes[op]
    processes[op] = function (file, args, options, ...rest) {
      if (file !== path) throw Error('Unexpected external program in Work fixture')
      assert.ok(options.env.CODEX_HOME.endsWith('CodexAccount\\.codex'))
      assert.ok(!options.env.OPENAI_API_KEY && !options.env.ARTIFACTS_LAB_WORK_KEYS)
      if (op === 'spawn') {
        assert.ok(args.includes('cli_auth_credentials_store="keyring"'))
        assert.ok(args.includes('chatgpt'))
        assert.ok(args.includes('forced_chatgpt_workspace_id="11111111-2222-4333-8444-555555555555"'))
      }
      return launch(process.execPath, [__filename, ...args], options, ...rest)
    }
  }
  require('node:module').syncBuiltinESMExports()
} else if (process.argv.includes('--version')) console.log('0.180.0-test')
else {
  const send = (message) => process.stdout.write(JSON.stringify(message) + '\n')
  const notify = (method, params) => send({ method, params: { threadId: 'fixture', ...params } })
  const reply = (id, result) => send({ id, result })
  require('node:readline')
    .createInterface({ input: process.stdin })
    .on('line', (line) => {
      const { id, method, params } = JSON.parse(line)
      if (method === 'initialized') return
      if (method === 'initialize') return reply(id, {})
      if (method === 'account/read')
        return reply(id, {
          account: {
            type: 'chatgpt',
            planType: 'business',
            workspaceName: 'Fixture',
            email: 'synthetic@example.invalid',
          },
          userId: 'fixture',
        })
      if (method === 'mcpServerStatus/list') return reply(id, { data: [] })
      if (method === 'model/list')
        return reply(id, {
          data: ['fixture-model', 'denied-model'].map((model) => ({
            model,
            displayName: model,
            inputModalities: ['text'],
            supportedReasoningEfforts: [],
          })),
        })
      if (method === 'thread/start') {
        assert.equal(params.model, 'fixture-model')
        assert.equal(params.approvalPolicy, 'never')
        return reply(id, {
          model: params.model,
          modelProvider: 'openai',
          thread: { id: 'fixture' },
          sandbox: { type: 'readOnly', networkAccess: false },
        })
      }
      if (method !== 'turn/start') throw Error('Unexpected fixture request')
      const edit = params.input[0].text.includes('Show lap totals instead')
      const turn = { id: 'fixture-turn' }
      reply(id, { turn })
      notify('turn/started', { turn })
      const message =
        'I built a **local counter** using a test response.\n<<<manifest.json>>>\n' +
        JSON.stringify({
          name: 'Lap book',
          sdkVersion: 2,
          checks: ['h1', 'button'],
          capabilities: { required: [], optional: [] },
        }) +
        '\n<<<app.tsx>>>\nfunction App(){const [n,set]=useState(0);useEffect(()=>{lab.data.get<number>("count").then(x=>set(x??0))},[]);return <main><h1>' +
        (edit ? 'Lap totals' : 'Local counter') +
        '</h1><button onClick={async()=>{await lab.data.set("count",n+1);set(n+1)}}>Count {n}</button></main>}\n<<<styles.css>>>\nmain{padding:42px}h1{font-size:32px}button{padding:16px}\n<<<end>>>'
      notify('item/agentMessage/delta', { delta: message.slice(0, 49) })
      setTimeout(() => {
        notify('item/agentMessage/delta', { delta: message.slice(49) })
        notify('item/completed', { item: { type: 'agentMessage', text: message } })
        notify('turn/completed', { turn: { ...turn, status: 'completed' } })
      }, 1400)
    })
}
