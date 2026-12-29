import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { existsSync, appendFileSync, symlinkSync, statfsSync, mkdirSync, rmdirSync } from 'node:fs'
import { desktopPc, nativeSource } from './pc-fixture.mjs'
import { testTree, contents } from './tune-fixtures.mjs'

test('Windows scan, closed-loop review, native Recycle Bin and safe restore, separate disposable permanent deletion', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const tree = testTree(f.root),
    id = f.install(nativeSource('apps/tune')),
    v = f.view(id)
  const run = async (op, params = {}, choice = 'once') =>
    (await f.run(v, op, params, choice, 1800000)).data
  const volumes = await run('volumes')
  assert.ok(volumes.drives.some((d) => d.system && d.capacity >= d.free && d.available <= d.free))
  assert.ok(volumes.places.some((p) => p.name === 'Home'))
  const activity = []
  v.caller.delta = (_k, frame) => {
    const entry = JSON.parse(frame)
    if (entry.type === 'progress') activity.push(entry)
  }
  const expected = tree.known()
  const paths = [tree.dir, tree.selected, tree.dir.toUpperCase()]
  const start = performance.now()
  const report = await run('scan', { paths }, 'allow')
  assert.deepEqual(
    [report.files, report.dirs, report.logical, report.shared],
    [expected.files, expected.dirs, expected.logical, expected.hard],
  )
  assert.equal(report.overlaps, 2)
  assert.equal(report.redirected, 2)
  assert.ok(report.partial && report.skipped >= 2 && report.shared === 1)
  assert.equal(report.unknown, 0)
  const inspect = (relative) => report.opportunities.find((r) => r.path === join(tree.dir, relative))
  assert.equal(inspect('Footage/Export.frames').eligible, false)
  assert.match(inspect('Footage/Export.frames').evidence, /Export\.mp4/)
  assert.equal(inspect('Analysis/.pytest_cache').eligible, true)
  assert.equal(inspect('Personal/.pytest_cache').eligible, false)
  const cache = inspect('Rust tools/target/debug/incremental')
  assert.equal(cache.category, 'Compiler cache')
  assert.ok(cache.eligible || cache.action.includes('Rust build'))
  assert.ok(!inspect('AppData/Local/Existing tool/node_modules').eligible)
  assert.ok(report.largest.find((x) => x.path === tree.other))
  assert.ok(report.largest.find((x) => x.path === tree.long))
  assert.ok(report.folders.find((x) => x.path === tree.selected && x.local >= 14 * 1048576))
  assert.ok(report.opportunities.reduce((sum, o) => sum + o.local, 0) <= report.local)
  assert.ok(activity.length >= 2)
  if (tree.sparseOk) {
    const f = report.folders.find((r) => r.path.endsWith('Presentation'))
    assert.ok(f.logical === 48 * 1048576 && f.local < 1048576)
  }
  t.diagnostic(
    JSON.stringify({
      expected,
      allocated: report.local,
      sparse: tree.sparseOk,
      progress: activity.length,
      elapsed: Math.round(performance.now() - start),
    }),
  )
  function item(name) {
    const path = tree.valid(tree[name]),
      found = report.opportunities.find((o) => o.path === path)
    assert.ok(found, name)
    const { signature, local, original } = found
    return { path, signature, local, original: original || '' }
  }
  assert.equal(report.opportunities.find((o) => o.path === tree.personal).eligible, false)
  const before = contents(join(tree.selected, 'assets', '0-index.js'))
  const keep = contents(tree.outsideFile)
  const selections = [
    'selected',
    'permanent',
    'duplicate',
    'unique',
    'changed',
    'locked',
    'tracked',
  ].map(item)
  const target = selections[0]
  const locker = spawn(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$h=[IO.File]::Open($env:LAB_DISPOSABLE_LOCK, "Open", "Read", "None"); [Console]::WriteLine("ready"); [Console]::ReadLine() | Out-Null; $h.Close()',
    ],
    {
      windowsHide: true,
      env: { ...process.env, LAB_DISPOSABLE_LOCK: join(tree.locked, 'assets', '1-index.js') },
    },
  )
  let review
  try {
    assert.ok((await once(locker.stdout, 'data'))[0].toString().includes('ready'))
    appendFileSync(join(tree.changed, 'index.html'), 'additional work')
    review = await run('review', { items: selections })
    t.diagnostic(review.rows.map((x) => x.state + ' ' + x.detail).join(' | '))
    assert.deepEqual(
      review.rows.map((x) => x.ok),
      [true, true, true, false, false, false, false],
    )
  } finally {
    locker.stdin.end('\n')
    if (locker.exitCode === null) await once(locker, 'close')
  }
  const pending = v.request('pc.execute', { operation: 'recycle', parameters: { items: [target] } })
  const declined = await f.review(pending, 'hold')
  assert.ok(declined.onceOnly && !declined.yolo)
  assert.throws(() => f.broker.respond(declined.id, 'allow'))
  f.broker.respond(declined.id, 'deny')
  await assert.rejects(pending)
  assert.ok(existsSync(tree.selected))
  symlinkSync(join(f.root, 'Keep'), join(tree.locked, 'late-link'), 'junction')
  const result = await run('recycle', { items: [target, selections[2], selections[4], selections[5]] })
  t.diagnostic(result.rows.map((x) => x.state + ' ' + x.detail).join(' | '))
  assert.deepEqual(
    result.rows.map((x) => x.ok),
    [true, true, false, false],
  )
  assert.equal(contents(tree.outsideFile), keep)
  assert.ok(!existsSync(tree.selected) && !existsSync(tree.duplicate) && existsSync(tree.original))
  assert.ok(existsSync(tree.unique) && existsSync(tree.changed) && existsSync(tree.locked))
  assert.ok(result.drives.every((d) => d.before > 0 && d.after > 0))
  const receipts = result.rows
    .filter((x) => x.ok)
    .map(({ path, local, key, token }) => ({ path, local, key, token }))
  mkdirSync(tree.selected)
  const collision = await run('restore', { items: [receipts[0]] })
  assert.ok(!collision.rows[0].ok)
  rmdirSync(tree.selected)
  const restored = await run('restore', { items: receipts })
  t.diagnostic(restored.rows.map((x) => x.state + ' ' + x.detail).join(' | '))
  assert.ok(restored.rows.every((x) => x.ok))
  assert.equal(contents(join(tree.selected, 'assets', '0-index.js')), before)
  assert.equal(contents(tree.original), contents(tree.duplicate))
  if (cache.eligible) {
    const path = tree.valid(cache.path)
    const input = { path, original: '', signature: cache.signature, local: cache.estimate }
    const otherBytes = contents(tree.otherLink)
    assert.equal(cache.recycleOnly, true)
    assert.equal(cache.local - cache.estimate, 1048576)
    const pre = await run('review', { items: [input] })
    assert.ok(pre.rows[0].ok && pre.rows[0].recycleOnly, pre.rows[0].detail)
    const forbidden = await run('permanent', { items: [input], confirmation: 'DELETE' })
    assert.equal(forbidden.rows[0].ok, false)
    assert.match(forbidden.rows[0].detail, /Recycle Bin/)
    assert.equal(contents(tree.metadata), otherBytes)
    const moved = await run('recycle', { items: [input] })
    const { ok, local, key, token, detail } = moved.rows[0]
    assert.ok(ok, detail)
    assert.ok(!existsSync(path))
    assert.equal(contents(tree.otherLink), otherBytes)
    const reverse = await run('restore', { items: [{ path, local, key, token }] })
    assert.ok(reverse.rows[0].ok, reverse.rows[0].detail)
    assert.equal(contents(tree.metadata), otherBytes)
    t.diagnostic(
      'Compiler cache recycled and restored. Shared 1 MiB excluded and outside link retained.',
    )
  }
  const free = () => {
    const d = statfsSync(f.root)
    return d.bsize * d.bfree
  }
  const startFree = free()
  const removal = await run('permanent', { items: [selections[1]], confirmation: 'DELETE' })
  const endFree = free()
  t.diagnostic(
    JSON.stringify({
      recycled: result.rows.filter((x) => x.ok).reduce((n, x) => n + x.local, 0),
      recycle: result.drives,
      restore: restored.drives,
      removal: removal.drives,
      independent: [startFree, endFree],
      state: removal.rows[0].state,
      detail: removal.rows[0].detail,
    }),
  )
  assert.equal(removal.rows[0].state, 'Deleted')
  assert.equal(existsSync(tree.permanent), false)
  assert.ok(existsSync(resolve(tree.permanent, '..', 'src/main.ts')))
  assert.ok(existsSync(tree.tracked) && existsSync(tree.personal) && existsSync(tree.outsideFile))
  const again = await run('scan', { paths }, null)
  assert.equal(again.logical, tree.known().logical)
  assert.ok(!again.folders.find((x) => x.path === tree.permanent))
  assert.ok(!f.db.all('grant').some((g) => g.pc?.operation === 'recycle'))
})
