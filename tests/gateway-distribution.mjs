// Fixture for gateway-distribution.ps1 only. A trusted shell approves scoped,
// synthetic clients in the same disposable Windows profile used by both channels.
import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { relative, join, resolve } from 'node:path'
import { existsSync, mkdtempSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { desktop } from './electron.mjs'
import { guardVersion } from '../src/core/host-version.ts'
import { Registry } from '../src/core/registry.ts'
import { policyFor } from '../src/core/policy.ts'
import { Router } from '../src/gateway/router.ts'
import { approve } from './pulse-ui.mjs'
const root = resolve(process.env.ARTIFACTS_LAB_TEST_ROOT || '.')
assert.match(relative(tmpdir(), root), /^ArtifactsLab-test-npm-[a-f0-9]{32}$/i)
const [step, npx] = process.argv.slice(2)
if (step === 'seed') {
  assert(!existsSync(join(root, 'Profiles')))
  const d = await desktop(root)
  try {
    await d.page.waitForSelector('nav', { timeout: 30000 })
    await d.call('settings', { desktop: false })
    const app = await d.call('example', { name: 'pulse', install: true })
    assert.equal(app, (await d.call('exampleCopies')).pulse)
    await d.call('gatewayManage', { op: 'settings', enabled: true, http: true })
    for (const kind of ['cli', 'http', 'mcp']) await approve(d, kind, ['development.summary'], app)
  } finally {
    await d.app.close()
  }
  // The isolated dev host does not stamp a production version on the fixture.
  const current = JSON.parse((await import('node:fs')).readFileSync('package.json', 'utf8'))
  guardVersion(policyFor('Personal', root).storage, current.version)
  const db = new Registry(policyFor('Personal', root))
  try {
    const r = new Router(db),
      s = [...r.services.values()].find((s) => s.name === 'Developer Pulse')
    assert(s)
    r.settings.wake = true
    r.save()
    const source = s.spec.capabilities.find((c) => c.preset === 'development')
    r.store.write(
      s,
      source,
      { id: 'fixture', repository: 'fixture' },
      {
        agent: 'Codex',
        phase: 'PostToolUse',
        tool: 'Shell',
        category: 'Tests',
        session: 'seed',
        outcome: 'success',
        durationMs: 147,
      },
      { id: 'transport-fixture', at: Date.now() },
    )
  } finally {
    db.close()
  }
} else if (step === 'wake' || step === 'no-wake') {
  // Check EOF as well as process exit. A long-lived GUI must never inherit
  // the CLI's redirected handles and hang the invoking shell.
  const exe = join(root, 'Profiles', 'Personal', 'Gateway', 'LabGateway.exe')
  const start = Date.now()
  const timer = setTimeout(() => {
    console.error('The client or a descendant kept its redirected pipe open.')
    process.exit(1)
  }, 35000)
  try {
    const { code, stdout } = await new Promise((ok, reject) => {
      const c = spawn(
        exe,
        ['query', 'developer-pulse', 'development.summary', '--timeout', '30000', '--json'],
        { windowsHide: true },
      )
      let stdout = ''
      c.stdout.on('data', (b) => (stdout += b))
      c.stderr.resume()
      c.stdin.end()
      c.on('error', reject)
      c.on('close', (code) => ok({ code, stdout }))
    })
    if (step === 'wake') {
      assert.equal(code, 0)
      assert.equal(JSON.parse(stdout).success, 1)
      console.log(
        'PASS Cold CLI returned the original value and closed both pipes in',
        Date.now() - start,
        'ms.',
      )
    } else {
      assert.notEqual(code, 0)
      console.log('PASS The npm-only installation did not wake after Quit.')
    }
  } finally {
    clearTimeout(timer)
  }
} else {
  assert.equal(step, 'mcp')
  assert.equal(process.env.npm_config_offline, 'true')
  assert(existsSync(npx))
  const client = new Client({ name: 'distribution-check', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [npx, '--offline', '--yes', 'artifacts-lab', 'mcp', '--stdio'],
    cwd: mkdtempSync(join(root, 'empty-')),
    env: { ...process.env },
    stderr: 'pipe',
  })
  const timeout = setTimeout(() => {
    console.error('MCP check timed out')
    process.exit(1)
  }, 45000)
  try {
    await client.connect(transport)
    const { tools } = await client.listTools()
    assert.equal(tools.length, 1)
    assert.match(tools[0].name, /^lab_development_summary_v1_/)
    const result = await client.callTool({ name: tools[0].name, arguments: {} })
    assert.equal(result.structuredContent?.success, 1)
    console.log(
      'PASS Offline npx stdio MCP discovered exactly one tool and read the persisted measurement.',
    )
  } finally {
    clearTimeout(timeout)
    await client.close()
  }
}
