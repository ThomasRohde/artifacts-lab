import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  existsSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  copyFileSync,
  rmSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { releases } from '../src/core/updates'

const { signedAsset, downloadSetup } = createRequire(import.meta.url)('../packaging/download.cjs')
const bytes = Buffer.from('synthetic installer bytes')
const sha256 = createHash('sha256').update(bytes).digest('hex')
const filename = 'Artifacts-Lab-2.2.0-Setup-x64.exe'
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})
const signature = createSign('SHA256')
  .update(sha256 + '  ' + filename + '\n')
  .sign(privateKey, 'base64')
const download = { publicKey, signature, size: bytes.length }
const metadata = { download, sha256, version: '2.2.0' }

test('npm binds the GitHub asset name and exact setup digest to the publisher', () => {
  assert.equal(signedAsset(metadata), releases + '/download/v2.2.0/' + filename)
  for (const change of [
    { version: '../local' },
    { version: '2.3.0' },
    { sha256: '0'.repeat(64) },
    { download: { ...download, signature: '' } },
    { download: { ...download, size: 400 * 1024 * 1024 } },
  ])
    assert.throws(() => signedAsset({ ...metadata, ...change }))
})

test('npm follows only GitHub asset redirects, bounds response sizes and cleans up', async (t) => {
  const target = 'https://release-assets.githubusercontent.com/fixture'
  let destination = target
  let body = bytes
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    requests++
    assert.equal(opts.redirect, 'manual')
    assert.equal(opts.credentials, 'omit')
    if (url === signedAsset(metadata)) return Response.redirect(destination)
    assert.equal(url, target)
    return new Response(new Uint8Array(body))
  })
  let path = ''
  await downloadSetup(metadata, (setup: string) => {
    path = setup
    assert.deepEqual(readFileSync(path), bytes)
  })
  assert.equal(requests, 2)
  assert.ok(path && !existsSync(dirname(path)))
  await assert.rejects(
    downloadSetup(metadata, (setup: string) => {
      path = setup
      throw Error('provision failed')
    }),
    /provision failed/,
  )
  assert.ok(!existsSync(dirname(path)))
  for (body of [Buffer.concat([bytes, bytes]), bytes.subarray(1)])
    await assert.rejects(downloadSetup(metadata, assert.fail), /download size|Incomplete/)
  requests = 0
  for (destination of [
    'https://example.org/fixture',
    'http://release-assets.githubusercontent.com/fixture',
  ])
    await assert.rejects(downloadSetup(metadata, assert.fail), /redirect/)
  assert.equal(requests, 2)
})

test(
  'npm launcher rejects a same-size modified installer before starting setup on Windows',
  {
    skip: process.platform !== 'win32' || process.arch !== 'x64',
  },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-npm-'))
    try {
      const files = { 'Artifacts Lab.exe': sha256 }
      const build =
        '2.2.0-' + createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12)
      writeFileSync(join(root, 'release.json'), JSON.stringify({ ...metadata, files, build }))
      for (const name of ['launcher.cjs', 'download.cjs'])
        copyFileSync(join('packaging', name), join(root, name))
      writeFileSync(
        join(root, 'fixture.cjs'),
        'globalThis.fetch = async () => new Response(new Uint8Array(' + bytes.length + '))',
      )
      const child = spawnSync(process.execPath, ['--require', './fixture.cjs', 'launcher.cjs'], {
        cwd: root,
        windowsHide: true,
        timeout: 15000,
        encoding: 'utf8',
        env: { ...process.env, ARTIFACTS_LAB_TEST_ROOT: root },
      })
      assert.equal(child.status, 1)
      assert.match(child.stderr, /Setup failed verification/)
      assert.doesNotMatch(child.stdout, /Preparing Artifacts Lab/)
      assert.deepEqual(readdirSync(root).sort(), [
        'download.cjs',
        'fixture.cjs',
        'launcher.cjs',
        'release.json',
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  },
)
