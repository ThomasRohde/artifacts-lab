// Controlled GitHub-shaped responses. No installer is executed or published here.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readFileSync,
  mkdtempSync,
  statSync,
  writeFileSync,
  createReadStream,
  mkdirSync,
  rmSync,
  readdirSync,
} from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Readable } from 'node:stream'
import assert from 'node:assert/strict'
import * as host from '../src/core/updates.ts'
import { extractFile, listPackage } from '@electron/asar'
const stable = 'c3e889662b4ee459ebdfb7f085d55cbb4af8440f'
const candidate = JSON.parse(readFileSync('out/build.json', 'utf8'))
assert.equal(candidate.version, '2.0.0')
assert.equal(candidate.githubRelease, true)
mkdirSync('.local', { recursive: true })
const root = mkdtempSync(resolve('.local', 'track2-'))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = new Map()
function load(version) {
  const folder = resolve('release', version)
  const names = [
    'Artifacts-Lab-' + version + (version === '1.2.2' ? '-Setup.exe' : '-Setup-x64.exe'),
    'SHA256SUMS.txt',
    'SHA256SUMS.txt.sig',
  ]
  const assets = names.map((name) => {
    let path = join(folder, name)
    if (!existsSync(path) && version === '1.2.2' && name.endsWith('.exe'))
      path = resolve('release', name)
    const url = host.releases + '/download/v' + version + '/' + name
    paths.set(url, path)
    return {
      name,
      browser_download_url: url,
      digest: 'sha256:' + sha(readFileSync(path)),
      size: statSync(path).size,
      state: 'uploaded',
    }
  })
  return { draft: false, prerelease: false, tag_name: 'v' + version, assets }
}
const original = globalThis.fetch
try {
  for (const name of ['updates.ts', 'update-key.ts']) {
    writeFileSync(
      join(root, name),
      execFileSync('git', ['show', stable + ':src/core/' + name], { windowsHide: true }),
      { flag: 'wx' },
    )
  }
  const old = await import(pathToFileURL(join(root, 'updates.ts')).href)
  const last = load('1.2.2'),
    upcoming = load(candidate.version)
  const before = old.selectRelease(last, '1.2.1')
  const bytes = (a) => readFileSync(paths.get(a.browser_download_url))
  assert.ok(old.authentic(before, bytes(before.sums), bytes(before.signature)))
  await old.verifyInstaller(paths.get(before.setup.browser_download_url), before)
  assert.throws(() => old.selectRelease(upcoming, '1.2.2'))
  const counterexample = structuredClone(upcoming)
  const legacyName = counterexample.assets[0]
  legacyName.name = legacyName.name.replace('-x64', '')
  legacyName.browser_download_url = legacyName.browser_download_url.replace('-x64', '')
  assert.equal(old.selectRelease(counterexample, '1.2.2').version, '2.0.0')
  assert.equal(host.selectRelease(upcoming, '1.2.2'), undefined)
  assert.equal(host.selectTrack([last, upcoming], candidate.version), undefined)
  console.log(
    'The signed stable release verified. The actual 1.2.2 selector rejected the new asset name but would accept the old naming pattern across majors.',
  )
  // The candidate is the very first 2.x. Exercise its bytes directly without inventing a lower 2.x.
  const [setup, sums, signature] = upcoming.assets
  const current = { version: candidate.version, setup, sums, signature }
  assert.ok(host.authentic(current, bytes(sums), bytes(signature)))
  await host.verifyInstaller(paths.get(setup.browser_download_url), current)
  const tgz = 'artifacts-lab-' + candidate.version + '.tgz'
  const output = resolve('release', candidate.version)
  const tar = join(output, tgz)
  assert.equal(
    readFileSync(join(output, 'LOCAL-SHA256SUMS.txt'), 'utf8'),
    sha(readFileSync(tar)) + '  ' + tgz + '\n',
  )
  const unpack = (name) =>
    execFileSync('tar.exe', ['-xOf', tar, 'package/' + name], {
      maxBuffer: 350 * 1024 * 1024,
      windowsHide: true,
    })
  assert.deepEqual(JSON.parse(unpack('release.json')), { ...candidate, sha256: setup.digest.slice(7) })
  assert.equal(JSON.parse(unpack('package.json')).private, true)
  assert.equal(sha(unpack('setup.exe')), setup.digest.slice(7))
  assert.deepEqual(unpack('launcher.cjs'), readFileSync('packaging/launcher.cjs'))
  console.log('The private npm transport embeds the same installer, runtime hashes and launcher.')
  // Check shipped content, independent of the development build directory.
  const asar = join(output, 'Windows', 'resources', 'app.asar')
  const packed = (...names) => extractFile(asar, join(...names))
  assert.equal(sha(readFileSync(asar)), candidate.files['resources/app.asar'])
  const meta = JSON.parse(packed('package.json'))
  assert.equal(meta.version, candidate.version)
  assert.equal(meta.githubRelease, true)
  const guide = packed('dist', 'ui', 'guide', 'guide.js')
  const lessons = JSON.parse(readFileSync('guide/lessons.json', 'utf8'))
  assert.equal(lessons.length, 9)
  for (const index of lessons.keys()) {
    const audio = readFileSync('guide/' + index + '.ogg')
    assert.ok(
      audio.length > 5000 && guide.includes(audio.toString('base64')),
      'Missing narration ' + index,
    )
  }
  for (const name of ['pdf.mjs', 'pdf.worker.mjs', 'reader.js'])
    assert.ok(packed('dist', 'reader', name).length > 100)
  assert.equal(sha(packed('dist', 'potion8.q8')), sha(readFileSync('models/potion8.q8')))
  const registry = JSON.parse(packed('dist', 'catalog.json'))
  assert.deepEqual(registry, JSON.parse(readFileSync('docs/catalog.json', 'utf8')))
  assert.ok(packed('dist', 'semantic.cjs').length > 1000)
  assert.equal(
    listPackage(asar).some((name) =>
      /(?:^|[\\/])(?:\.local|\.git|\.env|\.npmrc|evidence|Profiles|tests|guest-test\.cjs)(?:[\\/]|$)|\.(?:dpapi|pem|sqlite|key|pfx|artifact\.json)$/i.test(
        name,
      ),
    ),
    false,
  )
  let fault = ''
  const redirect = 'https://release-assets.githubusercontent.com/'
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, 'manual')
    if (url === 'https://api.github.com/repos/ThomasRohde/artifacts-lab/releases?per_page=50')
      return Response.json([upcoming, last])
    if (url === 'https://api.github.com/repos/ThomasRohde/artifacts-lab/releases/latest')
      return Response.json(last)
    if (paths.has(url))
      return new Response(null, {
        status: 302,
        headers: { location: redirect + encodeURIComponent(url) },
      })
    assert.ok(url.startsWith(redirect))
    const source = decodeURIComponent(url.slice(redirect.length))
    const file = paths.get(source)
    assert.ok(file)
    if (source === signature.browser_download_url && fault === 'signature') {
      const wrong = readFileSync(file)
      wrong[3] ^= 1
      return new Response(wrong)
    }
    if (source === setup.browser_download_url && fault === 'install') {
      const changed = readFileSync(file)
      changed[changed.length - 4] ^= 1
      return new Response(changed)
    }
    return new Response(Readable.toWeb(createReadStream(file)))
  }
  assert.equal(await host.checkLatest('2.0.0'), undefined)
  assert.equal(await old.checkLatest('1.2.2'), undefined)
  const cache = join(root, 'Updates')
  const progress = []
  const downloaded = await host.downloadUpdate(current, cache, (n) => progress.push(n))
  assert.equal(progress.at(-1), 100)
  await host.verifyInstaller(downloaded, current)
  writeFileSync(downloaded, 'changed')
  await assert.rejects(host.verifyInstaller(downloaded, current), /Wrong installer/)
  host.cleanUpdates(cache)
  for (fault of ['signature', 'install']) {
    await assert.rejects(
      host.downloadUpdate(current, cache, () => {}),
      fault === 'signature' ? /Publisher verification/ : /Installer verification/,
    )
    assert.deepEqual(readdirSync(cache), [])
  }
  const evidence = {
    build: candidate.build,
    host: candidate.version,
    narration: lessons.length,
    operations: registry.contracts.length,
    installer: setup.name,
    bytes: setup.size,
    digest: setup.digest,
    stable: before.version,
    selector: stable,
    results: [
      'signed manifests',
      'shipped narration, reader, model, checker and catalogue matched',
      'major separation',
      'offline npm payload equality',
      'controlled redirect and streaming download',
      'tampered signature rejected',
      'modified installer rejected',
      'changed file rejected before launch',
      'failed download cleaned up',
    ],
  }
  mkdirSync('evidence', { recursive: true })
  writeFileSync('evidence/release-2.json', JSON.stringify(evidence, null, 2))
  console.log(evidence)
} finally {
  globalThis.fetch = original
  if (dirname(root) === resolve('.local')) rmSync(root, { recursive: true, maxRetries: 3 })
}
