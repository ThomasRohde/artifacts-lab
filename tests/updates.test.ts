import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  selectRelease,
  selectTrack,
  releases,
  authentic,
  verifyInstaller,
  downloadUpdate,
  cleanUpdates,
  checkLatest,
} from '../src/core/updates'

const bytes = Buffer.from('synthetic setup')
const file = 'Artifacts-Lab-2.10.0-Setup-x64.exe'
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const sums = Buffer.from(hash(bytes) + '  ' + file + '\n')
const asset = (name: string, data: Buffer) => ({
  name,
  state: 'uploaded',
  digest: 'sha256:' + hash(data),
  size: data.length,
  browser_download_url: releases + '/download/v2.10.0/' + name,
})
const sample = {
  draft: false,
  prerelease: false,
  tag_name: 'v2.10.0',
  assets: [
    asset(file, bytes),
    asset('SHA256SUMS.txt', sums),
    asset('SHA256SUMS.txt.sig', Buffer.alloc(384)),
  ],
}
test('offer only a newer stable Windows release from this repository', () => {
  const read = (raw: unknown) => selectRelease(raw, '2.9.9')
  assert.equal(read(sample)?.version, '2.10.0')
  assert.equal(selectRelease(sample, '2.10.0'), undefined)
  assert.equal(selectRelease(sample, '3.0.0'), undefined)
  for (const override of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v2.10.0-beta.1' },
    { assets: sample.assets.slice(0, 2) },
    { assets: sample.assets.concat(sample.assets[0]) },
    ...[
      { browser_download_url: 'https://example.org/' + file },
      { digest: null },
      { size: 500000000 },
      { state: 'new' },
    ].map((change) => ({ assets: [{ ...sample.assets[0], ...change }, ...sample.assets.slice(1)] })),
  ])
    assert.throws(() => read({ ...sample, ...override }))
})
test('bind installer name and exact digest to the pinned publisher', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const signer = createSign('SHA256')
  signer.update(sums)
  const sig = signer.sign(privateKey)
  const candidate = selectRelease(
    { ...sample, assets: [...sample.assets.slice(0, 2), asset('SHA256SUMS.txt.sig', sig)] },
    '2.0.0',
  )!
  assert.ok(authentic(candidate, sums, sig, publicKey))
  assert.ok(!authentic(candidate, sums, sig))
  candidate.setup.digest = 'sha256:' + hash(Buffer.from('different installer'))
  assert.ok(!authentic(candidate, sums, sig, publicKey))
})
test('reject an unsafe redirect and stop before downloading an untrusted executable', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'artifacts-lab-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(null, { status: 302, headers: { location: 'https://example.org/download' } }),
  )
  await assert.rejects(checkLatest('2.0.0'), /redirect/)
  assert.equal(fetch.mock.callCount(), 1)
  fetch.mock.mockImplementation(
    async (url: unknown) =>
      new Response(String(url).endsWith('.sig') ? new Uint8Array(384) : new Uint8Array(sums)),
  )
  const candidate = selectRelease(sample, '2.0.0')!
  await assert.rejects(
    downloadUpdate(candidate, root, () => {}),
    /verification failed/,
  )
  assert.equal(fetch.mock.callCount(), 3)
  const path = join(root, file)
  assert.ok(!existsSync(path))
  writeFileSync(path, bytes)
  await verifyInstaller(path, candidate)
  writeFileSync(path, Buffer.alloc(bytes.length))
  await assert.rejects(verifyInstaller(path, candidate), /verification failed/)
  writeFileSync(join(root, 'keep.txt'), 'keep')
  cleanUpdates(root)
  assert.ok(!existsSync(path) && existsSync(join(root, 'keep.txt')))
})

test('same-major updates work off Latest and cannot move installed users onto another SDK', async (t) => {
  const list = [
    { ...sample, tag_name: 'v1.2.3', assets: [] },
    { ...sample, tag_name: 'v2.9.12', assets: [] },
    { ...sample, tag_name: 'v2.11.0', draft: true },
    { ...sample, tag_name: 'v2.12.0', prerelease: true },
    { ...sample, tag_name: 'v2.13.0-preview' },
    { ...sample, tag_name: 'v3.0.0' },
    sample,
  ]
  assert.equal(selectRelease(sample, '1.2.2'), undefined)
  assert.equal(selectTrack(list, '2.0.0')?.version, '2.10.0')
  assert.equal(selectTrack(list, '2.10.0'), undefined)
  assert.equal(selectTrack([sample], '1.2.2'), undefined)
  assert.throws(() => selectTrack([...list, sample], '2.0.0'))
  assert.throws(() => selectTrack([...list, { ...sample, tag_name: 'v2.15.0', assets: [] }], '2.0.0'))
  t.mock.method(globalThis, 'fetch', async (url: unknown) => {
    assert.equal(
      String(url),
      'https://api.github.com/repos/ThomasRohde/artifacts-lab/releases?per_page=50',
    )
    return Response.json(list)
  })
  assert.equal((await checkLatest('2.3.1'))?.version, '2.10.0')
})

test('only the SDK-compatible bridge can offer a newer major', () => {
  const clone = (version: string) => JSON.parse(JSON.stringify(sample).replaceAll('2.10.0', version))
  const next = clone('3.0.0')
  const patch = clone('2.3.2')
  const releases = [clone('4.0.0'), patch, next]
  assert.equal(selectTrack(releases, '2.3.1')?.version, '2.3.2')
  assert.equal(selectTrack(releases, '2.3.2')?.version, '3.0.0')
  assert.equal(selectTrack(releases, '3.0.0'), undefined)
  const bridge = clone('3.1.2')
  const candidates = [clone('5.0.0'), ...releases, bridge]
  assert.equal(selectTrack(candidates, '3.1.1')?.version, '3.1.2')
  assert.equal(selectTrack(candidates, '3.1.2')?.version, '4.0.0')
  assert.equal(selectTrack([bridge, { ...clone('4.0.0'), prerelease: true }], '3.1.2'), undefined)
  assert.equal(selectTrack([bridge, { ...clone('4.0.0'), draft: true }], '3.1.2'), undefined)
  assert.equal(selectTrack(candidates, '4.0.0'), undefined)
  assert.throws(() => selectTrack([bridge, { ...clone('4.0.0'), assets: [] }], '3.1.2'))
  assert.equal(selectTrack([next], '2.3.1'), undefined)
  assert.equal(selectTrack([{ ...next, prerelease: true }], '2.3.2'), undefined)
  assert.equal(selectRelease(clone('4.0.0'), '2.3.2'), undefined)
  assert.throws(() => selectTrack([{ ...next, assets: [] }, patch], '2.3.2'))
})
