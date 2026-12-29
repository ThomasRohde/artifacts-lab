// Real Windows Shell, entirely inside a disposable test tree. No caller-supplied paths.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  renameSync,
  linkSync,
} from 'node:fs'
import { desktopPc, nativeSource } from './pc-fixture.mjs'

test('Map recycling is precise, separately approved, reversible and rejects stale or redirected selections', async (t) => {
  const f = desktopPc()
  t.after(f.close)
  const id = f.install(nativeSource('apps/tune'))
  const v = f.view(id)
  const call = async (op, parameters, choice = 'once') =>
    (await f.run(v, op, parameters, choice, 180000)).data
  const root = join(f.root, 'Files on the map')
  mkdirSync(root)
  const create = (name, body = 'Sample') => {
    const p = join(root, name)
    mkdirSync(join(p, '..'), { recursive: true })
    writeFileSync(p, body, { flag: 'wx' })
    return p
  }
  const doc = create('Notes Ø [3] 🌿.docx', Buffer.alloc(65536, 20))
  const src = create('Source/package.json', '{}')
  const ts = create('Source/src/main.ts', 'uncommitted source')
  const sold = create('Source/.git/HEAD', 'test commit')
  const archive = create('Export.zip', Buffer.alloc(10 * 1024 * 1024, 17))
  const stale = create('Changing/deep/something.txt', 'version 1')
  const short = create('a', '')
  const protectedFile = create('Sibling/foreign.txt', 'must stay')
  const redirect = join(root, 'Redirect')
  const folderWithLink = create('Container/file.md')
  symlinkSync(join(root, 'Sibling'), join(root, 'Container', 'link-out'), 'junction')
  const swapped = create('To replace/data.txt')
  const link = create('Copy.pdf', Buffer.alloc(140000, 123))
  linkSync(link, join(root, 'Sibling', 'shared-copy.pdf'))
  const scan = await call('scan', { paths: [root] })
  const all = [...scan.largest, ...scan.folders]
  const select = (p) => {
    const e = all.find((x) => x.path === p)
    assert.ok(e, 'No entry ' + p)
    return {
      path: e.path,
      kind: e.folder ? 'folder' : 'file',
      stamp: e.stamp,
      key: e.key,
      local: e.local,
      risks: e.risks,
      skipped: e.skipped,
    }
  }
  const trash = async (target) => {
    assert.ok(target.path.startsWith(root + '\\') && !target.path.includes('..'))
    const res = await call('recycle-item', target)
    const row = res.rows[0]
    assert.equal(row.path, target.path)
    return { row, changed: res.changed }
  }
  const restore = async (row) => {
    const { path, local, key, token } = row
    assert.ok(token && key)
    const undo = await call('restore', { items: [{ path, local, key, token }] })
    assert.equal(undo.rows[0].ok, true, undo.rows[0].detail)
    assert.ok(existsSync(path))
  }
  const cycle = async (p) => {
    const target = select(p)
    const { row } = await trash(target)
    assert.equal(row.state, 'Recycled', row.detail)
    assert.ok(row.ok && !existsSync(p) && existsSync(protectedFile))
    await restore(row)
  }
  const params = select(doc)
  assert.ok(params.risks & 16)
  await assert.rejects(call('recycle-item', params, 'deny'))
  assert.ok(existsSync(doc))
  await cycle(doc)
  assert.equal(readFileSync(doc).length, 65536)
  const checkout = join(root, 'Source')
  assert.ok(select(checkout).risks & 1)
  await cycle(checkout)
  assert.equal(readFileSync(ts, 'utf8'), 'uncommitted source')
  assert.ok(existsSync(src) && existsSync(sold))
  assert.equal(scan.opportunities.find((x) => x.path === archive).eligible, false)
  await cycle(archive)
  await cycle(short)
  await cycle(link)
  assert.ok(existsSync(join(root, 'Sibling', 'shared-copy.pdf')))
  const linked = join(root, 'Container')
  assert.ok(select(linked).risks & 4)
  await cycle(linked)
  assert.ok(existsSync(folderWithLink) && existsSync(join(linked, 'link-out', 'foreign.txt')))
  const original = select(join(root, 'Changing'))
  appendFileSync(stale, ' with new user changes')
  const { row, changed } = await trash(original)
  assert.equal(row.state, 'Changed', row.detail)
  assert.ok(changed?.stamp && changed.stamp !== original.stamp && existsSync(stale))
  const newer = await trash({
    ...original,
    stamp: changed.stamp,
    local: changed.local,
    risks: changed.risks,
    skipped: changed.skipped,
  })
  assert.equal(newer.row.state, 'Recycled', newer.row.detail)
  await restore(newer.row)
  assert.equal(readFileSync(stale, 'utf8'), 'version 1 with new user changes')
  const old = select(swapped)
  renameSync(swapped, swapped + '.before')
  writeFileSync(swapped, 'replaced', { flag: 'wx' })
  assert.equal((await trash(old)).row.state, 'Changed')
  assert.equal(readFileSync(swapped, 'utf8'), 'replaced')
  renameSync(join(root, 'To replace'), redirect)
  symlinkSync(join(root, 'Sibling'), join(root, 'To replace'), 'junction')
  assert.equal((await trash(select(join(root, 'To replace')))).row.state, 'Kept')
  assert.ok(existsSync(protectedFile))
  assert.ok(!f.db.all('grant', id).some((g) => g.pc))
  t.diagnostic(
    'Passed denial, document, Git project, protected archive, empty file, hard link, nested junction, changed subtree, replaced file, redirected folder, restore and no saved grant.',
  )
})
