// Source checkout only. Never shipped to an npm consumer.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
if (+process.versions.node.split('.')[0] < 24) throw Error('Use Node.js 24 LTS or newer.')
function run(...args) {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', windowsHide: true })
  if (r.error) throw r.error
  if (r.status !== 0) process.exit(r.status || 1)
}
const lock = createHash('sha256')
  .update(readFileSync('work/package-lock.json'))
  .update(readFileSync('work/package.json'))
  .digest('hex')
const installed = 'work/node_modules/.lab-lock'
if (
  !existsSync(installed) ||
  readFileSync(installed, 'utf8') !== lock ||
  !existsSync('work/node_modules/esbuild/package.json')
) {
  if (!process.env.npm_execpath)
    throw Error('Use npm start to install locked browser development dependencies.')
  console.log('Preparing browser development tools · npm ci in work/ with lifecycle scripts disabled')
  run(
    process.env.npm_execpath,
    'ci',
    '--prefix',
    'work',
    '--omit=optional',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
  )
  writeFileSync(installed, lock)
}
const digest = createHash('sha256').update(lock)
function track(path) {
  const stat = statSync(path)
  if (stat.isDirectory()) {
    for (const f of readdirSync(path).sort()) if (f !== 'node_modules') track(join(path, f))
  } else digest.update(path).update(readFileSync(path))
}
for (const dir of [
  'work',
  'src',
  'models',
  'guide',
  'scripts/reference.ts',
  'scripts/source.mjs',
  'apps',
  'LICENSE',
])
  track(dir)
const key = digest.digest('hex'),
  stamp = 'out/work.stamp'
if (
  process.argv.includes('--build-only') ||
  !existsSync('out/work/host.cjs') ||
  !existsSync(stamp) ||
  readFileSync(stamp, 'utf8') !== key
) {
  run('work/build.mjs')
  writeFileSync(stamp, key)
}
if (!process.argv.includes('--build-only')) await import('../out/work/host.cjs')
