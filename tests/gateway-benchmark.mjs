// Optional, repeatable stress run. Only synthetic data in a disposable registry.
import { Reads } from '../src/gateway/reads.ts'
import { fixture, tool, sample } from './gateway-support.ts'
import { mkdirSync, statSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { performance, monitorEventLoopDelay } from 'node:perf_hooks'
import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { strict as assert } from 'node:assert'
import { surface } from '../src/contracts/surface.ts'
import { GatewayActivity } from '../src/gateway/activity.ts'
const times = (rows) => {
  const a = [...rows].sort((a, b) => a - b),
    p = (n) => +a[Math.max(0, Math.ceil(a.length * n) - 1)].toFixed(2)
  return { n: a.length, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) }
}
const { app, base, install, links, host, router, db, client, close } = fixture()
const bench = async (f) => {
  const a = performance.now()
  await f()
  return performance.now() - a
}
try {
  const dir = join(base, 'Bench 測試'),
    stats = {}
  mkdirSync(join(dir, '.git'), { recursive: true })
  const r = await links.install(app, 'activity', dir)
  const args = ['hook', '--profile', 'Personal', '--client', r.id]
  const hook = (i) =>
    new Promise((resolve, reject) => {
      const c = execFile(host.exe, args, { windowsHide: true, timeout: 5000 }, (e, out, err) =>
        e || out || err ? reject(e || Error('Unexpected hook output')) : resolve(),
      )
      c.stdin.end(
        JSON.stringify({
          cwd: dir,
          hook_event_name: 'PostToolUse',
          session_id: 'fixture',
          tool_name: 'Bash',
          tool_use_id: 'call-' + i,
          tool_input: { command: 'npm test' },
          tool_response: 'private',
        }),
      )
    })
  const n = 40,
    lat = []
  for (let i = 0; i < n; ++i) lat.push(await bench(() => hook(i)))
  assert.equal(router.owner(app, { op: 'query', name: 'summary' }).count, n)
  stats.nativeHookMs = times(lat)
  await links.remove(r)
  const burst = install('Load', { ...sample, maxEvents: 30000 }),
    journal = new GatewayActivity(router, () => [])
  const sub = client('cli', ['changed'], burst)
  router.register(sub)
  const cursors = [0, 0, 0, 0],
    counts = [0, 0, 0, 0]
  let busy = 0
  const waiting = cursors.map(() => Promise.resolve())
  function pull(j) {
    return (waiting[j] = waiting[j].then(() => readNext(j)))
  }
  async function readNext(j) {
    const page = await router.call(sub, {
      op: 'subscribe',
      app: burst,
      name: 'changed',
      cursor: cursors[j],
    })
    if (page.items.length) {
      cursors[j] = page.cursor
      counts[j] += page.items.length
    }
    return page.items.length
  }
  const clients = Array.from({ length: 4 }, (_, i) => {
    const h = client('repository', ['activity'], burst)
    h.repository = 'repo-' + i
    h.agent = 'Codex'
    router.register(h)
    return h
  })
  const records = [],
    lag = monitorEventLoopDelay({ resolution: 10 })
  lag.enable()
  stats.burstWallMs = Math.round(
    await bench(async () =>
      Promise.all(
        clients.map(async (h, i) => {
          for (let j = 0; j < 25; j++) {
            const batch = Array.from({ length: 100 }, (_, k) => ({
              input: {
                ...tool,
                outcome: k % 37 ? 'success' : 'failure',
                durationMs: k * i + 5,
                session: 'fixture-' + j,
              },
              meta: { id: 'b' + j + '-' + k },
            }))
            while (true) {
              try {
                records.push(
                  await bench(() =>
                    router.call(h, { op: 'batch', name: 'activity', app: burst, batch }),
                  ),
                )
                break
              } catch (e) {
                if (e.code !== 'BUSY') throw e
                busy++
                await delay(60)
              }
            }
            for (const s of [0, 1, 2]) await pull(s)
            if (j % 8 === 0) journal.update()
          }
        }),
      ),
    ),
  )
  lag.disable()
  for (let j = 0; j < 4; j++) while (await pull(j)) {}
  assert.deepEqual(counts, [10000, 10000, 10000, 10000])
  journal.update()
  stats.batchesMs = times(records)
  stats.subscriptions = counts
  stats.rateLimitedRetries = busy
  stats.loopDelayP95 = +(lag.percentile(95) / 1e6).toFixed(2)
  assert.equal(router.metrics(burst).delivered, 10000)
  assert.equal(
    db.db.prepare("select count(*) n from timeline where app=? and type='Connections'").get(burst).n,
    1,
  )
  console.log('10k event benchmark', JSON.stringify(stats))
  const spec = surface.parse(JSON.parse(readFileSync('apps/pulse/manifest.json', 'utf8')).gateway)
  const id = install('History', spec),
    service = router.service(id),
    source = spec.capabilities.find((c) => c.preset)
  const now = Date.now(),
    clientId = 'fixture',
    seed = []
  for (let j = 0; j < 100; j++) {
    seed.push(
      await bench(() =>
        router.store.atomic(() => {
          for (let i = 0; i < 1000; i++) {
            const index = j * 1000 + i
            const input = {
              ...tool,
              outcome: index % 53 ? 'success' : 'failure',
              session: 'session-' + Math.floor(index / 200),
              category: ['Read', 'Tests', 'Build', 'Run'][index % 4],
              durationMs: 5 + (index % 750),
            }
            // Keep a full 100k observations, separate from the benchmark of outgoing events.
            router.store.write(
              service,
              { ...source, notify: [] },
              { id: clientId, repository: 'repo-' + (j % 4) },
              input,
              { id: 'event-' + index, at: now - 100000000 + index * 1000 },
            )
          }
        }),
      ),
    )
  }
  assert.equal(router.store.size(id).rows, 100000)
  stats.insert1kMs = times(seed)
  stats.storage = router.store.size(id)
  router.reader = new Reads(db.policy.storage, resolve('dist', 'gateway-reader.cjs'))
  const query = (name) =>
    router.owner(id, {
      op: 'query',
      name: 'development.' + name,
      input: { from: now - 100000001, to: now + 1, limit: 500 },
    })
  const reads = []
  for (let j = 0; j < 5; ++j) {
    reads.push(await bench(async () => assert.equal((await query('summary')).count, 100000)))
  }
  stats.summaryMs = times(reads)
  stats.coldMs = +reads[0].toFixed(2)
  const queries = [
    'summary',
    'durations',
    'buckets',
    'categories',
    'toolStatistics',
    'repositories',
    'agents',
    'sessions',
    'activity',
  ]
  lag.reset()
  lag.enable()
  stats.overviewMs = Math.round(await bench(() => Promise.all(queries.map(query))))
  lag.disable()
  stats.overviewLoopP95 = +(lag.percentile(95) / 1e6).toFixed(2)
  for (const key of queries.slice(0, -1)) {
    const name = 'development.' + key,
      cap = spec.capabilities.find((c) => c.name === name)
    const expected = router.store.read(service, cap, { from: now - 100000001, to: now + 1, limit: 500 })
    assert.deepEqual(await query(key), expected)
  }
  stats.fileBytes = statSync(join(db.policy.storage, 'library.sqlite')).size
  stats.processRssMiB = Math.round(process.memoryUsage.rss() / 1048576)
  stats.trimMs = Math.round(await bench(() => router.store.trim(id, 100000, 1, Date.now() + 86401000)))
  assert.equal(router.store.size(id).rows, 0)
  console.log('100k history', JSON.stringify(stats))
} finally {
  router.reader?.close()
  close()
}
