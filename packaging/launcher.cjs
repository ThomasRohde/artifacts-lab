#!/usr/bin/env node
'use strict'
// npm resolves the exact Windows package. Nothing here resolves a URL, runs a
// package lifecycle script, or reads npm configuration.
const { join, resolve, relative, dirname } = require('node:path')
const { tmpdir } = require('node:os')
const { createHash, randomBytes, verify } = require('node:crypto')
const {
  existsSync,
  createReadStream,
  lstatSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  rmdirSync,
  unlinkSync,
  statfsSync,
  writeFileSync,
} = require('node:fs')
const { spawn, spawnSync } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const platform = '@trohde/artifacts-lab-win32-x64'
const executable = 'Artifacts Lab.exe'
const integrity =
  'Package verification failed. Get both matching packages again from your approved registry.'
const damaged =
  'Incomplete or unexpected build. No files replaced. Quit Lab, then ask your administrator to check the versioned program folder or use a newer approved release.'

function profileOf(args) {
  if (!args.length) return 'Personal'
  const value =
    args.length === 2 && args[0] === '--profile'
      ? args[1]
      : args.length === 1 && /^--profile=/.test(args[0])
        ? args[0].slice(10)
        : ''
  if (!/^(work|personal)$/i.test(value))
    throw Error('Choose one profile with --profile work or --profile personal.')
  return value.toLowerCase() === 'work' ? 'Work' : 'Personal'
}

function requestOf(args) {
  const rest = [...args],
    chosen = []
  for (let i = 0; i < rest.length;) {
    if (rest[i] === '--profile' || rest[i].startsWith('--profile=')) {
      chosen.push(...rest.splice(i, rest[i] === '--profile' ? 2 : 1))
    } else i++
  }
  const profile = profileOf(chosen)
  if (
    rest.length &&
    ![
      'apps',
      'capabilities',
      'query',
      'resource',
      'invoke',
      'emit',
      'subscribe',
      'mcp',
      'gateway',
      '--help',
      'help',
    ].includes(rest[0])
  )
    throw Error('Choose a Lab command with --help or use --profile work or --profile personal.')
  return { profile, rest }
}
async function hash(path) {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk)
  return h.digest('hex')
}

function regular(path, maxSize) {
  const info = lstatSync(path)
  if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > maxSize)
    throw Error(integrity)
  return path
}
function checkedDir(path) {
  const info = lstatSync(path, { throwIfNoEntry: false })
  if (info && (info.isSymbolicLink() || !info.isDirectory()))
    throw Error('Unexpected directory link or file. Check access to the local Artifacts Lab folders.')
  return !!info
}
function read(dir, name, limit = 131072) {
  return readFileSync(regular(join(dir, name), limit))
}
function packageInfo(dir) {
  return JSON.parse(read(dir, 'package.json').toString('utf8'))
}

function manifest(root, dir) {
  const launcher = packageInfo(root)
  const binary = packageInfo(dir)
  const offline = launcher.private === true && dir === root
  if (
    launcher.name !== 'artifacts-lab' ||
    (!offline &&
      (launcher.dependencies?.[platform] !== launcher.version ||
        binary.name !== platform ||
        binary.version !== launcher.version))
  )
    throw Error('Mismatched launcher and Windows package. Approve both at exactly the same version.')
  const bytes = read(dir, 'release.json')
  if (!verify('sha256', bytes, read(root, 'publisher.pem', 4096), read(dir, 'runtime.sig', 1024)))
    throw Error(integrity)
  const release = JSON.parse(bytes.toString('utf8'))
  if (
    !/^\d+\.\d+\.\d+$/.test(release.version) ||
    release.version !== launcher.version ||
    (!offline && release.githubRelease !== true) ||
    !/^[0-9a-f]{64}$/.test(release.sha256) ||
    release.build !==
      release.version +
        '-' +
        createHash('sha256').update(JSON.stringify(release.files)).digest('hex').slice(0, 12) ||
    ![executable, '.lab-build', 'resources/app.asar'].every((name) => Object.hasOwn(release.files, name))
  )
    throw Error(integrity)
  const paths = new Set()
  for (const [file, digest] of Object.entries(release.files)) {
    if (
      paths.has(file.toLowerCase()) ||
      !file
        .split('/')
        .every(
          (part) =>
            /^[\w. -]+$/.test(part) &&
            !part.includes('..') &&
            !/[. ]$/.test(part) &&
            !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part),
        ) ||
      !/^[a-f0-9]{64}$/.test(digest)
    )
      throw Error(integrity)
    paths.add(file.toLowerCase())
  }
  return release
}
function binaryDirectory() {
  const launcher = packageInfo(__dirname)
  if (launcher.private === true && !launcher.dependencies) return __dirname
  try {
    return dirname(require.resolve('@trohde/artifacts-lab-win32-x64/package.json'))
  } catch {
    throw Error(
      'Windows package missing. Ask your registry administrator to approve ' +
        platform +
        '@' +
        packageInfo(__dirname).version +
        ' alongside artifacts-lab.',
    )
  }
}

async function verifyRuntime(dir, files) {
  if (!checkedDir(dir)) throw Error(damaged)
  const expected = new Set(Object.keys(files))
  const folders = new Set()
  for (const file of expected) {
    let path = file
    while (path.includes('/')) {
      path = path.slice(0, path.lastIndexOf('/'))
      folders.add(path)
    }
  }
  async function walk(root) {
    for (const child of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, child.name)
      const name = relative(dir, path).replaceAll('\\', '/')
      const info = lstatSync(path)
      if (info.isSymbolicLink()) throw Error(damaged)
      if (info.isDirectory() && folders.delete(name)) await walk(path)
      else if (
        !info.isFile() ||
        info.nlink !== 1 ||
        !expected.delete(name) ||
        files[name] !== (await hash(path))
      )
        throw Error(damaged)
    }
  }
  await walk(dir)
  if (expected.size || folders.size) throw Error(damaged)
}

function cleanEnvironment() {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (
      /^(?:npm_|node_options|node_path|electron_|init_cwd|artifacts_lab_receipt)|API_?KEY|PASSWORD|SECRET|TOKEN/i.test(
        key,
      )
    )
      continue
    env[key] =
      key.toLowerCase() !== 'path'
        ? value
        : value
            .split(';')
            .filter((p) => p && !/(?:^|[\\/])(?:_npx|node_modules[\\/]\.bin)(?:[\\/]|$)/i.test(p))
            .join(';')
  }
  return env
}

function checkProfile(storage, version) {
  for (const folder of [dirname(dirname(storage)), dirname(storage), storage]) checkedDir(folder)
  const marker = join(storage, 'host-version.txt')
  if (!existsSync(marker)) return
  const known = read(storage, 'host-version.txt', 128).toString('utf8').trim()
  if (!/^\d+\.\d+\.\d+$/.test(known))
    throw Error('Unknown profile version. Check the local library with your administrator.')
  const previous = known.split('.').map(Number)
  const diff = version
    .split('.')
    .map((part, i) => Number(part) - previous[i])
    .find(Boolean)
  if (diff < 0)
    throw Error(
      'This library requires Artifacts Lab ' +
        known +
        ' or newer. Request that version from your approved registry.',
    )
}

// Setup verifies the embedded file list in a separate staging folder and
// atomically renames it. ProvisionOnly never registers or starts a desktop.
async function provision(dir, release, env, base) {
  const setup = regular(join(dir, 'setup.exe'), 350 * 1024 * 1024)
  if ((await hash(setup)) !== release.sha256) throw Error(integrity)
  if (dir !== __dirname) {
    const allowed = new Set([
      'package.json',
      'README.md',
      'LICENSE',
      'setup.exe',
      'runtime.sig',
      'release.json',
    ])
    for (const name of readdirSync(dir)) if (!allowed.has(name)) throw Error(integrity)
  }
  const stat = statfsSync(base)
  if (stat.bavail * stat.bsize < 512 * 1024 * 1024)
    throw Error('Insufficient disk space. Free at least 512 MiB on the application drive and retry.')
  const result = spawnSync(setup, ['/S', '/ProvisionOnly'], {
    cwd: dir,
    env,
    stdio: 'ignore',
    windowsHide: true,
    timeout: 240000,
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error(
      'Windows could not provision Lab. Check free disk space, locked files and your organization’s execution policy. No existing app was removed.',
    )
}

async function start(runtime, profile, env) {
  const id = randomBytes(16).toString('hex')
  const dir = join(tmpdir(), 'ArtifactsLab-launch-' + id)
  const result = join(dir, 'result')
  mkdirSync(dir)
  try {
    const child = spawn(join(runtime, executable), ['--lab-profile=' + profile, '--lab-source=npm'], {
      cwd: runtime,
      env: { ...env, ARTIFACTS_LAB_RECEIPT: id },
      stdio: 'ignore',
      detached: true,
    })
    await new Promise((ok, fail) => {
      child.once('error', fail)
      child.once('spawn', ok)
    })
    child.unref()
    const until = Date.now() + 30000
    do {
      if (existsSync(result)) {
        const status = read(dir, 'result', 32).toString('utf8')
        if (status === 'ready') return
        if (status === 'conflict')
          throw Error(
            'Quit ' +
              profile +
              ' from the tray before starting a different version or switching from Windows Setup to npm.',
          )
        if (status === 'cancelled')
          throw Error('Profile upgrade cancelled. The existing library was kept.')
        if (status === 'failed') break
      }
      if (child.exitCode) break
      await delay(80)
    } while (Date.now() < until)
    throw Error(
      'Could not confirm startup of ' +
        profile +
        '. Check for a Lab prompt, quit any older copy from the tray, and check Windows permissions or policy.',
    )
  } finally {
    try {
      if (existsSync(result)) unlinkSync(result)
      rmdirSync(dir)
    } catch {
      /* The host may still be closing its receipt. */
    }
  }
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 22) throw Error('Install Node.js 22 or later.')
  if (process.platform !== 'win32' || process.arch !== 'x64')
    throw Error('This build requires Windows and x64 Node.js.')
  const { profile, rest } = requestOf(process.argv.slice(2))
  const dir = binaryDirectory()
  checkedDir(dir)
  const release = manifest(__dirname, dir)
  const test = process.env.ARTIFACTS_LAB_TEST_ROOT
  if (test && !/^ArtifactsLab-test-[\w-]+$/i.test(relative(tmpdir(), resolve(test))))
    throw Error('Invalid test profile.')
  const state = test || join(process.env.LOCALAPPDATA, 'Artifacts Lab')
  checkProfile(join(state, 'Profiles', profile), release.version)
  const local = test || process.env.LOCALAPPDATA
  const base = join(local, 'Programs', 'Artifacts Lab')
  const versions = join(base, 'Versions')
  for (const path of [dirname(base), base, versions]) checkedDir(path)
  const runtime = join(versions, release.build)
  const env = cleanEnvironment()
  const fresh = !checkedDir(runtime)
  if (fresh) {
    console.error('Preparing Artifacts Lab ' + release.version + ' for Windows…')
    await provision(dir, release, env, local)
    console.error('Verifying application files…')
  }
  await verifyRuntime(runtime, release.files)
  // Windows Setup must not uninstall a shared, npm-owned runtime.
  const keep = join(base, 'npm')
  if (!checkedDir(keep)) mkdirSync(keep, { recursive: true })
  try {
    writeFileSync(join(keep, release.build), '', { flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  if (rest.length) {
    const cli = join(runtime, 'resources', 'LabGateway.exe')
    if (!release.files['resources/LabGateway.exe']) throw Error(damaged)
    const result = spawnSync(cli, ['--profile', profile, ...rest], {
      cwd: runtime,
      env,
      stdio: 'inherit',
      windowsHide: true,
    })
    if (result.error) throw result.error
    process.exitCode = result.status ?? 4
    return
  }
  if (fresh) console.log('Starting ' + profile + ' profile…')
  await start(runtime, profile, env)
}

if (require.main === module)
  main().catch((e) => {
    const message = {
      ENOSPC: 'Insufficient disk space. Free space for the npm cache and application, then retry.',
      EACCES:
        'Windows denied access. Check execution policy and access to your profile and Programs folder.',
      EPERM: 'Windows blocked this operation. Check your organization’s policy or contact support.',
      EBUSY: 'Files are in use. Quit Lab from the tray and retry.',
      ENOENT:
        'Package or runtime files are missing. Reinstall both packages from your approved registry.',
      ETIMEDOUT:
        'Provisioning timed out. Check disk space and Windows execution policy before retrying.',
    }[e.code]
    console.error(
      'Artifacts Lab:',
      message || (e instanceof SyntaxError || e.code ? integrity : e.message),
    )
    process.exitCode = 1
  })
module.exports = { profileOf, verifyRuntime, manifest, checkProfile, cleanEnvironment, provision }
