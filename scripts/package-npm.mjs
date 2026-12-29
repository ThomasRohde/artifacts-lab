// Make a registry package from an already signed Windows release.
// No installer, build tree, user configuration or credentials enter this staging directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { signedAsset } from '../packaging/download.cjs'
import {
  checkTrigger,
  publicationPlan,
  releasedFiles,
  repository,
  runtimeFiles,
  sha,
  signedRelease,
  stable,
} from './npm-release.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const { version } = pkg
assert.equal(pkg.private, true, 'Keep the Electron source package private')
assert.equal(pkg.name, 'artifacts-lab')
assert.match(version, stable)
const release = join(root, 'release', version)
const temp = join(root, 'out')
const fromGitHub = process.argv.includes('--from-github')
if (process.env.GITHUB_ACTIONS) {
  assert.ok(fromGitHub)
  assert.equal(process.env.GITHUB_REPOSITORY, 'ThomasRohde/artifacts-lab')
  if (process.env.GITHUB_EVENT_NAME === 'release') {
    checkTrigger(
      version,
      process.env.GITHUB_REF,
      JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')),
    )
  } else assert.equal(process.env.GITHUB_EVENT_NAME, 'workflow_dispatch')
}
const metadata = await signedRelease(version, fromGitHub ? undefined : release)
const files = fromGitHub ? await releasedFiles(metadata) : runtimeFiles(join(release, 'Windows'))
const build = version + '-' + sha(JSON.stringify(files)).slice(0, 12)
if (!fromGitHub) {
  const local = JSON.parse(readFileSync(join(temp, 'build.json'), 'utf8'))
  assert.deepEqual(
    local,
    { version, build, files, githubRelease: true },
    'Expected the signed GitHub build',
  )
}
const { sha256, download } = metadata
const manifest = { version, build, files, sha256, download }
const asset = signedAsset(manifest)
mkdirSync(temp, { recursive: true })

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
// The original Windows package had a final CRLF in LICENSE. Git stores LF.
const license = readFileSync(join(root, 'LICENSE'), 'utf8').replaceAll('\r\n', '\n').trimEnd()
writeFileSync(join(staging, 'LICENSE'), license + '\r\n')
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

if (fromGitHub) {
  const response = await fetch('https://registry.npmjs.org/artifacts-lab', {
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
    headers: { 'Cache-Control': 'no-cache' },
  })
  assert.equal(response.status, 200, 'Could not verify the npm registry')
  const plan = publicationPlan(version, pack.integrity, await response.json())
  console.log(plan.publish ? 'Eligible for ' + plan.tag : 'Already published with identical integrity')
  if (process.env.GITHUB_ACTIONS) {
    const outputs = {
      ...plan,
      version,
      integrity: pack.integrity,
      archive: relative(root, tarball).replaceAll('\\', '/'),
    }
    for (const [key, value] of Object.entries(outputs)) {
      assert.doesNotMatch(String(value), /[\r\n]/)
      appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
    }
  }
}
