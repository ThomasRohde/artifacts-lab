import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  linkSync,
  symlinkSync,
  renameSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { convert } from '../src/documents/format'
import { platform } from './platform'
test('Office, CSV, JSON, Markdown and text round trips with Unicode, sparse rows and formula defusing', () => {
  const text = 'Søndag <morning> & a real line\n開會 at 11\nEnd.'
  const table = [
    ['Name', 'Place', 'Øre'],
    ['A, B', 'Oslo', '1300'],
    ['C', 'Chapter\nthree', '1'],
  ]
  for (const format of ['docx', 'md', 'txt', 'xlsx', 'csv', 'json']) {
    const encoded = convert({ format, name: 'Report', text, table, value: { text }, generate: true })
    assert.ok('base64' in encoded)
    const read = convert({ format, name: encoded.name, base64: encoded.base64 })
    assert.ok('text' in read)
    if (['xlsx', 'csv'].includes(format)) assert.deepEqual((read as any).table, table)
    else if (format === 'json') assert.deepEqual(JSON.parse(read.text!), { text })
    else assert.equal(read.text, text)
  }
  const formula = convert({ format: 'csv', table: [['=1+2', '@function']], generate: true })
  assert.ok('base64' in formula)
  assert.match(atob(formula.base64!), /'=1\+2/)
  assert.throws(() => convert({ format: 'docx', text: 'not-a-zip' }))
})
test('folder handles cannot cross apps, escape via links or survive replacement and revocation', async (t) => {
  mkdirSync('out', { recursive: true })
  const root = mkdtempSync(resolve('out', 'fixture-files-')),
    folder = join(root, 'Library')
  mkdirSync(folder)
  const x = platform()
  t.after(async () => {
    await x.close()
    if (root.startsWith(resolve('out', 'fixture-files-'))) rmSync(root, { recursive: true, force: true })
  })
  const first = x.install({ capabilities: { required: ['documents.extract'], optional: [] } }),
    other = x.install(),
    h = x.broker.files
  const note = join(folder, 'sample.txt'),
    target = join(root, 'target.txt')
  writeFileSync(note, 'Project notes')
  writeFileSync(target, 'Outside')
  linkSync(target, join(folder, 'reference.txt'))
  writeFileSync(join(folder, 'credentials.json'), '{}')
  symlinkSync(root, join(folder, 'cycle'), 'junction')
  const grant = h.remember(first, folder, true)
  assert.equal(h.list(first, grant.id).length, 1)
  const [file] = h.list(first, grant.id)
  assert.equal(h.read(first, file.id).bytes.toString(), 'Project notes')
  assert.throws(() => h.read(other, file.id))
  assert.throws(() => h.remember(first, join(folder, 'cycle', 'target.txt')))
  assert.throws(() => h.remember(first, join(folder, 'credentials.json')))
  const child = x.view(first)
  const otherFile = join(root, 'outside.txt')
  writeFileSync(otherFile, 'Test document')
  const outside = h.remember(first, otherFile)
  await assert.rejects(child.request('documents.extract', { folder: grant.id, handle: outside.id }), {
    code: 'DENIED',
  })
  await assert.rejects(child.request('documents.extract', { folder: grant.id }), { code: 'INVALID' })
  const readInFolder = child.request('documents.extract', { folder: grant.id, handle: file.id })
  const review = await x.respond('deny')
  assert.match(review.detail, /all supported documents/)
  await assert.rejects(readInFolder, { code: 'DENIED' })
  const event = new Promise<void>((done, reject) => {
    const timeout = setTimeout(() => reject(Error('Missing folder event')), 4000)
    h.watch(x.view(first).caller, grant.id, () => {
      clearTimeout(timeout)
      done()
    })
  })
  writeFileSync(note, 'Edited')
  await event
  renameSync(note, join(folder, 'old.txt'))
  writeFileSync(note, 'New file')
  assert.throws(() => h.read(first, file.id))
  const next = h.list(first, grant.id)
  h.release(first, grant.id)
  assert.throws(() => h.read(first, next[0].id))
})
test('reviewed and simulated Windows operations never mix or inherit a permission', async (t) => {
  let contacts = 0
  const x = platform('Personal', undefined, {
    native: async () => {
      contacts++
      return 'real'
    },
  })
  t.after(x.close)
  const id = x.install({
    capabilities: { required: ['clipboard.readText', 'clipboard.writeText'], optional: [] },
  })
  const a = x.view(id, 'preview'),
    b = x.view(id, 'preview')
  await a.request('clipboard.writeText', { text: 'draft' })
  assert.equal(await a.request('clipboard.readText'), 'draft')
  assert.equal(await b.request('clipboard.readText'), '')
  x.broker.reviewNative(a.caller, true)
  const once = a.request('clipboard.readText')
  const approval = await x.respond('once')
  assert.ok(approval.onceOnly)
  assert.equal(await once, 'real')
  assert.equal(await a.request('clipboard.readText'), 'draft')
  assert.equal(contacts, 1)
  assert.equal(x.db.all('grant').length, 0)
  const installed = x.view(id)
  const req = installed.request('clipboard.readText')
  await x.respond('allow')
  await req
  x.db.setPolicy('clipboard', false)
  x.broker.reconcile()
  await assert.rejects(installed.request('clipboard.readText'), { code: 'POLICY' })
  assert.equal(contacts, 2)
})
