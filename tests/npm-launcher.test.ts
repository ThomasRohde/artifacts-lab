import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createSign, generateKeyPairSync } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  existsSync,
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  mkdirSync,
  linkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { entryPoint, hostArgs, checkProfilePaths } from '../src/core/launch'
import { releases } from '../src/core/updates'

const { signedAsset, downloadSetup } = createRequire(import.meta.url)('../scripts/github-asset.cjs')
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

test('Release tooling binds the GitHub asset name and exact setup digest to the publisher', () => {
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

test('Release tooling follows only GitHub asset redirects, bounds response sizes and cleans up', async (t) => {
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

const launcher = createRequire(import.meta.url)('../packaging/launcher.cjs')
const platform = '@trohde/artifacts-lab-win32-x64'

test('launcher and desktop agree on the profile before any profile lookup', () => {
  const good: [string[], string][] = [
    [[], 'Personal'],
    [['--profile', 'work'], 'Work'],
    [['--profile=work'], 'Work'],
    [['--profile', 'Personal'], 'Personal'],
  ]
  for (const [args, profile] of good) {
    assert.equal(launcher.profileOf(args), profile)
    assert.deepEqual(entryPoint(args), { profile, npm: false })
  }
  for (const args of [
    ['--profile'],
    ['--profile', ''],
    ['--profile='],
    ['--profile', 'unknown'],
    ['--profile=work', '--profile=work'],
    ['--profile', 'work', '--profile=personal'],
    ['-profile=work'],
  ]) {
    assert.throws(() => launcher.profileOf(args))
    assert.throws(() => entryPoint(args))
  }
  for (const arg of ['--registry', '--lab-profile=Work', 'anything', '--lab-source=npm'])
    assert.throws(() => launcher.profileOf([arg]))
  assert.deepEqual(entryPoint(hostArgs('Work', true)), { profile: 'Work', npm: true })
  assert.throws(() => entryPoint(['--lab-profile=Work', '--profile=personal']))
  assert.throws(() => entryPoint(['--lab-source=github']))
})

test('npm entry point has no network, package manager or downloader dependency', () => {
  const source = readFileSync('packaging/launcher.cjs', 'utf8')
  assert.doesNotMatch(
    source,
    /\b(?:fetch|https?|XMLHttpRequest|WebSocket|curl|wget|downloadSetup|powershell|import|eval|postinstall)\b/i,
  )
  assert.deepEqual([...source.matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]).sort(), [
    'node:child_process',
    'node:crypto',
    'node:fs',
    'node:os',
    'node:path',
    'node:timers/promises',
  ])
  assert.equal((source.match(/\bspawn(?:Sync)?\(/g) || []).length, 3)
  assert.match(source, /spawnSync\(cli,/)
  assert.match(source, /resources\/LabGateway\.exe/)
  assert.match(source, /spawnSync\(setup,/)
  assert.match(source, /spawn\(join\(runtime, executable\)/)
})

test('only the named library can gate startup and linked database files fail closed', () => {
  const base = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-guard-'))
  try {
    const personal = join(base, 'Profiles', 'Personal'),
      work = join(base, 'Profiles', 'Work')
    mkdirSync(personal, { recursive: true })
    writeFileSync(join(personal, 'host-version.txt'), '99.0.0')
    launcher.checkProfile(work, '2.3.0')
    assert.throws(() => launcher.checkProfile(personal, '2.3.0'), /99.0.0/)
    assert.equal(existsSync(work), false)
    mkdirSync(work)
    linkSync(join(personal, 'host-version.txt'), join(work, 'library.sqlite'))
    assert.throws(() => checkProfilePaths(base, 'Work'), /Linked files/)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('publisher signature binds package pair, version, setup and all files before execution', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ArtifactsLab-test-pair-'))
  try {
    const dir = join(root, platform)
    mkdirSync(dir, { recursive: true })
    const version = '2.3.0'
    const pkg = { name: 'artifacts-lab', version, dependencies: { [platform]: version } }
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
    writeFileSync(join(root, 'publisher.pem'), publicKey)
    const meta = (v: string) =>
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: platform, version: v }))
    const files = { 'Artifacts Lab.exe': sha256, '.lab-build': sha256, 'resources/app.asar': sha256 }
    function issue(entries: Record<string, string>) {
      const build =
        version + '-' + createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0, 12)
      const list = JSON.stringify({ version, files: entries, build, sha256, githubRelease: true })
      writeFileSync(join(dir, 'release.json'), list)
      writeFileSync(join(dir, 'runtime.sig'), createSign('SHA256').update(list).sign(privateKey))
    }
    meta(version)
    issue(files)
    const release = launcher.manifest(root, dir)
    assert.deepEqual(release.files, files)
    meta('2.3.1')
    assert.throws(() => launcher.manifest(root, dir), /Mismatched/)
    meta(version)
    writeFileSync(join(dir, 'runtime.sig'), Buffer.alloc(256))
    assert.throws(() => launcher.manifest(root, dir), /verification/)
    for (const path of [
      '../escape',
      'C:/data',
      'bad\\path',
      'nul.txt',
      'x.',
      'aaa:ads',
      'resources/App.asar',
    ]) {
      issue({ ...files, [path]: sha256 })
      assert.throws(() => launcher.manifest(root, dir))
    }
    writeFileSync(join(dir, 'setup.exe'), Buffer.alloc(bytes.length))
    await assert.rejects(launcher.provision(dir, release, {}, root), /verification/)
    const runtime = join(root, 'desktop')
    mkdirSync(join(runtime, 'resources'), { recursive: true })
    await assert.rejects(launcher.verifyRuntime(runtime, files))
    for (const name of Object.keys(files)) writeFileSync(join(runtime, name), bytes)
    await launcher.verifyRuntime(runtime, files)
    writeFileSync(join(runtime, 'resources/app.asar'), 'changed')
    await assert.rejects(launcher.verifyRuntime(runtime, files))
    writeFileSync(join(runtime, 'resources/app.asar'), bytes)
    mkdirSync(join(runtime, 'unexpected'))
    await assert.rejects(launcher.verifyRuntime(runtime, files))
    rmSync(join(runtime, 'unexpected'), { recursive: true })
    linkSync(join(runtime, 'Artifacts Lab.exe'), join(root, 'other'))
    await assert.rejects(launcher.verifyRuntime(runtime, files))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
