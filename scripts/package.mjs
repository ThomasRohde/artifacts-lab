import { join, resolve, dirname } from 'node:path'
import { generateKeyPairSync, sign } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  readFileSync,
  writeFileSync,
  existsSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmdirSync,
} from 'node:fs'
import {
  pkg as project,
  sha,
  version,
  release,
  temp,
  root,
  payload,
  prepare,
  assemble,
} from './assemble.mjs'
const github = process.argv.includes('--github')
if (github && process.argv.includes('--reuse')) throw Error('A GitHub release needs a fresh build.')
if (existsSync(join(release, 'SHA256SUMS.txt.sig')))
  throw Error('This candidate is signed. Archive the assets before preparing another one.')
const data = process.argv.includes('--reuse')
  ? JSON.parse(readFileSync(join(temp, 'build.json'), 'utf8'))
  : await assemble()
const { build, files } = data
if (data.version !== version || data.githubRelease !== github || !build.startsWith(version + '-'))
  throw Error('Build channel mismatch.')
const exeName = 'Artifacts-Lab-' + version + '-Setup-x64.exe'
// Compile the read-only verifier into the installer with an embedded manifest.
const hashes = Object.entries(files)
  .map(([name, hash]) => {
    if (!/^[\w. \-\/]+$/.test(name) || name.includes('..') || !/^[a-f0-9]{64}$/.test(hash))
      throw Error('Invalid payload name or digest')
    return hash + '  ' + name + '\n'
  })
  .join('')
const contents = join(temp, 'package-files.txt')
writeFileSync(contents, hashes)
execFileSync(
  join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  [
    '/nologo',
    '/target:exe',
    '/optimize+',
    '/platform:x64',
    '/resource:' + contents + ',Payload',
    '/out:' + join(temp, 'VerifyRuntime.exe'),
    join(root, 'packaging', 'VerifyRuntime.cs'),
  ],
  { cwd: root, windowsHide: true, stdio: 'inherit' },
)
execFileSync(join(temp, 'VerifyRuntime.exe'), [payload], {
  cwd: root,
  windowsHide: true,
  stdio: 'inherit',
})
// A double-click during compression must never start a half-written installer.
const stage = mkdtempSync(join(release, '.pack-'))
const filename = exeName,
  out = join(stage, filename)
const lines = [],
  dirs = new Set([''])
for (const f of Object.keys(files)) {
  if (f === 'Artifacts Lab.exe') continue
  lines.push('Delete "$INSTDIR\\Versions\\' + build + '\\' + f.replaceAll('/', '\\') + '"')
  let d = dirname(f)
  while (d !== '.') {
    dirs.add('\\' + d.replaceAll('/', '\\'))
    d = dirname(d)
  }
}
for (const d of [...dirs].sort((a, b) => b.length - a.length))
  lines.push('RMDir "$INSTDIR\\Versions\\' + build + d + '"')
writeFileSync(join(temp, 'uninstall-files.nsh'), lines.join('\r\n'))
execFileSync(
  'makensis.exe',
  [
    '/V2',
    '/DVERSION=' + version,
    '/DBUILD=' + build,
    '/DOUTPUT=' + out,
    '/DPAYLOAD=' + payload,
    join(root, 'packaging', 'setup.nsi'),
  ],
  { cwd: root, stdio: 'inherit', windowsHide: true },
)
// The GitHub and offline transports must carry the exact same desktop build.
const npm = join(temp, 'npm'),
  pkg = 'artifacts-lab-' + version + '.tgz'
prepare(npm)
const meta = {
  name: 'artifacts-lab',
  version,
  description: 'Artifacts Lab for Windows · local offline launcher',
  license: project.license,
  private: true,
  os: ['win32'],
  cpu: ['x64'],
  engines: { node: '>=22' },
  bin: { 'artifacts-lab': 'launcher.cjs' },
  files: ['launcher.cjs', 'setup.exe', 'release.json', 'publisher.pem', 'runtime.sig'],
}
writeFileSync(join(npm, 'package.json'), JSON.stringify(meta, null, 2))
copyFileSync(join(root, 'packaging', 'launcher.cjs'), join(npm, 'launcher.cjs'))
copyFileSync(join(root, 'LICENSE'), join(npm, 'LICENSE'))
copyFileSync(out, join(npm, 'setup.exe'))
const hash = sha(readFileSync(out))
// This private, never-published fixture has its own disposable signer.
// Production packing always verifies against the pinned update key.
const manifest = JSON.stringify({ ...data, sha256: hash }, null, 2)
writeFileSync(join(npm, 'release.json'), manifest)
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 3072 })
writeFileSync(join(npm, 'publisher.pem'), publicKey.export({ type: 'spki', format: 'pem' }))
writeFileSync(join(npm, 'runtime.sig'), sign('sha256', Buffer.from(manifest), privateKey))
const cache = join(temp, 'npm-pack-cache')
mkdirSync(cache, { recursive: true })
const cli =
  process.env.npm_execpath || resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
execFileSync(
  process.execPath,
  [cli, 'pack', '--offline', '--ignore-scripts', '--cache', cache, '--pack-destination', stage],
  {
    cwd: npm,
    env: { ...process.env, npm_config_update_notifier: 'false' },
    stdio: 'inherit',
    windowsHide: true,
  },
)
writeFileSync(join(stage, 'SHA256SUMS.txt'), hash + '  ' + filename + '\n')
writeFileSync(
  join(stage, 'LOCAL-SHA256SUMS.txt'),
  sha(readFileSync(join(stage, pkg))) + '  ' + pkg + '\n',
)
for (const name of [filename, pkg, 'SHA256SUMS.txt', 'LOCAL-SHA256SUMS.txt'])
  renameSync(join(stage, name), join(release, name))
rmdirSync(stage)
console.log(
  'Installer and private local tarball prepared for',
  build,
  github ? '· GitHub updates supported' : '· local channel',
)
