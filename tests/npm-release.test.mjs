import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  checkAsset,
  checkEmbeddedList,
  checkTrigger,
  publicationPlan,
  releaseAssets,
  repository,
  runtimeFiles,
  sha,
} from '../scripts/npm-release.mjs'

const version = '2.10.0'
const installer = 'Artifacts-Lab-' + version + '-Setup-x64.exe'
const bytes = Buffer.from('mock asset')
const release = {
  draft: false,
  prerelease: false,
  tag_name: 'v' + version,
  assets: [installer, 'SHA256SUMS.txt', 'SHA256SUMS.txt.sig', 'npm-runtime.sig'].map((name) => ({
    name,
    state: 'uploaded',
    size: bytes.length,
    digest: 'sha256:' + sha(bytes),
    browser_download_url: repository + '/releases/download/v' + version + '/' + name,
  })),
}

test('a publication requires the exact stable tag, matching event and release flags', () => {
  const ref = 'refs/tags/v' + version
  for (const action of ['published', 'released']) checkTrigger(version, ref, { action, release })
  const event = { action: 'published', release }
  for (const action of ['created', 'edited', 'prereleased', 'unpublished'])
    assert.throws(() => checkTrigger(version, ref, { ...event, action }))
  for (const invalid of ['2.10.0-beta.1', '02.10.0', '2.10', '2.10.0+build', '../main']) {
    assert.throws(() =>
      checkTrigger(invalid, 'refs/tags/v' + invalid, {
        action: 'published',
        release: { ...release, tag_name: 'v' + invalid },
      }),
    )
  }
  for (const wrong of ['refs/heads/main', 'refs/tags/v2.10.1', 'refs/tags/v2.10.0-rc.1'])
    assert.throws(() => checkTrigger(version, wrong, event))
  for (const change of [{ draft: true }, { prerelease: true }, { tag_name: 'v2.9.9' }]) {
    const changed = { ...release, ...change }
    assert.throws(() => checkTrigger(version, ref, { ...event, release: changed }))
    assert.throws(() => releaseAssets(version, changed))
  }
})

test('the four public assets must be unique, bounded and match GitHub digests', () => {
  const { setup } = releaseAssets(version, release)
  checkAsset(setup, bytes)
  assert.throws(() => checkAsset(setup, Buffer.alloc(bytes.length)))
  assert.throws(() => checkAsset(setup, Buffer.from('too short')))
  const assets = release.assets
  for (const changed of [assets.slice(0, 2), [...assets, setup]])
    assert.throws(() => releaseAssets(version, { ...release, assets: changed }))
  for (const change of [
    { state: 'new' },
    { digest: null },
    { size: 0 },
    { size: 400 * 1024 * 1024 },
    { browser_download_url: 'https://example.org/' + installer },
  ]) {
    assert.throws(() =>
      releaseAssets(version, { ...release, assets: [{ ...setup, ...change }, ...assets.slice(1)] }),
    )
  }
})

test('the signed Windows verifier binds every file and the exact build order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-manifest-'))
  try {
    mkdirSync(join(dir, 'resources'))
    const paths = ['.lab-build', 'Artifacts Lab.exe', 'resources/app.asar']
    for (const path of paths) writeFileSync(join(dir, path), path)
    const files = runtimeFiles(dir)
    const embedded = Buffer.from(
      'header' + paths.map((name) => sha(name) + '  ' + name + '\n').join('') + 'footer',
    )
    checkEmbeddedList(files, embedded)
    assert.throws(() => checkEmbeddedList(Object.fromEntries(Object.entries(files).reverse()), embedded))
    writeFileSync(join(dir, 'unexpected.txt'), 'extra')
    assert.throws(() => checkEmbeddedList(runtimeFiles(dir), embedded))
    rmSync(join(dir, 'unexpected.txt'))
    writeFileSync(join(dir, 'Artifacts Lab.exe'), 'changed')
    assert.throws(() => checkEmbeddedList(runtimeFiles(dir), embedded))
    rmSync(join(dir, 'resources/app.asar'))
    assert.throws(() => runtimeFiles(dir))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

const registry = {
  name: 'artifacts-lab',
  'dist-tags': { latest: version },
  versions: { [version]: { dist: { integrity: 'existing' } } },
}
test('retries are idempotent and a conflicting package or wrong registry fails closed', () => {
  assert.deepEqual(publicationPlan(version, 'existing', registry), { publish: false, tag: '' })
  assert.throws(() => publicationPlan(version, 'changed', registry))
  for (const change of [{ name: 'other' }, { 'dist-tags': {} }, { versions: {} }])
    assert.throws(() => publicationPlan('2.11.0', 'new', { ...registry, ...change }))
})

test('a late stable patch cannot roll back latest and version ordering is numeric', () => {
  for (const next of ['2.10.1', '2.11.0', '3.0.0'])
    assert.deepEqual(publicationPlan(next, 'new', registry), { publish: true, tag: 'latest' })
  for (const older of ['2.9.99', '1.99.0'])
    assert.deepEqual(publicationPlan(older, 'old', registry), { publish: true, tag: 'maintenance' })
  assert.throws(() => publicationPlan('3.0.0-rc.1', 'new', registry))
})
