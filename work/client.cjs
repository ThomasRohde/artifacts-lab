// Standalone Work client. Uses only Node built-ins. Never run npm from a hook.
const { connect } = require('node:net')
const { createHash, randomBytes, createHmac, timingSafeEqual } = require('node:crypto')
const { readFileSync, realpathSync } = require('node:fs')
const { join, resolve, relative, isAbsolute } = require('node:path')
const { createInterface } = require('node:readline')
const digest = (x) => createHash('sha256').update(x).digest('hex')
const commands = [
  'gateway',
  'apps',
  'capabilities',
  'query',
  'resource',
  'invoke',
  'emit',
  'subscribe',
  'mcp',
  'hook',
]
function category(cmd) {
  const s = String(cmd || '').slice(0, 4096)
  const flags =
    s
      .match(/\bnode(?:\.exe)?\s+([^&|;\r\n]+)/i)?.[1]
      ?.trim()
      .split(/\s+/) || []
  for (let i = 0; i < flags.length; i++) {
    const a = flags[i]
    if (a === '--test') return 'Tests'
    if (!a.startsWith('-') || a === '--') break
    if (
      [
        '--import',
        '-r',
        '--require',
        '--loader',
        '--experimental-loader',
        '--conditions',
        '--env-file',
      ].includes(a)
    )
      i++
  }
  if (/\b(?:npm(?:\.cmd)?\s+(?:run\s+)?test|dotnet test|pytest|cargo test|vitest|go test)\b/i.test(s))
    return 'Tests'
  if (/\b(?:npm(?:\.cmd)?\s+run\s+build|dotnet build|cargo build|go build|msbuild)\b/i.test(s))
    return 'Build'
  if (/\b(?:get-content|cat|head|tail)\s/i.test(s)) return 'Read'
  if (/\b(?:get-childitem|ls|dir|rg|find|git status|select-string)\b/i.test(s)) return 'Inspect'
  return 'Command'
}
function observe(x, dir) {
  const phase = x.hook_event_name
  const rel = relative(realpathSync(dir), realpathSync(x.cwd || process.cwd()))
  if (isAbsolute(rel) || rel === '..' || rel.startsWith('../') || rel.startsWith('..\\')) throw Error()
  const input = { agent: 'Codex', phase }
  if (
    !/^(?:SessionStart|SessionEnd|UserPromptSubmit|PreToolUse|PostToolUse|PermissionRequest|SubagentStart|SubagentStop|Stop|Interrupt|PreCompact|PostCompact|PreModelRequest|PostModelRequest)$/.test(
      phase,
    )
  )
    throw Error()
  for (const [k, v] of Object.entries({
    session: x.session_id,
    turn: x.turn_id,
    operation: x.tool_use_id || x.call_id,
    parent: x.parent_session_id,
  })) {
    if (typeof v === 'string' && v) input[k] = digest(v).slice(0, 32)
  }
  const tool = String(x.tool_name || '')
  if (tool) {
    input.tool = /^(?:shell|shell_command|exec_command|Bash|powershell|local_shell)$/i.test(tool)
      ? 'Shell'
      : tool === 'apply_patch'
        ? 'Patch'
        : /^mcp__/.test(tool)
          ? 'MCP'
          : 'Other'
    input.category =
      input.tool === 'Shell'
        ? category(x.tool_input?.cmd || x.tool_input?.command)
        : input.tool === 'Patch'
          ? 'Edit'
          : input.tool
  }
  if (phase === 'PostToolUse') {
    const r = x.tool_response
    const code = r?.exit_code ?? r?.exitCode ?? r?.metadata?.exit_code ?? x.exit_code
    if (Number.isInteger(code)) {
      input.exitCode = code
      input.outcome = code === 0 ? 'success' : 'failure'
      input.evidence = 'Exit code'
    }
    if (input.category === 'Tests') {
      const text = typeof r === 'string' ? r : r?.stdout || r?.output
      const m =
        typeof text === 'string' &&
        text
          .slice(-64000)
          .match(
            /^(?:ℹ|#) tests (\d{1,8})\r?\n(?:ℹ|#) suites \d+\r?\n(?:ℹ|#) pass (\d{1,8})\r?\n(?:ℹ|#) fail (\d{1,8})\s*$/m,
          )
      if (m && +m[1] > 0 && +m[2] + +m[3] <= +m[1]) {
        input.tests = +m[1]
        input.failedTests = +m[3]
        if (!input.evidence && (+m[3] || +m[1] === +m[2])) {
          input.evidence = 'Test summary'
          input.outcome = +m[3] ? 'failure' : 'success'
        }
      }
    }
  }
  return input
}
async function stdin() {
  const chunks = []
  let n = 0
  for await (const b of process.stdin) {
    n += b.length
    if (n > 2097152) throw Error('Input too large')
    chunks.push(b)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
async function run(argv, root = __dirname) {
  const args = [...argv]
  const opt = (key) => {
    const i = args.indexOf(key)
    if (i < 0) return
    const v = args.splice(i, 2)[1]
    if (!v) throw Error('Missing value for ' + key)
    return v
  }
  const profile = opt('--profile') || 'work'
  const silent = args.includes('hook')
  if (profile.toLowerCase() !== 'work') throw Error('Use Desktop for Personal.')
  const id = opt('--client')
  const [op, app, name, ...rest] = args.filter(
    (a) => !['--json', '--stdin', '--stdio', '--quiet'].includes(a),
  )
  if (!commands.includes(op) || rest.length) throw Error('Use --help for Work Gateway commands.')
  const type = op === 'mcp' ? 'mcp' : op === 'hook' ? 'repository' : 'cli'
  const key = process.env.ARTIFACTS_LAB_WORK_KEY
  if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key))
    throw Error('Supply this client’s session key using your approved credential manager.')
  const secret = Buffer.from(key, 'base64url')
  const clients = JSON.parse(readFileSync(join(root, 'work-clients.json'), 'utf8'))
  const match = clients.filter(
    (c) => c.type === type && c.identity === digest(secret) && (!id || c.id === id),
  )
  if (match.length !== 1) throw Error('Review your Work client under Connections → Gateway.')
  const c = match[0]
  if (!/^LabWork-[0-9a-f]{32}$/.test(c.pipe)) throw Error('Invalid Work endpoint.')
  let q
  if (silent)
    q = {
      op: 'emit',
      app: c.app,
      name: c.name,
      input: observe(await stdin(), c.directory),
      meta: { at: Date.now(), id: randomBytes(16).toString('hex') },
    }
  else if (op === 'gateway') q = { op: app || 'status' }
  else if (op !== 'mcp')
    q = { op, app, name, input: args.includes('--stdin') ? await stdin() : undefined }
  const s = connect('\\\\.\\pipe\\' + c.pipe)
  const nonce = randomBytes(16).toString('hex')
  s.setTimeout(silent ? 950 : 5000, () => s.destroy())
  const send = (x) => s.write(JSON.stringify(x) + '\n')
  send({ client: c.id, nonce, profile: 'Work' })
  const lines = createInterface({ input: s, crlfDelay: Infinity })
  const iter = lines[Symbol.asyncIterator]()
  let finished = false
  try {
    const { proof, challenge } = JSON.parse((await iter.next()).value)
    const basis = ['Work', c.id, nonce, challenge].join('|')
    const mac = (s) =>
      createHmac('sha256', secret)
        .update(s + '|' + basis)
        .digest()
    if (!timingSafeEqual(mac('server'), Buffer.from(proof, 'base64')))
      throw Error('Could not verify Work.')
    s.write(mac('client').toString('base64') + '\n')
    if (!silent) s.setTimeout(op === 'mcp' || op === 'subscribe' ? 0 : 65000)
    if (op === 'mcp') {
      process.stdin.pipe(s)
      s.once('close', () => process.stdin.pause())
    } else send(q)
    for await (const line of iter) {
      const msg = JSON.parse(line)
      if (op !== 'mcp' && msg.error) throw Error(msg.error.message || 'Access denied')
      if (!silent && !args.includes('--quiet'))
        console.log(
          op === 'mcp' ? line : JSON.stringify(msg.value, null, args.includes('--json') ? 0 : 2),
        )
      finished = true
      if (op !== 'subscribe' && op !== 'mcp') break
    }
    if (!finished) throw Error('Work did not accept this client. Check its permissions and try again.')
  } finally {
    s.destroy()
    lines.close()
  }
}
function main(args, root) {
  const hook = args[0] === 'hook'
  if (hook) {
    const timeout = setTimeout(() => process.exit(0), 1700)
    timeout.unref()
  }
  run(args, root).catch((e) => {
    if (!hook) console.error(e.code ? 'Start Work and verify this client in Connections.' : e.message)
    process.exitCode = hook ? 0 : 1
  })
}
if (require.main === module) main(process.argv.slice(2))
module.exports = { main, observe, commands }
