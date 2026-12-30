// Controlled GitHub-shaped responses. No installer is executed or published here.
import { createHash, verify } from 'node:crypto'
import { updateKey } from '../src/core/update-key.ts'
import { execFileSync } from 'node:child_process'
import {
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
import { NtExecutable, NtExecutableResource } from 'resedit'
import { extractFile, listPackage } from '@electron/asar'
const stable = '286ca0900d25ef0215b142503ca9c756ccf97cc5'
const previous = '3.1.0'
const candidate = JSON.parse(readFileSync('out/build.json', 'utf8'))
assert.equal(candidate.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
assert.equal(candidate.githubRelease, true)
mkdirSync('.local', { recursive: true })
const root = mkdtempSync(resolve('.local', 'track2-'))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const paths = new Map()
function load(version) {
  const folder = resolve('release', version)
  const names = [
    'Artifacts-Lab-' + version + '-Setup-x64.exe',
    'SHA256SUMS.txt',
    'SHA256SUMS.txt.sig',
    'npm-runtime.sig',
  ]
  const assets = names.map((name) => {
    const path = join(folder, name)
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
  const last = load(previous)
  const upcoming = load(candidate.version)
  const bytes = (a) => readFileSync(paths.get(a.browser_download_url))
  const [installed, sumsBefore, signatureBefore] = last.assets
  const before = { version: previous, setup: installed, sums: sumsBefore, signature: signatureBefore }
  assert.ok(old.authentic(before, bytes(before.sums), bytes(before.signature)))
  await old.verifyInstaller(paths.get(before.setup.browser_download_url), before)
  const current = old.selectTrack([last, upcoming], previous)
  assert.equal(current?.version, candidate.version)
  assert.equal(host.selectRelease(upcoming, '1.2.2'), undefined)
  assert.equal(host.selectTrack([last, upcoming], candidate.version), undefined)
  const { setup, sums, signature } = current
  assert.ok(old.authentic(current, bytes(sums), bytes(signature)))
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
  assert.ok(
    verify('sha256', unpack('release.json'), updateKey, readFileSync(join(output, 'npm-runtime.sig'))),
  )
  assert.ok(verify('sha256', unpack('release.json'), unpack('publisher.pem'), unpack('runtime.sig')))
  assert.notEqual(unpack('publisher.pem').toString().trim(), updateKey.trim())
  assert.equal(JSON.parse(unpack('package.json')).private, true)
  assert.equal(sha(unpack('setup.exe')), setup.digest.slice(7))
  // A published Windows build can predate an npm-only launcher release.
  // Compare archived offline bytes with their immutable tag, and fresh builds with source.
  const archived = unpack('launcher.cjs')
  const launcher = readFileSync('packaging/launcher.cjs')
  if (!archived.equals(launcher)) {
    const tagged = execFileSync(
      'git',
      ['show', 'refs/tags/v' + candidate.version + ':packaging/launcher.cjs'],
      { windowsHide: true },
    )
    assert.deepEqual(archived, tagged)
    console.log('Checked the offline archive against the published Windows tag.')
  }
  console.log('The private npm transport embeds the same installer, runtime hashes and launcher.')
  // Check shipped content, independent of the development build directory.
  const asar = join(output, 'Windows', 'resources', 'app.asar')
  const packed = (...names) => extractFile(asar, join(...names))
  assert.equal(sha(readFileSync(asar)), candidate.files['resources/app.asar'])
  for (const file of ['gateway-reader.cjs', 'examples.json'])
    assert.equal(sha(packed('dist', file)), sha(readFileSync(join('dist', file))))
  // Windows can select a different image for each DPI. Check every RT_ICON
  // in the executable against the Lab artwork that the host itself loads.
  const ico = packed('dist', 'icons', 'lab.ico')
  const expectedIcons = []
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const entry = 6 + 16 * i
    const start = ico.readUInt32LE(entry + 12)
    expectedIcons.push(sha(ico.subarray(start, start + ico.readUInt32LE(entry + 8))))
  }
  assert.ok(expectedIcons.length)
  const hostExe = readFileSync(join(output, 'Windows', 'Artifacts Lab.exe'))
  assert.equal(sha(hostExe), candidate.files['Artifacts Lab.exe'])
  const resources = NtExecutableResource.from(NtExecutable.from(hostExe, { ignoreCert: true }))
  const embedded = resources.entries.filter((item) => item.type === 3)
  assert.deepEqual(embedded.map((item) => sha(Buffer.from(item.bin))).sort(), expectedIcons.sort())
  assert.equal(resources.entries.filter((item) => item.type === 14).length, 1)
  const native = JSON.parse(packed('dist', 'native.json'))
  assert.deepEqual(Object.keys(native).sort(), [
    'LabAudio.exe',
    'LabDevices.exe',
    'LabGateway.exe',
    'LabPc.exe',
    'LabPlayer.exe',
  ])
  for (const [file, hash] of Object.entries(native)) {
    assert.equal(sha(readFileSync(join(dirname(asar), file))), hash)
    assert.equal(candidate.files['resources/' + file], hash)
  }
  const meta = JSON.parse(packed('package.json'))
  assert.equal(meta.version, candidate.version)
  assert.equal(meta.githubRelease, true)
  const guide = packed('dist', 'ui', 'guide', 'guide.js')
  const lessons = JSON.parse(readFileSync('guide/lessons.json', 'utf8'))
  assert.equal(lessons.length, 11)
  assert.match(lessons[10][0][2], /Tune my PC/)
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
  assert.equal(await host.checkLatest(candidate.version), undefined)
  assert.deepEqual(await host.checkLatest(previous), current)
  assert.deepEqual(await old.checkLatest(previous), current)
  const cache = join(root, 'Updates')
  const progress = []
  const downloaded = await old.downloadUpdate(current, cache, (n) => progress.push(n))
  await old.verifyInstaller(downloaded, current)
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
    windowsIcons: embedded.length,
    narration: lessons.length,
    operations: registry.contracts.length,
    installer: setup.name,
    bytes: setup.size,
    digest: setup.digest,
    stable: before.version,
    selector: stable,
    results: [
      'prior shipped updater selected, downloaded and verified the signed patch',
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
  writeFileSync('evidence/release-' + candidate.version + '.json', JSON.stringify(evidence, null, 2))
  console.log(evidence)
} finally {
  globalThis.fetch = original
  if (dirname(root) === resolve('.local')) rmSync(root, { recursive: true, maxRetries: 3 })
}
