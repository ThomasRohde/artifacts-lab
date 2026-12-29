// Load synthetic records into a CLOSED, isolated test library. This helper
// has no path to a normal Windows installation.
import { DatabaseSync } from 'node:sqlite'
import { join, resolve, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync, realpathSync } from 'node:fs'
import assert from 'node:assert/strict'
const [command, profile, fixtures] = process.argv.slice(2)
assert.ok(['Work', 'Personal'].includes(profile))
const root = resolve(process.env.ARTIFACTS_LAB_TEST_ROOT || '')
assert.equal(dirname(root), resolve(tmpdir()))
assert.match(basename(root), /^ArtifactsLab-test-[\w-]+$/)
const path = join(root, 'Profiles', profile, 'library.sqlite')
assert.equal(realpathSync.native(path).toLowerCase(), path.toLowerCase())
const fixture = join(fixtures, profile)
const expected = JSON.parse(readFileSync(fixture + '.json', 'utf8'))
const db = new DatabaseSync(path, { readOnly: command !== 'seed' })
try {
  if (command === 'seed') {
    assert.equal(db.prepare("SELECT count(*) n FROM records WHERE kind='project'").get().n, 0)
    db.prepare('ATTACH DATABASE ? AS fixture').run(fixture + '.sqlite')
    db.exec(
      "BEGIN IMMEDIATE; INSERT INTO main.records SELECT * FROM fixture.records WHERE kind IN ('project','version','grant','flow'); INSERT INTO main.blobs SELECT * FROM fixture.blobs; INSERT INTO main.storage SELECT * FROM fixture.storage; INSERT OR REPLACE INTO main.settings SELECT * FROM fixture.settings WHERE id='user'; COMMIT; DETACH DATABASE fixture;",
    )
  }
  assert.equal(db.prepare('PRAGMA integrity_check(1)').get().integrity_check, 'ok')
  const rows = (kind) =>
    db
      .prepare('SELECT value FROM records WHERE kind=?')
      .all(kind)
      .map((r) => JSON.parse(r.value))
  const projects = rows('project')
  assert.equal(projects.length, 1)
  assert.equal(projects[0].id, expected.id)
  assert.equal(projects[0].installed.hash, expected.hash)
  const data = (key) =>
    JSON.parse(
      db
        .prepare("SELECT value FROM storage WHERE app=? AND scope='installed' AND key=?")
        .get(expected.id, key)?.value ?? 'null',
    )
  assert.equal(data('brews')[0].name, expected.name)
  const settings = JSON.parse(db.prepare("SELECT value FROM settings WHERE id='user'").get().value)
  assert.equal(settings.theme, profile === 'Work' ? 'Dark' : 'Light')
  assert.equal(settings.preferred, profile === 'Work' ? 'copilot' : 'codex')
  assert.deepEqual(
    rows('grant').find((x) => x.id === expected.grant.id),
    expected.grant,
  )
  assert.ok(rows('grant').every((g) => g.appId === expected.id))
  if (command === 'check') {
    if (profile === 'Personal') {
      assert.equal(data('started'), 'Personal')
      assert.ok(rows('execution').some((e) => e.state === 'Completed'))
    } else {
      assert.equal(rows('execution').length, 0)
      assert.equal(data('started'), null)
      assert.equal(settings.runtime, undefined)
    }
  }
  console.log(
    profile,
    expected.id,
    expected.name,
    settings.theme,
    expected.grant.capability,
    'completed jobs',
    rows('execution').filter((e) => e.state === 'Completed').length,
  )
} finally {
  db.close()
}
