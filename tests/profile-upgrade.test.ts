import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  realpathSync,
  existsSync,
  readdirSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { protectProfile } from '../src/core/profile-upgrade'
test('declining a major keeps the old marker. Accepting saves an independent verified copy including WAL changes before advancing', async (t) => {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'ArtifactsLab-test-preflight-'))
  const file = join(root, 'library.sqlite'),
    marker = join(root, 'host-version.txt'),
    recovery = join(root, 'Recovery')
  const db = new DatabaseSync(file)
  t.after(() => {
    db.close()
    rmSync(root, { recursive: true, maxRetries: 4 })
  })
  writeFileSync(marker, '1.2.2')
  db.exec(
    "PRAGMA journal_mode=WAL;CREATE TABLE records(kind text);INSERT INTO records VALUES('project')",
  )
  assert.equal(await protectProfile(root, '2.0.0', async () => false), false)
  assert.ok(!existsSync(recovery))
  assert.equal(readFileSync(marker, 'utf8'), '1.2.2')
  assert.equal(await protectProfile(root, '2.0.0', async () => true), true)
  assert.equal(readFileSync(marker, 'utf8'), '2.0.0')
  db.exec('DELETE FROM records')
  const copy = join(recovery, readdirSync(recovery)[0])
  const path = join(copy, 'library.sqlite')
  const old = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(old.prepare('SELECT kind FROM records').get()?.kind, 'project')
  } finally {
    old.close()
  }
  assert.equal(readFileSync(join(copy, 'host-version.txt'), 'utf8'), '1.2.2')
  assert.equal(
    readFileSync(join(copy, 'SHA256SUMS.txt'), 'utf8').slice(0, 64),
    createHash('sha256').update(readFileSync(path)).digest('hex'),
  )
  await protectProfile(root, '2.0.0', async () => assert.fail('Repeat consent'))
  await assert.rejects(
    protectProfile(root, '1.2.2', async () => true),
    /newer/,
  )
  assert.equal(readdirSync(recovery).length, 1)
})
test('unreadable original fails closed before changing the version marker', async (t) => {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'ArtifactsLab-test-invalid-'))
  t.after(() => rmSync(root, { recursive: true, maxRetries: 4 }))
  writeFileSync(join(root, 'library.sqlite'), 'Not a working database')
  await assert.rejects(protectProfile(root, '2.0.0', async () => true))
  assert.ok(!existsSync(join(root, 'host-version.txt')))
})
