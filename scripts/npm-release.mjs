// Release checks have no npm dependencies and never run the downloaded installer.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, verify } from 'node:crypto'
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { updateKey } from '../src/core/update-key.ts'
import { downloadSetup, signedAsset } from './github-asset.cjs'

export const repository = 'https://github.com/ThomasRohde/artifacts-lab'
export const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const sha = (data) => createHash('sha256').update(data).digest('hex')

export function checkTrigger(version, ref, event) {
  assert.match(version, stable)
  assert.ok(['published', 'released'].includes(event.action))
  assert.equal(ref, 'refs/tags/v' + version)
  assert.equal(event.release.tag_name, 'v' + version)
  assert.equal(event.release.draft, false)
  assert.equal(event.release.prerelease, false)
}

export function releaseAssets(version, remote) {
  assert.match(version, stable)
  assert.equal(remote.tag_name, 'v' + version)
  assert.equal(remote.draft, false)
  assert.equal(remote.prerelease, false)
  const base = repository + '/releases/download/v' + version + '/'
  function asset(name, limit) {
    const matches = remote.assets.filter((entry) => entry.name === name)
    assert.equal(matches.length, 1, 'Expected exactly one ' + name)
    const [entry] = matches
    assert.equal(entry.state, 'uploaded')
    assert.equal(entry.browser_download_url, base + name)
    assert.ok(Number.isSafeInteger(entry.size) && entry.size > 0 && entry.size <= limit)
    assert.match(entry.digest, /^sha256:[0-9a-f]{64}$/)
    return entry
  }
  return {
    setup: asset('Artifacts-Lab-' + version + '-Setup-x64.exe', 350 * 1024 * 1024),
    sums: asset('SHA256SUMS.txt', 1024),
    signature: asset('SHA256SUMS.txt.sig', 1024),
    runtime: asset('npm-runtime.sig', 1024),
  }
}

export function checkAsset(entry, bytes) {
  assert.equal(bytes.length, entry.size, entry.name + ' size')
  assert.equal('sha256:' + sha(bytes), entry.digest, entry.name + ' digest')
  return bytes
}

// The only redirects accepted for public assets are GitHub's download service.
async function smallAsset(entry) {
  const signal = AbortSignal.timeout(60000)
  const options = { signal, redirect: 'manual', credentials: 'omit' }
  let response = await fetch(entry.browser_download_url, options)
  if (response.status === 302) {
    await response.body?.cancel()
    const url = new URL(response.headers.get('location') || '')
    assert.equal(url.origin, 'https://release-assets.githubusercontent.com')
    assert.ok(!url.username && !url.password)
    response = await fetch(url, { ...options, redirect: 'error' })
  }
  assert.equal(response.status, 200, entry.name)
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    assert.ok(length <= entry.size, entry.name + ' oversized')
    chunks.push(chunk)
  }
  return checkAsset(entry, Buffer.concat(chunks))
}

export async function signedRelease(version) {
  assert.match(version, stable)
  const response = await fetch(
    'https://api.github.com/repos/ThomasRohde/artifacts-lab/releases/tags/v' + version,
    {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { 'User-Agent': 'Artifacts-Lab-Packager' },
    },
  )
  assert.equal(response.status, 200, 'Could not verify the public release')
  const { setup, sums, signature, runtime } = releaseAssets(version, await response.json())
  const [checksum, sig, runtimeSignature] = await Promise.all([sums, signature, runtime].map(smallAsset))
  assert.ok(verify('sha256', checksum, updateKey, sig), 'Expected a signed release checksum')
  const sha256 = setup.digest.slice('sha256:'.length)
  assert.deepEqual(checksum, Buffer.from(sha256 + '  ' + setup.name + '\n'))
  const metadata = {
    runtimeSignature,
    version,
    sha256,
    download: { size: setup.size, signature: sig.toString('base64'), publicKey: updateKey },
  }
  assert.equal(signedAsset(metadata), setup.browser_download_url)
  return metadata
}

export function runtimeFiles(payload) {
  const files = {}
  function collect(dir, prefix) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name)
      assert.match(entry.name, /^[\w. -]+$/)
      assert.ok(!entry.name.includes('..') && !entry.isSymbolicLink())
      if (entry.isDirectory()) collect(file, prefix + entry.name + '/')
      else {
        assert.ok(entry.isFile())
        files[prefix + entry.name] = sha(readFileSync(file))
      }
    }
  }
  collect(payload, '')
  for (const name of ['.lab-build', 'Artifacts Lab.exe', 'resources/app.asar'])
    assert.ok(Object.hasOwn(files, name), 'Missing ' + name)
  return files
}

// Setup and assemble.mjs use the same Windows directory order. Check that the entire
// reconstructed list is also embedded in the signed setup verifier before using it.
export function checkEmbeddedList(files, verifier) {
  const expected = Object.entries(files)
    .map(([name, hash]) => hash + '  ' + name + '\n')
    .join('')
  assert.ok(expected && verifier.includes(Buffer.from(expected)), 'Embedded runtime manifest mismatch')
}

export async function fetchInstaller(metadata, path) {
  await downloadSetup(metadata, (setup) => {
    assert.equal(sha(readFileSync(setup)), metadata.sha256, 'Installer digest mismatch')
    copyFileSync(setup, path)
  })
}

export function extractFiles(setup) {
  assert.equal(process.platform, 'win32')
  const dir = mkdtempSync(join(tmpdir(), 'ArtifactsLab-extract-'))
  try {
    execFileSync(join(process.env.ProgramFiles, '7-Zip', '7z.exe'), ['x', '-y', '-o' + dir, setup], {
      windowsHide: true,
    })
    const roots = readdirSync(dir, { withFileTypes: true }).filter(
      (entry) => entry.isDirectory() && /^\$_\d+_$/.test(entry.name),
    )
    assert.equal(roots.length, 1, 'Expected one NSIS payload')
    const files = runtimeFiles(join(dir, roots[0].name))
    checkEmbeddedList(files, readFileSync(join(dir, '$PLUGINSDIR', 'VerifyRuntime.exe')))
    return files
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}

export function publicationPlan(version, integrity, registry, name = 'artifacts-lab') {
  assert.match(version, stable)
  assert.ok(['artifacts-lab', '@trohde/artifacts-lab-win32-x64'].includes(name))
  assert.equal(registry.name, name)
  const latest = registry['dist-tags'].latest
  assert.match(latest, stable)
  assert.ok(Object.hasOwn(registry.versions, latest))
  if (Object.hasOwn(registry.versions, version)) {
    assert.equal(registry.versions[version].dist.integrity, integrity, 'Published archive differs')
    return { publish: false, tag: '' }
  }
  // Late maintenance releases must never move the default npx version backwards.
  const current = latest.split('.').map(BigInt)
  const parts = version.split('.').map(BigInt)
  const diff = parts.findIndex((part, i) => part !== current[i])
  assert.notEqual(diff, -1)
  return { publish: true, tag: parts[diff] > current[diff] ? 'latest' : 'maintenance' }
}
