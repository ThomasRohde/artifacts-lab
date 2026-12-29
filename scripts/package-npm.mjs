// Make a registry package from an already signed Windows release.
// No installer, build tree, user configuration or credentials enter this staging directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { verify } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pkg, sha, version, root, release, temp, payload } from './assemble.mjs'
import { updateKey } from '../src/core/update-key.ts'
import { signedAsset } from '../packaging/download.cjs'

assert.equal(pkg.private, true, 'Keep the Electron source package private')
assert.equal(pkg.name, 'artifacts-lab')
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
const {
  files,
  build,
  githubRelease,
  version: localVersion,
} = JSON.parse(readFileSync(join(temp, 'build.json'), 'utf8'))
assert.equal(version, localVersion)
assert.equal(githubRelease, true, 'Only ship a GitHub build')
assert.equal(build, version + '-' + sha(JSON.stringify(files)).slice(0, 12))
for (const name of ['Artifacts Lab.exe', 'resources/app.asar']) assert.ok(Object.hasOwn(files, name))
for (const [file, hash] of Object.entries(files)) {
  assert.match(file, /^[\w. -]+(?:\/[\w. -]+)*$/)
  assert.ok(!file.includes('..'))
  assert.match(hash, /^[a-f0-9]{64}$/)
  assert.equal(sha(readFileSync(join(payload, file))), hash, file)
}

const setup = 'Artifacts-Lab-' + version + '-Setup-x64.exe'
const sums = readFileSync(join(release, 'SHA256SUMS.txt'))
const signature = readFileSync(join(release, 'SHA256SUMS.txt.sig'))
assert.ok(verify('sha256', sums, updateKey, signature), 'Expected a signed release checksum')
const file = join(release, setup)
const size = statSync(file).size
const sha256 = sha(readFileSync(file))
assert.deepEqual(sums, Buffer.from(sha256 + '  ' + setup + '\n'))
const manifest = {
  version,
  build,
  files,
  sha256,
  download: { size, signature: signature.toString('base64'), publicKey: updateKey },
}
const repository = 'https://github.com/ThomasRohde/artifacts-lab'
const asset = repository + '/releases/download/v' + version + '/' + setup
assert.equal(signedAsset(manifest), asset)
// An npm release must refer to the exact public file, never a draft or local rebuild.
const response = await fetch(
  'https://api.github.com/repos/ThomasRohde/artifacts-lab/releases/tags/v' + version,
  {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { 'User-Agent': 'Artifacts-Lab-Packager' },
  },
)
assert.equal(response.status, 200, 'Could not verify the public release')
const remote = await response.json()
assert.equal(remote.tag_name, 'v' + version)
assert.equal(remote.draft, false)
assert.equal(remote.prerelease, false)
for (const name of [setup, 'SHA256SUMS.txt', 'SHA256SUMS.txt.sig']) {
  const local = join(release, name)
  const matches = remote.assets.filter((entry) => entry.name === name)
  assert.equal(matches.length, 1)
  const [entry] = matches
  assert.equal(entry.state, 'uploaded')
  assert.equal(entry.size, statSync(local).size)
  assert.equal(entry.browser_download_url, repository + '/releases/download/v' + version + '/' + name)
  assert.equal(entry.digest, 'sha256:' + (name === setup ? sha256 : sha(readFileSync(local))))
}

const meta = {
  name: pkg.name,
  version,
  description:
    'Build, preview and install local Windows apps with your choice of coding agent. Launch Artifacts Lab with npx.',
  author: 'Thomas Klok Rohde',
  license: pkg.license,
  homepage: repository + '#readme',
  repository: { type: 'git', url: 'git+' + repository + '.git' },
  bugs: { url: repository + '/issues' },
  keywords: [
    'windows',
    'desktop',
    'electron',
    'coding-agents',
    'codex',
    'claude-code',
    'github-copilot',
    'antigravity',
  ],
  os: ['win32'],
  cpu: ['x64'],
  engines: { node: '>=22' },
  bin: { 'artifacts-lab': 'launcher.cjs' },
  files: ['launcher.cjs', 'download.cjs', 'release.json'],
  publishConfig: { access: 'public', registry: 'https://registry.npmjs.org/' },
}
const expected = [...meta.files, 'LICENSE', 'README.md', 'package.json'].sort()
const base = join(release, 'npm')
mkdirSync(base, { recursive: true })
const staging = mkdtempSync(join(temp, 'registry-'))
const output = mkdtempSync(join(base, 'candidate-'))
writeFileSync(join(staging, 'package.json'), JSON.stringify(meta, null, 2) + '\n')
writeFileSync(join(staging, 'release.json'), JSON.stringify(manifest, null, 2) + '\n')
copyFileSync(join(root, 'LICENSE'), join(staging, 'LICENSE'))
const readme = readFileSync(join(root, 'packaging', 'README.md'), 'utf8').replaceAll(
  '{{version}}',
  version,
)
// Preserve the published README bytes when packing from an LF-only checkout.
writeFileSync(join(staging, 'README.md'), readme.replaceAll('\r\n', '\n').trimEnd() + '\r\n')
for (const name of ['launcher.cjs', 'download.cjs'])
  copyFileSync(join(root, 'packaging', name), join(staging, name))
const cli =
  process.env.npm_execpath || resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
const [pack] = JSON.parse(
  execFileSync(
    process.execPath,
    [cli, 'pack', '--json', '--ignore-scripts', '--offline', '--pack-destination', output],
    { cwd: staging, encoding: 'utf8', windowsHide: true },
  ),
)
assert.equal(pack.name, meta.name)
assert.equal(pack.version, version)
assert.equal(pack.filename, meta.name + '-' + version + '.tgz')
assert.ok(pack.unpackedSize < 256 * 1024)
assert.deepEqual(pack.files.map((entry) => entry.path).sort(), expected)
const tarball = join(output, pack.filename)
for (const name of expected) {
  const bytes = execFileSync('tar.exe', ['-xOf', tarball, 'package/' + name], { windowsHide: true })
  assert.deepEqual(bytes, readFileSync(join(staging, name)), name)
}
const receipt = {
  build,
  asset,
  sha256,
  package: pack.id,
  files: expected,
  bytes: pack.size,
  integrity: pack.integrity,
}
writeFileSync(join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n')
console.log({ ...receipt, tarball })
