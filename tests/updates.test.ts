import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  selectRelease,
  releases,
  authentic,
  verifyInstaller,
  downloadUpdate,
  cleanUpdates,
  checkLatest,
} from '../src/core/updates'

const bytes = Buffer.from('synthetic setup')
const file = 'Artifacts-Lab-1.10.0-Setup.exe'
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const sums = Buffer.from(hash(bytes) + '  ' + file + '\n')
const asset = (name: string, data: Buffer) => ({
  name,
  state: 'uploaded',
  digest: 'sha256:' + hash(data),
  size: data.length,
  browser_download_url: releases + '/download/v1.10.0/' + name,
})
const sample = {
  draft: false,
  prerelease: false,
  tag_name: 'v1.10.0',
  assets: [
    asset(file, bytes),
    asset('SHA256SUMS.txt', sums),
    asset('SHA256SUMS.txt.sig', Buffer.alloc(384)),
  ],
}
test('offer only a newer stable Windows release from this repository', () => {
  const read = (raw: unknown) => selectRelease(raw, '1.9.9')
  assert.equal(read(sample)?.version, '1.10.0')
  assert.equal(selectRelease(sample, '1.10.0'), undefined)
  assert.equal(selectRelease(sample, '2.0.0'), undefined)
  for (const override of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v1.10.0-beta.1' },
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
    '1.0.0',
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
  await assert.rejects(checkLatest('1.0.0'), /redirect/)
  assert.equal(fetch.mock.callCount(), 1)
  fetch.mock.mockImplementation(
    async (url: unknown) =>
      new Response(String(url).endsWith('.sig') ? new Uint8Array(384) : new Uint8Array(sums)),
  )
  const candidate = selectRelease(sample, '1.0.0')!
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
