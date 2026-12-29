// Maintenance must never touch a developer's real npm cache. The test only
// builds a cache of one orphan in a newly-created disposable profile.
import { test } from 'node:test'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, existsSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { desktopPc, nativeSource } from './pc-fixture.mjs'
import assert from 'node:assert/strict'
test('a separately approved npm verifier checks only the reviewed disposable cache', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const v = f.view(f.install(nativeSource('apps/tune')))
  const payload = Buffer.alloc(1030000, 73)
  const hex = createHash('sha512').update(payload).digest('hex')
  const root = join(f.root, 'Disposable development Ø', 'npm-cache')
  const path = join(root, '_cacache')
  const marker = join(root, 'untouched')
  const folder = join(path, 'content-v2', 'sha512', hex.slice(0, 2), hex.slice(2, 4))
  const orphan = join(folder, hex.slice(4))
  mkdirSync(folder, { recursive: true })
  mkdirSync(join(path, 'index-v5'))
  mkdirSync(join(path, 'tmp'))
  writeFileSync(orphan, payload, { flag: 'wx' })
  writeFileSync(marker, 'keep', { flag: 'wx' })
  const run = async (op, params) => (await f.run(v, op, params, 'once', 1800000)).data
  const createRequest = async () => {
    const s = await run('scan', { paths: [root] })
    const c = s.opportunities.find((r) => r.path === path)
    assert.ok(c?.npm && !c.eligible && !c.estimate, 'Never add a cache to the ordinary cleanup estimate')
    return { path, signature: c.signature, local: c.local, confirmation: 'VERIFY' }
  }
  const request = await createRequest()
  const denied = v.request('pc.execute', { operation: 'npm-verify', parameters: request })
  const approval = await f.review(denied, 'deny')
  assert.ok(!approval.yolo && approval.onceOnly)
  await assert.rejects(denied, { code: 'DENIED' })
  assert.deepEqual(readFileSync(orphan), payload)
  const usable = existsSync(
    join(process.env.ProgramFiles, 'nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  )
  const status = await run('npm-verify', request)
  const result = status.rows[0]
  if (!usable) {
    assert.ok(!result.ok && existsSync(orphan))
    t.diagnostic('System npm unavailable. Verified fail closed.')
    return
  }
  assert.equal(result.ok, true, result.detail)
  assert.ok(!existsSync(orphan))
  assert.equal(result.collected, payload.length)
  assert.deepEqual(readdirSync(root).sort(), ['_cacache', 'untouched'])
  assert.ok(status.drives[0].before > 0 && status.drives[0].after > 0)
  t.diagnostic(JSON.stringify({ orphan: result.collected, drive: status.drives[0] }))
  mkdirSync(folder, { recursive: true })
  writeFileSync(orphan, payload, { flag: 'wx' })
  mkdirSync(join(path, 'tmp'), { recursive: true })
  const stale = await createRequest()
  // A real content address in an otherwise valid cache must still be kept
  // if it belongs to a checkout. Only this fixture is added to its own index.
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=NUL',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.longpaths=true',
        '-C',
        root,
        ...args,
      ],
      { windowsHide: true, stdio: 'pipe' },
    )
  git('init', '--quiet')
  git('add', '--force', '--', '_cacache')
  const tracked = await run('npm-verify', stale)
  assert.ok(!tracked.rows[0].ok)
  assert.match(tracked.rows[0].detail, /Git/)
  assert.deepEqual(readFileSync(orphan), payload)
  const preserve = join(path, 'tmp', 'untouched')
  writeFileSync(preserve, 'keep', { flag: 'wx' })
  for (const parameters of [stale, await createRequest()]) {
    const blocked = await run('npm-verify', parameters)
    assert.ok(!blocked.rows[0].ok)
    assert.ok(existsSync(orphan))
  }
  assert.equal(readFileSync(marker, 'utf8'), 'keep')
  assert.equal(readFileSync(preserve, 'utf8'), 'keep')
})
