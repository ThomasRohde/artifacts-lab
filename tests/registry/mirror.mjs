// Read-only npm mirror for the disposable acceptance test. It has no upstream.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFileSync, createReadStream, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [state, ...dirs] = process.argv.slice(2)
const control = join(state, 'mode')
const registry = new Map(),
  tarballs = new Map()
const base = '/repository/approved/'
const versions = []
for (const dir of dirs) {
  const receipt = JSON.parse(readFileSync(join(dir, 'receipt.json'), 'utf8'))
  versions.push(receipt.version)
  for (const name of ['launcher', 'payload']) {
    const entry = receipt[name]
    assert.equal(entry.name, name === 'launcher' ? 'artifacts-lab' : '@trohde/artifacts-lab-win32-x64')
    assert.match(receipt.version, /^\d+\.\d+\.\d+$/)
    const basename = entry.name.split('/').at(-1)
    assert.equal(entry.filename, entry.name.replace(/^@/, '').replace('/', '-') + '-' + receipt.version + '.tgz')
    const tar = join(dir, entry.filename)
    assert.equal(
      'sha512-' + createHash('sha512').update(readFileSync(tar)).digest('base64'),
      entry.integrity,
    )
    const pkg = JSON.parse(
      execFileSync('tar.exe', ['-xOf', tar, 'package/package.json'], { windowsHide: true }),
    )
    assert.equal(pkg.name, entry.name)
    assert.equal(pkg.version, receipt.version)
    assert.equal(pkg.scripts, undefined)
    assert.deepEqual(
      pkg.dependencies,
      name === 'launcher' ? { '@trohde/artifacts-lab-win32-x64': pkg.version } : undefined,
    )
    const path = base + pkg.name + '/-/' + basename + '-' + receipt.version + '.tgz'
    tarballs.set(path, tar)
    if (!registry.has(pkg.name)) registry.set(pkg.name, {})
    registry.get(pkg.name)[pkg.version] = { ...pkg, dist: { integrity: entry.integrity, tarball: path } }
  }
}
const server = createServer((req, res) => {
  const mode = readFileSync(control, 'utf8').trim()
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  // Only log allowlisted paths, never headers, query strings or credentials.
  const name = path.slice(base.length).replace(/%2f/gi, '/')
  const log = (status, bytes = 0) =>
    appendFileSync(
      join(state, 'registry.jsonl'),
      JSON.stringify({
        time: new Date().toISOString(),
        mode,
        status,
        bytes,
        request: tarballs.has(path) || registry.has(name) ? path : 'unexpected',
      }) + '\n',
    )
  function send(status, data) {
    log(status)
    res.writeHead(status, {
      'content-type': 'application/json',
      'cache-control': status === 200 && mode !== 'no-store' ? 'public, max-age=0' : 'no-store',
    })
    res.end(JSON.stringify(data))
  }
  if (req.method !== 'GET' || !path.startsWith(base)) return send(404, { error: 'Unapproved path' })
  if (mode === 'blocked') return send(403, { error: 'Registry approval required' })
  if (mode === 'unauthorized') return send(401, { error: 'Sign in to your approved registry' })
  if (mode === 'missing' && name === '@trohde/artifacts-lab-win32-x64')
    return send(404, { error: 'Windows package has not been approved' })
  if (tarballs.has(path)) {
    const file = tarballs.get(path)
    const size = statSync(file).size
    log(200, size)
    res.writeHead(200, {
      'content-type': 'application/octet-stream',
      'content-length': size,
      'cache-control': 'public, max-age=3600',
    })
    return createReadStream(file).pipe(res)
  }
  if (!registry.has(name)) return send(404, { error: 'Unknown package' })
  const selected = mode === 'baseline' ? versions[0] : versions.at(-1)
  const visible = {}
  for (const [version, pkg] of Object.entries(registry.get(name))) {
    if (mode === 'baseline' && version !== selected) continue
    visible[version] = { ...pkg, dist: { ...pkg.dist, tarball: origin + pkg.dist.tarball } }
    if (mode === 'integrity' && name === '@trohde/artifacts-lab-win32-x64')
      visible[version].dist.integrity = 'sha512-' + Buffer.alloc(64).toString('base64')
  }
  send(200, { name, 'dist-tags': { latest: selected }, versions: visible })
})
let origin
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port
  writeFileSync(join(state, 'registry.url'), origin + base)
})
