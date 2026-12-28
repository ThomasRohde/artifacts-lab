// Build the actual public 1.2.2 host using the pinned source tree and existing dev tools.
// No dependency changes, working tree switches, release access or personal app files.
import { execFileSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { existsSync, mkdirSync, copyFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { resolve, dirname, sep } from 'node:path'
const commit = 'c3e889662b4ee459ebdfb7f085d55cbb4af8440f'
mkdirSync(resolve('.local'), { recursive: true })
const cwd = mkdtempSync(resolve('.local', 'host122-'))
const src = unzipSync(
  execFileSync(
    'git',
    [
      'archive',
      '--format=zip',
      commit,
      'src',
      'tests/seed.ts',
      'guide',
      'index.html',
      'scripts/build.mjs',
      'scripts/icons.ts',
      'package.json',
      'tsconfig.json',
    ],
    { maxBuffer: 32 * 1024 * 1024, windowsHide: true },
  ),
)
for (const [name, bytes] of Object.entries(src)) {
  if (name.endsWith('/')) continue
  const path = resolve(cwd, name)
  if (!path.startsWith(cwd + sep)) throw Error('Invalid git path.')
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes, { flag: 'wx' })
}
const exe = 'node_modules/@esbuild/win32-x64/esbuild.exe'
mkdirSync(dirname(resolve(cwd, exe)), { recursive: true })
copyFileSync(resolve(exe), resolve(cwd, exe))
for (const args of [['--import', 'tsx', 'scripts/icons.ts'], ['scripts/build.mjs']])
  execFileSync(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true })
if (!existsSync(resolve(cwd, 'dist/main.cjs'))) throw Error('Fixture did not build.')
writeFileSync('.local/legacy-host.path', cwd)
console.log('Reference application ready at ' + commit)
