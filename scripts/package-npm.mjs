// Produce only from a reviewed, signed installer. The public workflow rebuilds
// this pair from the four release assets, without a source build or npm install.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, verify } from 'node:crypto'
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { updateKey } from '../src/core/update-key.ts'
import {
  checkTrigger,
  extractFiles,
  fetchInstaller,
  publicationPlan,
  repository,
  sha,
  signedRelease,
  stable,
} from './npm-release.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const fromGitHub = process.argv.includes('--from-github')
const baseline = process.argv.includes('--test-baseline')
const version = baseline ? '2.2.999' : pkg.version
const platform = '@trohde/artifacts-lab-win32-x64'
assert.equal(pkg.private, true)
assert.equal(pkg.name, 'artifacts-lab')
assert.match(version, stable)
if (baseline) assert.ok(!fromGitHub && version !== pkg.version)
if (process.env.GITHUB_ACTIONS) {
  assert.equal(process.env.GITHUB_REPOSITORY, 'ThomasRohde/artifacts-lab')
  if (process.env.GITHUB_EVENT_NAME === 'release' && !baseline) {
    assert.ok(fromGitHub)
    checkTrigger(
      version,
      process.env.GITHUB_REF,
      JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')),
    )
  } else assert.ok(baseline || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch')
}
const release = join(root, 'release', version)
const base = join(release, 'npm')
const temp = join(root, 'out')
mkdirSync(temp, { recursive: true })
mkdirSync(base, { recursive: true })
const work = mkdtempSync(join(temp, 'registry-'))
const output = mkdtempSync(join(base, 'candidate-'))
const windows = 'Artifacts-Lab-' + version + '-Setup-x64.exe'
const cli =
  process.env.npm_execpath || resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
const text = (name) => readFileSync(join(root, name), 'utf8').replaceAll('\r\n', '\n').trimEnd() + '\n'
const license = text('LICENSE')
const common = {
  version,
  author: 'Thomas Klok Rohde',
  license: pkg.license,
  homepage: repository + '#readme',
  repository: { type: 'git', url: 'git+' + repository + '.git' },
  bugs: { url: repository + '/issues' },
  engines: { node: '>=22' },
  publishConfig: { access: 'public' },
  ...(baseline ? { private: true, publishConfig: { access: 'restricted' } } : {}),
}

function pack(meta, entries) {
  const stage = join(work, meta.name)
  mkdirSync(stage, { recursive: true })
  const files = { 'package.json': JSON.stringify(meta, null, 2) + '\n', LICENSE: license, ...entries }
  for (const [name, bytes] of Object.entries(files)) {
    if (name === 'setup.exe') copyFileSync(bytes, join(stage, name))
    else writeFileSync(join(stage, name), bytes)
  }
  const [info] = JSON.parse(
    execFileSync(
      process.execPath,
      [cli, 'pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', output],
      { cwd: stage, encoding: 'utf8', windowsHide: true },
    ),
  )
  const expected = Object.keys(files).sort()
  assert.equal(info.name, meta.name)
  assert.equal(info.version, version)
  assert.equal(info.filename, meta.name.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz')
  assert.deepEqual(info.files.map((e) => e.path).sort(), expected)
  const tarball = join(output, info.filename)
  const tar = (args) => execFileSync('tar.exe', args, { windowsHide: true, encoding: 'utf8' })
  assert.deepEqual(
    tar(['-tf', tarball]).trim().split(/\r?\n/).sort(),
    expected.map((n) => 'package/' + n),
  )
  // Check every packed byte, independently of npm's dry-run inventory.
  const extracted = mkdtempSync(join(work, 'packed-'))
  tar(['-xf', tarball, '-C', extracted])
  for (const name of expected) {
    const file = join(extracted, 'package', name)
    assert.ok(statSync(file).isFile())
    assert.equal(sha(readFileSync(file)), sha(readFileSync(join(stage, name))), name)
  }
  const integrity = 'sha512-' + createHash('sha512').update(readFileSync(tarball)).digest('base64')
  assert.equal(info.integrity, integrity)
  assert.ok(info.size < (meta.name === platform ? 350 * 1024 * 1024 : 128 * 1024))
  return {
    name: meta.name,
    version,
    filename: info.filename,
    files: expected,
    integrity,
    bytes: info.size,
    unpacked: info.unpackedSize,
  }
}

async function prepare() {
  let key = updateKey,
    setup = join(release, windows),
    signature
  if (fromGitHub) {
    const remote = await signedRelease(version)
    signature = remote.runtimeSignature
    setup = join(work, windows)
    await fetchInstaller(remote, setup)
  } else if (baseline) {
    // The test baseline is never authorized for publication. It carries an
    // ephemeral test key from the private build fixture and is marked private.
    const archive = join(release, 'artifacts-lab-' + version + '.tgz')
    const entry = (file) =>
      execFileSync('tar.exe', ['-xOf', archive, 'package/' + file], { windowsHide: true })
    assert.equal(JSON.parse(entry('package.json')).private, true)
    signature = entry('runtime.sig')
    key = entry('publisher.pem').toString('utf8')
    assert.notEqual(key.trim(), updateKey.trim())
  } else {
    signature = readFileSync(join(release, 'npm-runtime.sig'))
    const sums = readFileSync(join(release, 'SHA256SUMS.txt'))
    assert.ok(
      verify('sha256', sums, key, readFileSync(join(release, 'SHA256SUMS.txt.sig'))),
      'Unsigned installer',
    )
    assert.deepEqual(sums, Buffer.from(sha(readFileSync(setup)) + '  ' + windows + '\n'))
  }
  const sha256 = sha(readFileSync(setup))
  const files = extractFiles(setup)
  const build = version + '-' + sha(JSON.stringify(files)).slice(0, 12)
  const manifest = Buffer.from(
    JSON.stringify({ build, version, files, githubRelease: true, sha256 }, null, 2),
  )
  assert.ok(verify('sha256', manifest, key, signature), 'Signed runtime list mismatch')
  const payload = pack(
    {
      name: platform,
      ...common,
      description: 'Verified Windows x64 desktop payload for Artifacts Lab.',
      os: ['win32'],
      cpu: ['x64'],
      files: ['setup.exe', 'runtime.sig', 'release.json'],
    },
    {
      'README.md': text('packaging/Windows.md').replaceAll('{{version}}', version),
      'setup.exe': setup,
      'release.json': manifest,
      'runtime.sig': signature,
    },
  )
  const launcher = pack(
    {
      name: pkg.name,
      ...common,
      description: pkg.description,
      keywords: [
        'windows',
        'electron',
        'desktop',
        'coding-agents',
        'codex',
        'claude-code',
        'github-copilot',
        'antigravity',
      ],
      bin: { 'artifacts-lab': 'launcher.cjs' },
      files: ['launcher.cjs', 'publisher.pem'],
      dependencies: { [platform]: version },
    },
    {
      'README.md': text('packaging/README.md').replaceAll('{{version}}', version),
      'launcher.cjs': text('packaging/launcher.cjs'),
      'publisher.pem': key.trim() + '\n',
    },
  )
  assert.deepEqual(readdirSync(output).sort(), [launcher.filename, payload.filename].sort())
  const receipt = { version, build, sha256, launcher, payload }
  writeFileSync(join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n')
  console.log({ ...receipt, output })
  if (!process.env.GITHUB_ACTIONS) return
  const outputs = {
    version,
    folder: relative(root, output).replaceAll('\\', '/'),
    launcher: launcher.integrity,
    payload: payload.integrity,
  }
  if (fromGitHub) {
    for (const [prefix, pack] of Object.entries({ launcher, payload })) {
      const response = await fetch('https://registry.npmjs.org/' + pack.name.replace('/', '%2f'), {
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: { 'Cache-Control': 'no-cache' },
      })
      assert.equal(response.status, 200, 'Expected an existing npm package owned by the publisher')
      const registry = await response.json()
      assert.ok(
        registry.maintainers?.some((m) => m.name === 'trohde'),
        'Check the npm owner',
      )
      const plan = publicationPlan(version, pack.integrity, registry, pack.name)
      outputs[prefix + '_publish'] = plan.publish
      outputs[prefix + '_tag'] = plan.tag
    }
    assert.ok(
      !outputs.payload_publish || outputs.launcher_publish,
      'Launcher exists without matching payload',
    )
  }
  for (const [name, value] of Object.entries(outputs)) {
    assert.doesNotMatch(String(value), /[\r\n]/)
    appendFileSync(process.env.GITHUB_OUTPUT, name + '=' + value + '\n')
  }
}

try {
  await prepare()
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 })
}
