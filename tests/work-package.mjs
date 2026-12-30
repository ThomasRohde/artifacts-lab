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
let registry
const mock = createServer((req, res) => {
  paths.push(req.url)
  if (req.url === '/artifacts-lab/-/work.tgz') return res.end(bytes)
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
if (process.env.LAB_WORK_EVIDENCE)
  writeFileSync(
    join(process.env.LAB_WORK_EVIDENCE, 'mirror.json'),
    JSON.stringify({ registry, pid: process.pid, integrity }),
  )
let savedId
const tab = randomUUID()
async function check(offline) {
  const t = performance.now()
  const child = spawn(
    process.execPath,
    [join(dirname(npm), 'npx-cli.js'), ...(offline ? ['--offline'] : []), 'artifacts-lab', '--no-open'],
    { cwd, env, windowsHide: true },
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
    assert.equal(snap.status, 200, (await snap.text()).slice(0, 200))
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
  const url = await check(false)
  assert.ok(paths.includes('/artifacts-lab/-/work.tgz'))
  console.log('Registry paths', paths)
  assert.ok(paths.every((x) => ['/artifacts-lab', '/artifacts-lab/-/work.tgz'].includes(x)))
  mock.close()
  assert.equal(await check(true), url)
  assert.ok(!readdirSync(home, { recursive: true }).some((p) => /\.(exe|node|dll|wasm|ps1)$/i.test(p)))
  assert.equal(readdirSync(cwd).length, 0)
  console.log('Passed. Registry requests', paths.length, 'fixture', fixture)
} finally {
  mock.close()
}
