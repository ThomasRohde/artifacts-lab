// Optional on a Windows machine with Codex CLI. Uses a disposable home,
// synthetic service and the actual local plugin loader, without any AI turn.
import { fixture } from './gateway-support.ts'
import { writeLocalPlugin } from '../src/gateway/plugin.ts'
import { executable, cleanEnv } from '../src/agents/process.ts'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { strict as assert } from 'node:assert'
const local = join(process.cwd(), '.local')
mkdirSync(local, { recursive: true })
const f = fixture('Personal', undefined, mkdtempSync(join(local, 'plugin-fixture-')))
let child
try {
  const user = join(f.base, 'sandbox'),
    market = join(f.base, 'market'),
    cwd = join(f.base, 'sample')
  mkdirSync(user)
  mkdirSync(cwd)
  const env = {
    ...cleanEnv(),
    USERPROFILE: user,
    HOME: user,
    CODEX_HOME: join(user, 'codex-config'),
    GIT_CONFIG_GLOBAL: 'NUL',
  }
  mkdirSync(env.CODEX_HOME)
  const options = { windowsHide: true, cwd, env }
  const bin = process.argv[2] || executable('codex'),
    client = f.client('mcp', ['summary', 'snapshot'])
  await f.host.provision(client)
  const name = 'lab-personal-' + client.id.slice(0, 8)
  writeLocalPlugin(market, f.host.exe, 'Personal', client.id)
  function cli(...args) {
    return execFileSync(bin, args, { ...options, timeout: 14000, encoding: 'utf8' }).trim()
  }
  console.log(cli('--version'))
  cli('plugin', 'marketplace', 'add', market)
  cli('plugin', 'add', name + '@' + name)
  assert(
    JSON.parse(cli('plugin', 'list', '--json', '-m', name)).installed.some(
      (p) => p.name === name && p.enabled,
    ),
  )
  console.log('PASS · local marketplace recognized, installed and enabled in isolated home')
  child = spawn(
    bin,
    ['app-server', '--disable', 'apps', '--enable', 'plugins', '-c', 'web_search="disabled"'],
    options,
  )
  let id = 0
  const waiting = new Map()
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      const n = ++id
      const timer = setTimeout(() => reject(Error(method + ' timeout')), 18000)
      waiting.set(n, (r) => {
        clearTimeout(timer)
        waiting.delete(n)
        if (r.error) reject(Error(r.error.message))
        else resolve(r.result)
      })
      child.stdin.write(JSON.stringify({ id: n, method, params }) + '\n')
    })
  createInterface({ input: child.stdout }).on('line', (line) => {
    const r = JSON.parse(line)
    waiting.get(r.id)?.(r)
  })
  child.stderr.resume()
  await request('initialize', {
    clientInfo: { name: 'lab-plugin-test', version: '1.0.0' },
    capabilities: { experimentalApi: true },
  })
  child.stdin.write('{"method":"initialized"}\n')
  const response = await request('mcpServerStatus/list', { cwd, limit: 10 })
  const local = response.data.find((s) => s.name.includes(name))
  console.log(
    response.data.map((s) => ({
      fixture: s.name.includes(name),
      tools: Object.keys(s.tools || {}).length,
      resources: s.resources?.length,
    })),
  )
  assert(local && Object.keys(local.tools).length === 1 && local.resources.length === 1)
  console.log('PASS · real app server discovered the one approved tool and resource')
} finally {
  if (child) {
    child.stdin.end()
    await new Promise((done) => {
      const guard = setTimeout(() => {
        child.kill()
        done()
      }, 3000)
      child.once('exit', () => {
        clearTimeout(guard)
        done()
      })
    })
    await new Promise((r) => setTimeout(r, 600))
  }
  try {
    f.close()
  } catch (e) {
    // The Store-packaged app server can hold its disposable home for a few
    // seconds after exit. Only retry cleanup for this freshly created fixture.
    if (!['EPERM', 'EBUSY'].includes(e.code)) throw e
    await new Promise((r) => setTimeout(r, 5000))
    rmSync(f.base, { recursive: true, force: true, maxRetries: 10, retryDelay: 350 })
  }
}
