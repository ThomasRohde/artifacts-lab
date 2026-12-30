import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { once } from 'node:events'
import { promisify } from 'node:util'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const bundle = resolve('out/work/host.cjs')
if (process.send) {
  // Private test process. Instrument the Node server only. Never shipped.
  process.on('message', () =>
    process.send({ at: performance.now(), cpu: process.cpuUsage(), rss: process.memoryUsage.rss() }),
  )
  process.argv.splice(1, 1, bundle)
  await import('../out/work/host.cjs')
} else {
  const root = mkdtempSync(join(tmpdir(), 'Lab-Work-meter-'))
  const env = { ...process.env, ARTIFACTS_LAB_WORK_HOME: root }
  for (const name of Object.keys(env))
    if (/TOKEN|PASSWORD|WORK_KEYS?|WORK_POLICY|API.?KEY/i.test(name)) delete env[name]
  const start = performance.now()
  const server = spawn(process.execPath, [fileURLToPath(import.meta.url), '--no-open'], {
    env,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit', 'ipc'],
  })
  const run = (...args) =>
    promisify(execFile)(process.execPath, [bundle, '--no-open', ...args], {
      env,
      windowsHide: true,
      timeout: 8500,
    })
  const read = async () => {
    const r = once(server, 'message')
    server.send('usage')
    return (await r)[0]
  }
  try {
    const [msg] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(14000) })
    const ms = Math.round(performance.now() - start)
    const origin = String(msg).match(/http:\/\/127\.0\.0\.1:\d+/)[0]
    const second = await run('--profile', 'work')
    assert.ok(second.stdout.includes(origin))
    await assert.rejects(run('--profile', 'personal'), /Desktop/)
    await assert.rejects(run('--port', '77777'), /port/)
    const before = await read()
    await sleep(16000)
    const after = await read()
    const elapsed = after.at - before.at
    const used = after.cpu.user + after.cpu.system - before.cpu.user - before.cpu.system
    const stats = {
      node: process.version,
      listenMs: ms,
      periodMs: Math.round(elapsed),
      cpuMs: used / 1000,
      oneCorePercent: +(used / 10 / elapsed).toFixed(3),
      rss: after.rss,
    }
    writeFileSync(join(root, 'measurement.json'), JSON.stringify(stats))
    console.log('Idle Node host without tabs, one configured workspace, no agent.', stats)
  } finally {
    if (server.exitCode === null) {
      const ended = once(server, 'exit', { signal: AbortSignal.timeout(10000) })
      server.stdin.end('stop\n')
      try {
        assert.deepEqual(await ended, [0, null])
      } finally {
        if (server.exitCode === null) server.kill()
      }
    }
  }
}
