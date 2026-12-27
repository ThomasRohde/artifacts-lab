import { join, resolve, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, mkdtempSync, renameSync, rmdirSync } from 'node:fs'
import { pkg as project, sha, version, release, temp, root, payload, prepare, assemble } from './assemble.mjs'
const github = process.argv.includes('--github')
if (github && process.argv.includes('--reuse')) throw Error('A GitHub release needs a fresh build.')
const data = process.argv.includes('--reuse')
  ? JSON.parse(readFileSync(join(temp, 'build.json'), 'utf8'))
  : await assemble()
const { build, files } = data
// A double-click during compression must never start a half-written installer.
const stage = mkdtempSync(join(release, '.pack-'))
const filename = 'Artifacts-Lab-' + version + '-Setup.exe',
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
if (github) {
  writeFileSync(join(stage, 'SHA256SUMS.txt'), sha(readFileSync(out)) + '  ' + filename + '\n')
  for (const name of [filename, 'SHA256SUMS.txt']) renameSync(join(stage, name), join(release, name))
  rmdirSync(stage)
  console.log('GitHub installer prepared for', build)
  process.exit(0)
}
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
  files: ['launcher.cjs', 'setup.exe', 'release.json'],
}
writeFileSync(join(npm, 'package.json'), JSON.stringify(meta, null, 2))
copyFileSync(join(root, 'packaging', 'launcher.cjs'), join(npm, 'launcher.cjs'))
copyFileSync(join(root, 'LICENSE'), join(npm, 'LICENSE'))
copyFileSync(out, join(npm, 'setup.exe'))
const hash = sha(readFileSync(out))
writeFileSync(join(npm, 'release.json'), JSON.stringify({ ...data, sha256: hash }, null, 2))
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
writeFileSync(
  join(stage, 'SHA256SUMS.txt'),
  hash + '  ' + filename + '\n' + sha(readFileSync(join(stage, pkg))) + '  ' + pkg + '\n',
)
for (const name of [filename, pkg, 'SHA256SUMS.txt']) renameSync(join(stage, name), join(release, name))
rmdirSync(stage)
console.log('Installer and offline tarball prepared for', build)
