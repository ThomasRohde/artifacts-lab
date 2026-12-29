#!/usr/bin/env node
'use strict'
// Both the public npm launcher and private offline archive start the same
// verified Windows build. There are no npm installation hooks.
const { join, resolve, relative } = require('node:path')
const { tmpdir } = require('node:os')
const { createHash } = require('node:crypto')
const { existsSync, createReadStream, lstatSync, readdirSync, readFileSync } = require('node:fs')
const { spawn, spawnSync } = require('node:child_process')
const release = require('./release.json')
async function hash(path) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk)
  return h.digest('hex')
}
async function verify(dir) {
  const found = []
  function walk(root) {
    for (const child of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, child.name)
      if (child.isSymbolicLink() || lstatSync(path).isSymbolicLink())
        throw Error('Linked file in build. Refusing to start.')
      if (child.isDirectory()) walk(path)
      else found.push(relative(dir, path).replaceAll('\\', '/'))
    }
  }
  if (lstatSync(dir).isSymbolicLink()) throw Error('Linked runtime directory.')
  walk(dir)
  if (found.length !== Object.keys(release.files).length)
    throw Error(
      'Incomplete or unexpected build. No files replaced. Open matching Setup to check for repair.',
    )
  for (const file of found)
    if (!Object.hasOwn(release.files, file) || release.files[file] !== (await hash(join(dir, file))))
      throw Error(
        'Verification failed for ' +
          file +
          '. No files replaced. Open matching Setup to check for repair.',
      )
}
async function main() {
  if (process.platform !== 'win32' || process.arch !== 'x64')
    throw Error('This build requires Windows and x64 Node.js.')
  if (process.argv.length > 2) throw Error('Use npx artifacts-lab without arguments.')
  if (
    !/^\d+\.\d+\.\d+$/.test(release.version) ||
    release.build !==
      release.version +
        '-' +
        createHash('sha256').update(JSON.stringify(release.files)).digest('hex').slice(0, 12) ||
    !Object.hasOwn(release.files, 'Artifacts Lab.exe')
  )
    throw Error('Invalid runtime manifest.')
  const test = process.env.ARTIFACTS_LAB_TEST_ROOT
  if (test && !/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), resolve(test))))
    throw Error('Invalid test profile.')
  const state = test || join(process.env.LOCALAPPDATA, 'Artifacts Lab')
  const personal = join(state, 'Profiles', 'Personal')
  const marker = join(personal, 'host-version.txt')
  const version = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : '0.0.0'
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw Error('Unknown profile version. Open the latest installed Lab.')
  const previous = version.split('.').map(Number)
  const difference = release.version
    .split('.')
    .map((part, i) => Number(part) - previous[i])
    .find(Boolean)
  if (difference < 0)
    throw Error('This library requires Artifacts Lab ' + version + ' or newer. No files replaced.')
  if (previous[0] < 2 && existsSync(join(personal, 'library.sqlite')))
    console.log(
      'Lab will ask before upgrading this library. Older apps stay paused until reviewed. Choose Later to keep the current profile.',
    )
  const base = join(test || process.env.LOCALAPPDATA, 'Programs', 'Artifacts Lab')
  for (const entry of [base, join(base, 'Versions')])
    if (existsSync(entry) && lstatSync(entry).isSymbolicLink())
      throw Error('Linked installation directory. Open a trusted Windows build.')
  const runtime = join(base, 'Versions', release.build),
    exe = join(runtime, 'Artifacts Lab.exe')
  const env = { ...process.env }
  for (const k of Object.keys(env))
    if (/^(?:npm_|node_options|node_path|electron_)|API_?KEY|PASSWORD|SECRET|TOKEN/i.test(k))
      delete env[k]
  // Never let npm's transient .bin folder contribute executables to provider discovery.
  for (const k of Object.keys(env))
    if (k.toUpperCase() === 'PATH')
      env[k] = env[k]
        .split(';')
        .filter((p) => !/(?:^|[\\/])(?:_npx|node_modules[\\/]\.bin)(?:[\\/]|$)/i.test(p))
        .join(';')
  if (!existsSync(runtime)) {
    async function provision(payload) {
      const info = lstatSync(payload)
      if (
        !info.isFile() ||
        info.isSymbolicLink() ||
        info.nlink !== 1 ||
        (await hash(payload)) !== release.sha256
      )
        throw Error(
          'Setup failed verification. No installer was run. Get a fresh copy from GitHub Releases.',
        )
      console.log('Preparing Artifacts Lab ' + release.version + ' for this Windows user…')
      const result = spawnSync(payload, ['/S', '/ProvisionOnly'], {
        env,
        stdio: 'ignore',
        windowsHide: true,
        timeout: 240000,
      })
      if (result.error || result.status !== 0)
        throw Error(
          'Could not provision this version. No existing app was removed. Use the matching Windows installer for repair.',
        )
    }
    if (release.download) await require('./download.cjs').downloadSetup(release, provision)
    else await provision(join(__dirname, 'setup.exe'))
  } else console.log('Checking Artifacts Lab ' + release.version + '…')
  await verify(runtime)
  await new Promise((ok, fail) => {
    const child = spawn(exe, [], { cwd: runtime, env, stdio: 'ignore', detached: true })
    child.once('error', fail)
    child.once('spawn', () => {
      child.unref()
      ok()
    })
  })
}
main().catch((e) => {
  console.error('Artifacts Lab:', e.message)
  if (release.download)
    console.error(
      'Windows setup and support: https://github.com/ThomasRohde/artifacts-lab/releases/tag/v' +
        release.version,
    )
  process.exitCode = 1
})
