import { checkProfilePaths } from '../src/core/launch'
import { createServer } from 'node:http'
import { createServer as pipe, connect } from 'node:net'
import { readFileSync, mkdirSync, realpathSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { browserLaunch } from './launch'
import { windowAccess } from './window-access'
import { join, resolve } from 'node:path'
import { randomBytes, randomInt, createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { platform } from './platform'
import { redact } from '../src/agents/process'

import { version } from './upgrade'
const opts = process.argv.slice(2)
function option(name: string) {
  const i = opts.indexOf(name)
  if (i < 0) {
    const j = opts.findIndex((s) => s.startsWith(name + '='))
    return j < 0 ? undefined : opts.splice(j, 1)[0].slice(name.length + 1)
  }
  if (!opts[i + 1]) throw Error('Missing ' + name + ' value')
  return opts.splice(i, 2)[1]
}
const token = () => randomBytes(32).toString('base64url')
async function start() {
  if (opts.includes('--version')) return console.log(version)
  if (opts.includes('--help'))
    return console.log(
      'Artifacts Lab ' +
        version +
        '\nUsage: npx artifacts-lab [--no-open] [--port 4210]\nOpens the Library in your default browser. Choose Use my Copilot CLI to build with GitHub Copilot.\nVersion 3 launched the Windows app. For native Windows features, install Artifacts Lab Desktop from GitHub Releases.\nGateway: apps | gateway status | capabilities <app> | query <app> <name> | invoke <app> <name> --stdin | emit <app> <name> --stdin | subscribe <app> <name> | mcp --stdio. Use --client <id> and a scoped session key.\nUse Ctrl+C to stop the server. Closing a tab leaves it running.',
    )
  const profile = option('--profile')?.toLowerCase()
  if (profile && profile !== 'work' && profile !== 'browser')
    throw Error(
      'For Personal, open Artifacts Lab Desktop. Install it from https://github.com/ThomasRohde/artifacts-lab/releases. The browser version was not started.',
    )
  if (
    [
      'apps',
      'capabilities',
      'query',
      'resource',
      'invoke',
      'emit',
      'subscribe',
      'gateway',
      'mcp',
    ].includes(opts[0] === '--client' ? opts[2] : opts[0])
  ) {
    const base = resolve(process.env.ARTIFACTS_LAB_WORK_HOME || join(homedir(), '.artifacts-lab-work'))
    return require(join(__dirname, 'lab-work-client.cjs')).main(
      opts,
      join(base, 'Profiles', 'Work', 'Gateway'),
    )
  }
  const requested = Number(option('--port') ?? 0)
  if (
    !Number.isInteger(requested) ||
    requested < 0 ||
    requested > 65535 ||
    opts.some((x) => x !== '--no-open')
  )
    throw Error('Check the port and arguments with --help.')
  const base = resolve(process.env.ARTIFACTS_LAB_WORK_HOME || join(homedir(), '.artifacts-lab-work'))
  mkdirSync(base, { recursive: true, mode: 0o700 })
  // Expand Windows short names once, before deriving storage paths, handle checks or the lock.
  const root = realpathSync.native(base)
  const legacy = process.env.LOCALAPPDATA && resolve(process.env.LOCALAPPDATA, 'Artifacts Lab')
  if (
    legacy &&
    existsSync(legacy) &&
    (root + '\\').toLowerCase().startsWith((realpathSync.native(legacy) + '\\').toLowerCase())
  )
    throw Error('Choose a library folder outside Desktop.')
  for (const directory of [join(root, 'Profiles'), join(root, 'Profiles', 'Work')]) {
    if (
      existsSync(directory) &&
      realpathSync.native(directory).toLowerCase() !== directory.toLowerCase()
    )
      throw Error('Library folders must not be directory links.')
  }
  checkProfilePaths(root, 'Work')
  const name = createHash('sha256')
    .update(process.platform === 'win32' ? root.toLowerCase() : root)
    .digest('hex')
    .slice(0, 32)
  const socket =
    process.platform === 'win32' ? '\\\\.\\pipe\\ArtifactsLabWork-' + name : join(root, 'work.sock')
  let port = 0,
    lastOpen = 0
  const launch = browserLaunch()
  const auto = !opts.includes('--no-open')
  const lock = pipe((c) => {
    c.on('error', () => {})
    c.setTimeout(1500, () => c.destroy())
    c.once('data', (request) => {
      // The owner opens its own browser. The pipe never hands a session to a caller.
      if (port && String(request) === 'open ' + version && Date.now() - lastOpen > 1000) {
        lastOpen = Date.now()
        launch.open('http://127.0.0.1:' + port)
      }
      c.end(version + ' ' + port)
    })
  })
  const owner = await new Promise<boolean>((ok, fail) => {
    lock.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? ok(false) : fail(e)))
    lock.listen(socket, () => ok(true))
  })
  if (!owner) {
    for (let i = 0; i < 30; i++) {
      const info = await new Promise<string>((ok, fail) => {
        const s = connect(socket)
        s.on('error', fail)
        s.write((auto ? 'open ' : 'status ') + version)
        s.setTimeout(1500, () => s.destroy(Error('Server unavailable')))
        s.once('data', (d) => {
          s.destroy()
          ok(String(d))
        })
      })
      const [v, p] = info.split(' ')
      if (v !== version)
        throw Error('Stop the previous Lab server with Ctrl+C before starting this version.')
      if (/^[1-9]\d{0,4}$/.test(p) && +p <= 65535) {
        const url = 'http://127.0.0.1:' + p
        console.log('Artifacts Lab is already running.\n' + url)
        return
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    throw Error('Workspace is starting. Retry shortly.')
  }
  const sessions = new Map<string, { until: number; tabs: Map<string, string> }>(),
    challenges = new Map<string, { until: number; code: string; approved: boolean }>()
  const streams = new Set<{ owner: string; send: (s: string) => void; end: () => void }>()
  function emit(event: unknown, owner?: string) {
    const line = JSON.stringify(event) + '\n'
    for (const s of streams) if (!owner || s.owner === owner) s.send(line)
  }
  const app = await platform(root, emit, () => Array.from(streams)[0]?.owner)
  const windows = windowAccess((id) => (sessions.get(id)?.until || 0) > Date.now())
  const revoke = (id: string) => {
    windows.unlink(id)
    const session = sessions.get(id)
    sessions.delete(id)
    if (session)
      for (const owner of session.tabs.values()) {
        for (const s of streams) if (s.owner === owner) s.end()
        app.disconnect(owner)
      }
  }
  const heartbeat = setInterval(() => {
    for (const [id, s] of sessions) if (s.until <= Date.now()) revoke(id)
    for (const [id, c] of challenges) if (c.until <= Date.now()) challenges.delete(id)
    for (const s of streams) s.send('\n')
  }, 15000)
  let origin = '',
    budget = 0
  const reset = setInterval(() => (budget = 0), 1000)
  const shell =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Artifacts Lab</title><meta name="theme-color" content="#faf9f6"><meta name="application-name" content="Artifacts Lab"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/lab-192.png"><link rel="apple-touch-icon" href="/lab-192.png"><link rel="stylesheet" href="/shell.css"></head><body style="margin:0"><div id="app"></div><script src="/shell.js"></script></body></html>'
  const frame =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/design.css"></head><body style="margin:0"><div id="root"></div><script src="/channel.js"></script></body></html>'
  const server = createServer(
    { maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      const path = req.url || ''
      const send = (code: number, data: unknown) => {
        res.writeHead(code, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(data))
      }
      const guest = path === '/frame'
      const guide = path === '/guide'
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader(
        'Permissions-Policy',
        'camera=(), microphone=(), geolocation=(), usb=(), bluetooth=()' +
          (guest ? ', display-capture=()' : ''),
      )
      // Let local forms dispatch submit and validation events. The response's
      // form-action 'none' still forbids every network destination.
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src data: blob:" +
          (guest ? '' : " 'self'; manifest-src 'self'") +
          '; media-src data: blob: ' +
          (guide ? "'self'" : '') +
          '; font-src data:; ' +
          (guest
            ? "sandbox allow-scripts allow-forms; script-src 'self' 'unsafe-inline'; frame-ancestors 'self'; connect-src 'none'"
            : "script-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'self'; frame-ancestors 'none'"),
      )
      try {
        if (req.headers.host !== '127.0.0.1:' + port || !origin)
          return send(403, { error: 'Invalid host' })
        if (++budget > 320) return send(429, { error: 'Too many requests' })
        if (req.method === 'GET') {
          if (path === '/ready') return send(200, { app: 'artifacts-lab' })
          if (path === '/manifest.webmanifest') {
            const manifest = JSON.parse(
              readFileSync(join(__dirname, 'public', 'manifest.webmanifest'), 'utf8'),
            )
            // Chromium checks this self-reference before reporting an existing installation.
            manifest.related_applications = [
              { platform: 'webapp', url: origin + path, id: origin + '/' },
            ]
            res.setHeader('Content-Type', 'application/manifest+json')
            return res.end(JSON.stringify(manifest))
          }
          if (
            path === '/offline.html' ||
            /^\/(lab-(192|512|maskable)|examples|studio|pulse)\.png$/.test(path)
          ) {
            res.setHeader(
              'Content-Type',
              path.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8',
            )
            return res.end(readFileSync(join(__dirname, 'public', path.slice(1))))
          }
          if (guide) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            return res.end(shell.replaceAll('/shell.', '/guide.'))
          }
          if (/^\/(0|5|9)\.ogg$/.test(path)) {
            res.setHeader('Content-Type', 'audio/ogg')
            return res.end(readFileSync(join(__dirname, 'public', path.slice(1))))
          }
          if (path === '/' || /^\/app\/[a-f0-9-]{36}$/.test(path) || guest) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            return res.end(guest ? frame : shell)
          }
          if (
            ![
              '/lab-worker.js',
              '/offline.js',
              '/offline.css',
              '/pdf.mjs',
              '/pdf.worker.mjs',
              '/channel.js',
              '/runtime.js',
              '/design.css',
              '/guide.js',
              '/guide.css',
              '/shell.js',
              '/shell.css',
            ].includes(path)
          )
            return send(404, {})
          res.setHeader('Content-Type', path.endsWith('js') ? 'text/javascript' : 'text/css')
          return res.end(readFileSync(join(__dirname, 'public', path.slice(1))))
        }
        // The launcher page is a local file, never a site allowed to call the JSON API.
        if (path === '/open' && req.method === 'POST') {
          if (
            req.headers.origin !== 'null' ||
            req.headers['sec-fetch-mode'] !== 'navigate' ||
            req.headers['sec-fetch-dest'] !== 'document' ||
            req.headers['content-type'] !== 'application/x-www-form-urlencoded' ||
            req.headers['content-length'] !== '49'
          )
            return send(403, { error: 'Invalid browser launch' })
          let body = ''
          for await (const part of req) body += part
          if (!launch.consume(body))
            return send(410, { error: 'This launch expired. Run npx artifacts-lab again.' })
          const id = token()
          challenges.set(id, { code: '', until: Date.now() + 30000, approved: true })
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          return res.end(
            shell.replace('</head>', '<meta name="work-launch" content="' + id + '"></head>'),
          )
        }
        if (
          req.method !== 'POST' ||
          req.headers.origin !== origin ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['x-lab-work'] !== '4' ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')
        )
          return send(403, { error: 'Request denied' })
        const length = Number(req.headers['content-length'])
        if (
          !Number.isSafeInteger(length) ||
          length < 1 ||
          length > (path.startsWith('/window/') ? 1024 : 12000000)
        )
          return send(413, { error: 'Request too large' })
        const parts: Buffer[] = []
        for await (const part of req) parts.push(part)
        const data = JSON.parse(Buffer.concat(parts).toString())
        if (path === '/pair') {
          if (challenges.size >= 12)
            return send(429, {
              error: 'Too many open tabs. Close unused tabs and try again in 90 seconds.',
            })
          const id = token(),
            code = String(randomInt(10000000, 100000000))
          challenges.set(id, { code, until: Date.now() + 90000, approved: false })
          return send(200, { id, code })
        }
        if (path === '/claim') {
          const c = challenges.get(data.id)
          if (!c || c.until < Date.now())
            return send(410, { error: 'Pairing expired. Reload to try again.' })
          if (!c.approved) return send(200, {})
          challenges.delete(data.id)
          const key = token()
          sessions.set(key, { until: Date.now() + 8 * 3600000, tabs: new Map() })
          return send(200, { key })
        }
        if (path === '/window/challenge') return send(200, { challenge: windows.challenge(data?.id) })
        if (path === '/window/resume') {
          const key = await windows.resume(data?.id, data?.challenge, data?.signature)
          return send(200, { key })
        }
        const auth = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1] || ''
        const session = sessions.get(auth)
        if (!session || session.until <= Date.now())
          return send(401, { error: 'Reconnect this browser to Lab.' })
        const tab = String(req.headers['x-lab-tab'] || '')
        if (!/^[a-f0-9-]{36}$/.test(tab)) return send(403, { error: 'Missing tab identity' })
        if (path === '/window/link') return send(200, { linked: await windows.link(auth, data?.id) })
        if (!session.tabs.has(tab)) {
          if (session.tabs.size >= 64) return send(429, { error: 'Close unused tabs first.' })
          session.tabs.set(tab, token())
        }
        const owner = session.tabs.get(tab)!
        if (path === '/logout') {
          revoke(auth)
          return send(200, {})
        }
        if (path === '/stream') {
          if (streams.size >= 50) return send(429, { error: 'Too many open views' })
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
          res.write('\n')
          const s = {
            owner,
            send: (x: string) => {
              if (res.writableLength > 4000000) res.destroy()
              else res.write(x)
            },
            end: () => res.end(),
          }
          streams.add(s)
          res.once('close', () => {
            streams.delete(s)
            if (!Array.from(streams).some((x) => x.owner === owner)) {
              session.tabs.delete(tab)
              app.disconnect(owner)
            }
          })
          return
        }
        if (path !== '/call' || typeof data.key !== 'string') return send(404, {})
        const value = await app.call(owner, data.key, data.value)
        if (!sessions.has(auth)) return send(401, { error: 'This browser has been disconnected.' })
        send(200, { value })
      } catch (e) {
        if (!res.headersSent) send(400, { error: redact(e) })
      }
    },
  )
  server.maxConnections = 120
  const portPath = join(root, 'work-port')
  let previous = 0
  try {
    const n = Number(readFileSync(portPath, 'utf8'))
    if (Number.isInteger(n) && n >= 1024 && n <= 65535) previous = n
  } catch {}
  const listen = (n: number) =>
    new Promise<void>((ok, fail) => {
      server.once('error', fail)
      server.listen(n, '127.0.0.1', () => {
        server.off('error', fail)
        ok()
      })
    })
  try {
    await listen(requested || previous)
  } catch (e: any) {
    if (requested || !previous || !['EADDRINUSE', 'EACCES'].includes(e.code)) throw e
    await listen(0)
  }
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error('No loopback port available')
  port = addr.port
  // A browser installation, shortcuts, and its offline content belong to one
  // origin. A temporary port collision must not permanently move them.
  if (!previous || requested || previous === port) writeFileSync(portPath, String(port), { mode: 0o600 })
  else console.log('The usual Lab port is busy. Using a temporary address for this session.')
  origin = 'http://127.0.0.1:' + port
  console.log(
    'Artifacts Lab ' +
      version +
      '\n\n' +
      origin +
      (auto
        ? '\nType open to reopen the Library.'
        : '\nOpen the address above and type the number shown in your browser here.') +
      ' Type revoke to disconnect browsers. Ctrl+C stops Lab.',
  )
  const terminal = createInterface({ input: process.stdin, terminal: false })
  terminal.on('line', (line) => {
    if (line.trim() === 'stop') return stop()
    if (line.trim() === 'open') return open()
    if (line.trim() === 'revoke') {
      launch.clear()
      challenges.clear()
      for (const id of sessions.keys()) revoke(id)
      console.log('Browser sessions revoked.')
      return
    }
    for (const c of challenges.values())
      if (c.code && c.until > Date.now() && c.code === line.replace(/\s/g, '')) {
        c.approved = true
        console.log('Browser approved.')
        return
      }
    console.log('Type open to open the Library, or enter the current number from your browser.')
  })
  let stopping = false
  const stop = () => {
    if (stopping) return
    stopping = true
    launch.clear()
    clearInterval(heartbeat)
    clearInterval(reset)
    server.close()
    server.closeAllConnections()
    terminal.close()
    void app.close().finally(() => lock.close(() => process.exit(0)))
    setTimeout(() => process.exit(0), 5500).unref()
  }
  terminal.once('close', () => {
    if (server.listening) stop()
  })
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  function open() {
    if (!launch.open(origin))
      console.log('Open the address above in your browser and follow the instructions.')
  }
  if (auto) open()
}
start().catch((e) => {
  console.error(
    e.code === 'EADDRINUSE' ? 'That port is in use. Choose another --port or omit it.' : redact(e),
  )
  process.exit(1)
})
