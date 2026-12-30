import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { createServer } from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { allowed } from '../work/package.mjs'
const npm =
  process.env.npm_execpath || join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
const fixture = mkdtempSync(join(tmpdir(), 'Lab work Ø '))
const cwd = join(fixture, 'empty'),
  home = join(fixture, 'workspace')
mkdirSync(cwd)
const candidate = process.env.LAB_WORK_TARBALL
const [pack] = candidate
  ? [{ filename: candidate }]
  : JSON.parse(
      execFileSync(
        process.execPath,
        [npm, 'pack', './out/work', '--ignore-scripts', '--json', '--pack-destination', fixture],
        { encoding: 'utf8' },
      ),
    )
const bytes = readFileSync(candidate || join(fixture, pack.filename))
const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64')
if (candidate) {
  pack.integrity = integrity
  pack.size = bytes.length
}
assert.equal(pack.integrity, integrity)
const tar = gunzipSync(bytes)
const files = new Map()
for (let i = 0; i < tar.length && tar[i];) {
  const path = tar
    .subarray(i, i + 100)
    .toString()
    .split('\0')[0]
  assert.ok(path.startsWith('package/'))
  assert.equal(tar[i + 156], 48)
  const n = parseInt(tar.subarray(i + 124, i + 136).toString(), 8)
  const file = path.slice(8)
  assert.ok(!files.has(file))
  files.set(file, tar.subarray(i + 512, i + 512 + n))
  i += 512 + Math.ceil(n / 512) * 512
}
assert.deepEqual([...files.keys()].sort(), [...allowed, 'SBOM.json'].sort())
const manifest = JSON.parse(files.get('package.json')),
  sbom = JSON.parse(files.get('SBOM.json'))
for (const key of [
  'scripts',
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
  'bundledDependencies',
  'os',
  'cpu',
])
  assert.equal(manifest[key], undefined)
for (const [name, b] of files) {
  if (name !== 'SBOM.json')
    assert.equal(createHash('sha256').update(b).digest('hex'), sbom.files[name]?.sha256)
  if (/^public\/[059]\.ogg$/.test(name)) {
    assert.equal(b.subarray(0, 4).toString(), 'OggS')
    assert.ok(b.equals(readFileSync('guide/' + name.slice(7))))
    continue
  }
  if (/^public\/lab-(192|512|maskable)\.png$/.test(name)) {
    assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    const size = name.includes('192') ? 192 : 512
    assert.equal(b.readUInt32BE(16), size)
    assert.equal(b.readUInt32BE(20), size)
    assert.ok(b.equals(readFileSync('work/icons/' + name.slice(7))))
    continue
  }
  if (/^public\/(examples|studio|pulse)\.png$/.test(name)) {
    assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(b.readUInt32BE(16), 1366)
    assert.equal(b.readUInt32BE(20), 768)
    assert.ok(b.equals(readFileSync('work/previews/' + name.slice(7))))
    continue
  }
  if (name === 'potion8.q8') {
    assert.ok(b.equals(readFileSync('models/potion8.q8')))
    continue
  }
  const s = new TextDecoder('utf-8', { fatal: true }).decode(b)
  assert.ok(
    !b.includes(0) &&
      !/^(MZ|PK|\x7fELF)|data:[^;]{1,60};base64,(TVqQ|AGFzbQ|f0VMRg)|(?:electron\.exe|node-gyp-build|install-electron)/i.test(
        s,
      ),
    name,
  )
}
console.log(
  'Audited',
  files.size,
  'files,',
  sbom.components.length,
  'components, bytes packed/unpacked',
  pack.size,
  pack.unpackedSize || Array.from(files.values()).reduce((n, b) => n + b.length, 0),
)
const paths = []
let fault = ''
let rc
const staged = process.argv.includes('--upgrade')
if (staged) {
  // Repackage the reviewed bits under a prerelease identity in the disposable feed only.
  // This exercises version transitions, not a change to the SQLite schema.
  const previous = join(fixture, 'canary')
  mkdirSync(previous)
  const version = '4.0.0-rc.0'
  for (const [name, b] of files) {
    mkdirSync(dirname(join(previous, name)), { recursive: true })
    writeFileSync(join(previous, name), b)
  }
  const pkg = { ...manifest, version }
  const payload = JSON.stringify(pkg)
  writeFileSync(join(previous, 'package.json'), payload)
  writeFileSync(
    join(previous, 'SBOM.json'),
    JSON.stringify({
      ...sbom,
      version,
      files: {
        ...sbom.files,
        'package.json': {
          bytes: Buffer.byteLength(payload),
          sha256: createHash('sha256').update(payload).digest('hex'),
        },
      },
    }),
  )
  const [meta] = JSON.parse(
    execFileSync(
      process.execPath,
      [npm, 'pack', '--ignore-scripts', '--json', '--pack-destination', fixture],
      { cwd: previous, encoding: 'utf8' },
    ),
  )
  rc = { pkg, bytes: readFileSync(join(fixture, meta.filename)), integrity: meta.integrity }
}
let registry
const mock = createServer((req, res) => {
  paths.push(req.url)
  if (['401', '403', '404'].includes(fault)) {
    res.writeHead(Number(fault))
    return res.end('{"error":"Fixture denied access"}')
  }
  if (rc && req.url === '/artifacts-lab/-/rc.tgz') return res.end(rc.bytes)
  if (req.url === '/artifacts-lab/-/work.tgz') {
    if (fault === 'corrupt') return res.end(Buffer.concat([bytes, Buffer.from('bad')]))
    if (fault === 'interrupted') {
      res.writeHead(200, { 'Content-Length': bytes.length })
      res.write(bytes.subarray(0, 128))
      return setTimeout(() => res.destroy(), 40)
    }
    return res.end(bytes)
  }
  if (req.url !== '/artifacts-lab') {
    res.writeHead(404)
    res.end()
    return
  }
  const { version, name } = manifest
  res.setHeader('content-type', 'application/json')
  res.end(
    JSON.stringify({
      name,
      'dist-tags': { latest: version },
      versions: {
        ...(rc
          ? {
              [rc.pkg.version]: {
                ...rc.pkg,
                dist: { integrity: rc.integrity, tarball: registry + 'artifacts-lab/-/rc.tgz' },
              },
            }
          : {}),
        [version]: {
          ...manifest,
          dist: { integrity: pack.integrity, tarball: registry + 'artifacts-lab/-/work.tgz' },
        },
      },
    }),
  )
})
mock.listen(0, '127.0.0.1')
await once(mock, 'listening')
registry = 'http://127.0.0.1:' + mock.address().port + '/'
const cfg = join(fixture, 'test.npmrc')
writeFileSync(
  cfg,
  'registry=' + registry + '\nignore-scripts=true\naudit=false\nfund=false\nfetch-retries=0\n',
)
const env = {
  ...process.env,
  ARTIFACTS_LAB_WORK_HOME: home,
  npm_config_registry: registry,
  npm_config_cache: join(fixture, 'cache'),
  npm_config_userconfig: cfg,
  npm_config_ignore_scripts: 'true',
  npm_config_yes: 'true',
  npm_config_update_notifier: 'false',
}
for (const k of Object.keys(env))
  if (/token|password|work_keys?|api.?key|work_policy|_auth/i.test(k)) delete env[k]
if (process.env.LAB_WORK_EVIDENCE)
  writeFileSync(
    join(process.env.LAB_WORK_EVIDENCE, 'mirror.json'),
    JSON.stringify({ registry, pid: process.pid, integrity }),
  )
let savedId
const tab = randomUUID()
async function failLaunch(mode, pattern, args = ['artifacts-lab', '--version'], extra = {}) {
  const child = spawn(process.execPath, [join(dirname(npm), 'npx-cli.js'), ...args], {
    cwd,
    env: {
      ...env,
      npm_config_cache: join(fixture, 'fault-' + mode),
      ARTIFACTS_LAB_WORK_HOME: join(fixture, 'error-home'),
      ...extra,
    },
    windowsHide: true,
    timeout: 35000,
  })
  let output = ''
  for (const s of [child.stderr, child.stdout]) s.on('data', (d) => (output += String(d)))
  child.stdin.end('stop\n')
  const [code] = await once(child, 'close')
  assert.ok(code !== 0 && code !== null, mode + ' failed to stop safely')
  assert.match(output, pattern, mode + ' ' + output.slice(-330))
  console.log('Expected refusal:', mode)
}
async function certCheck() {
  const https = await import('node:https')
  const wrong = https.createServer({ pfx: readFileSync(process.env.WORK_TEST_PFX) }, (_, res) =>
    res.end('Unexpected'),
  )
  wrong.listen(0, '127.0.0.1')
  await once(wrong, 'listening')
  try {
    await failLaunch('certificate', /self.signed|certificate|CERT_/i, undefined, {
      npm_config_registry: 'https://127.0.0.1:' + wrong.address().port + '/',
      npm_config_strict_ssl: 'true',
    })
  } finally {
    wrong.close()
  }
}
async function check(offline, prerelease = false, workspace = home) {
  const t = performance.now()
  const child = spawn(
    process.execPath,
    [
      join(dirname(npm), 'npx-cli.js'),
      ...(offline ? ['--offline'] : []),
      prerelease ? 'artifacts-lab@' + rc.pkg.version : 'artifacts-lab',
      '--no-open',
    ],
    { cwd, env: { ...env, ARTIFACTS_LAB_WORK_HOME: workspace }, windowsHide: true },
  )
  let output = ''
  for (const s of [child.stderr, child.stdout]) s.on('data', (d) => (output += String(d)))
  const done = once(child, 'close')
  const wait = async (re) => {
    for (let i = 0; i < 400; i++) {
      if (re.test(output)) return output.match(re)[0]
      if (child.exitCode !== null) break
      await new Promise((r) => setTimeout(r, 75))
    }
    throw Error('Launch failed ' + output.slice(-800))
  }
  try {
    const url = await wait(/http:\/\/127\.0\.0\.1:\d+/)
    console.log(offline ? 'Cached offline' : 'Clean registry', Math.round(performance.now() - t), 'ms')
    const post = (path, body = {}, headers = {}) =>
      fetch(url + path, {
        method: 'POST',
        headers: {
          Origin: url,
          'Content-Type': 'application/json',
          'X-Lab-Work': '4',
          'X-Lab-Tab': tab,
          ...headers,
        },
        body: JSON.stringify(body),
      })
    assert.equal((await post('/call', { key: 'snapshot' })).status, 401)
    const head = await fetch(url)
    assert.match(head.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal(head.headers.get('access-control-allow-origin'), null)
    assert.equal((await fetch(url + '/call')).status, 404)
    assert.equal((await post('/pair', {}, { Origin: 'https://example.invalid' })).status, 403)
    assert.equal((await post('/pair', {}, { 'X-Lab-Work': '' })).status, 403)
    const { id, code } = await (await post('/pair')).json()
    child.stdin.write(code + '\n')
    await wait(/Browser approved/)
    const { key } = await (await post('/claim', { id })).json()
    assert.equal((await post('/claim', { id })).status, 410)
    const headers = { authorization: 'Bearer ' + key }
    const snap = await post('/call', { key: 'snapshot' }, headers)
    assert.equal(snap.status, 200)
    assert.equal((await snap.json()).value.version, prerelease ? rc.pkg.version : manifest.version)
    assert.equal((await post('/logout', {}, headers)).status, 200)
    assert.equal((await post('/call', { key: 'snapshot' }, headers)).status, 401)
    assert.ok(!output.includes(key) && !output.includes(code))
    if (process.argv.includes('--browser')) {
      const { desktopJourney } = await import('./registry/work-journey.mjs')
      savedId = await desktopJourney(url, child, savedId)
    }
    return url
  } finally {
    child.stdin.end('stop\n')
    const [rc] = await done
    assert.equal(rc, 0, 'Work did not stop cleanly')
  }
}
try {
  if (staged) {
    await check(false, true)
    console.log('Prerelease workspace created via npx')
  }
  const url = await check(false)
  if (staged) {
    const storage = join(home, 'Profiles', 'Work')
    const recovery = join(storage, 'Recovery')
    const copy = join(
      recovery,
      readdirSync(recovery).find((p) => p.startsWith('Before-Work-')),
    )
    assert.equal(readFileSync(join(copy, 'host-version.txt'), 'utf8'), rc.pkg.version)
    assert.equal(
      createHash('sha256')
        .update(readFileSync(join(copy, 'library.sqlite')))
        .digest('hex'),
      readFileSync(join(copy, 'SHA256SUMS.txt'), 'utf8').split(' ')[0],
    )
    await failLaunch(
      'downgrade',
      /requires .* or newer/,
      ['artifacts-lab@' + rc.pkg.version, '--no-open'],
      { ARTIFACTS_LAB_WORK_HOME: home },
    )
    const alternate = join(fixture, 'restored')
    const { copyFileSync } = await import('node:fs')
    const restored = join(alternate, 'Profiles', 'Work')
    mkdirSync(restored, { recursive: true })
    for (const f of ['library.sqlite', 'host-version.txt'])
      copyFileSync(join(copy, f), join(restored, f))
    await check(false, true, alternate)
    console.log('Verified recovery copy, version guard and restored workspace')
  }
  assert.ok(paths.includes('/artifacts-lab/-/work.tgz'))
  console.log('Registry paths', paths)
  assert.ok(
    paths.every((x) =>
      ['/artifacts-lab', '/artifacts-lab/-/work.tgz', '/artifacts-lab/-/rc.tgz'].includes(x),
    ),
  )
  if (process.argv.includes('--failures')) {
    for (const [mode, pattern] of [
      ['401', /E401|401 Unauthorized/],
      ['403', /E403|403 Forbidden/],
      ['404', /E404|404 Not Found/],
      ['interrupted', /ECONNRESET|aborted|terminated|socket hang up/],
      ['corrupt', /EINTEGRITY|integrity checksum failed/],
    ]) {
      fault = mode
      await failLaunch(mode, pattern)
    }
    fault = ''
    await failLaunch('version', /ETARGET|No matching version/, ['artifacts-lab@99.99.99'])
    await failLaunch('empty offline', /ENOTCACHED|only-if-cached/, ['--offline', 'artifacts-lab'])
    if (process.env.WORK_TEST_PFX) await certCheck()
    // Only the throwaway fault cache is touched. Verify the bytes and reject links before damaging this fixture.
    const badCache = join(fixture, 'fault-damaged-cache')
    const result = spawn(process.execPath, [npm, 'cache', 'add', 'artifacts-lab@' + manifest.version], {
      cwd,
      env: { ...env, npm_config_cache: badCache },
      windowsHide: true,
      stdio: 'ignore',
      timeout: 30000,
    })
    assert.equal((await once(result, 'close'))[0], 0)
    const hex = createHash('sha512').update(bytes).digest('hex')
    const body = join(
      badCache,
      '_cacache',
      'content-v2',
      'sha512',
      hex.slice(0, 2),
      hex.slice(2, 4),
      hex.slice(4),
    )
    const { realpathSync, lstatSync } = await import('node:fs')
    assert.equal(realpathSync(body), body)
    assert.equal(lstatSync(body).nlink, 1)
    assert.ok(readFileSync(body).equals(bytes))
    writeFileSync(body, Buffer.from('damaged fixture'))
    await failLaunch(
      'damaged-cache',
      /EINTEGRITY|ENOTCACHED|checksum|corrupt|TAR_BAD_ARCHIVE|ENOENT|Z_DATA_ERROR/i,
      ['--offline', 'artifacts-lab@' + manifest.version],
    )
  }
  mock.close()
  if (process.argv.includes('--failures'))
    await failLaunch('unavailable', /ECONNREFUSED|connect refused/)
  assert.equal(await check(true), url)
  assert.ok(!readdirSync(home, { recursive: true }).some((p) => /\.(exe|node|dll|wasm|ps1)$/i.test(p)))
  assert.equal(readdirSync(cwd).length, 0)
  console.log('Passed. Registry requests', paths.length, 'fixture', fixture)
} finally {
  mock.close()
}
