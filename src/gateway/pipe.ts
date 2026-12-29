import { createServer, type Socket, type Server } from 'node:net'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  mkdirSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
  readdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { Router, command, type Registration, type ClientType } from './router'
import { fail, failure } from './store'

export type Cipher = { seal: (s: string) => Promise<string>; open: (s: string) => Promise<string> }
export const uid = () => randomBytes(16).toString('hex')
const hex = z.string().regex(/^[0-9a-f]{32}$/)
export const mac = (secret: Buffer, text: string) =>
  createHmac('sha256', secret).update(text).digest('base64')
export function same(a: string, b: string) {
  const buf = Buffer.from(a),
    expected = Buffer.from(b)
  return buf.length === expected.length && timingSafeEqual(buf, expected)
}
function regular(path: string) {
  const f = lstatSync(path, { throwIfNoEntry: false })
  if (f && (!f.isFile() || f.nlink !== 1 || f.isSymbolicLink()))
    fail('DENIED', 'Use regular Gateway files.')
}
export function localFolder(path: string) {
  mkdirSync(path, { recursive: true })
  const info = lstatSync(path)
  if (!info.isDirectory() || info.isSymbolicLink()) fail('DENIED', 'Choose a folder without redirects.')
}
export function replace(path: string, data: string | Buffer) {
  regular(path)
  const temp = path + '.' + uid()
  writeFileSync(temp, data, { flag: 'wx' })
  try {
    renameSync(temp, path)
  } catch (e) {
    unlinkSync(temp)
    throw e
  }
}
function native(exe: string, profile: string, id: string, mode: 'seal' | 'drain' | 'probe', input = '') {
  return new Promise<string>((resolve, reject) => {
    const p = execFile(
      exe,
      [mode, '--profile', profile, '--client', id],
      { windowsHide: true, timeout: mode === 'drain' ? 15000 : 4000, maxBuffer: 16384 },
      (err, out) =>
        err ? reject(Error('The Windows client could not complete its request.')) : resolve(out.trim()),
    )
    p.stdin?.on('error', () => {})
    p.stdin?.end(input)
  })
}
export class PipeHost {
  readonly root: string
  readonly exe: string
  readonly name: string
  readonly keys = new Map<string, Buffer>()
  private server?: Server
  private sockets = new Map<Socket, string>()
  private draining = new Set<string>()
  private cleanups = new Set<() => void>()
  wake?: { build: string; sha: string }
  private installed = false
  private tick?: ReturnType<typeof setInterval>
  heartbeat = () => {}
  private closed = false
  public mcp?: (r: Registration, s: Socket, send: (value: unknown) => void) => (value: unknown) => void
  public otherClose?: (id?: string) => void
  constructor(
    readonly router: Router,
    readonly binary: () => string,
    readonly cipher: Cipher,
  ) {
    this.root = join(router.policy.storage, 'Gateway')
    this.exe = join(this.root, 'LabGateway.exe')
    this.name = router.store.get('pipe', '') || 'ArtifactsLab-' + uid()
    router.invalidate = (id) => {
      for (const [socket, client] of this.sockets) if (!id || client === id) socket.destroy()
      this.otherClose?.(id)
    }
  }
  setup() {
    if (this.installed) return
    const exe = readFileSync(this.binary())
    localFolder(this.root)
    regular(this.exe)
    if (!existsSync(this.exe) || !readFileSync(this.exe).equals(exe)) {
      // An older MCP process can still hold its image open. Keep the public path stable.
      try {
        replace(this.exe, exe)
      } catch (e) {
        if (!existsSync(this.exe)) throw e
        const prior = this.exe + '.' + uid() + '.old'
        renameSync(this.exe, prior)
        try {
          replace(this.exe, exe)
        } catch (error) {
          renameSync(prior, this.exe)
          throw error
        }
      }
    }
    for (const name of readdirSync(this.root))
      if (/^LabGateway\.exe\.[0-9a-f]{32}\.old$/.test(name)) {
        const file = join(this.root, name)
        try {
          regular(file)
          unlinkSync(file)
        } catch {
          /* in use until a client disconnects */
        }
      }
    replace(join(this.root, 'profile.json'), JSON.stringify({ profile: this.router.policy.profile }))
    this.router.store.set('pipe', this.name)
    this.installed = true
  }
  async start() {
    if (this.closed || this.server || !this.router.settings.enabled) return
    if (!(['repository', 'cli', 'http', 'mcp'] as ClientType[]).some((t) => this.router.allowed(t)))
      return
    this.setup()
    for (const r of this.router.clients.values()) {
      if (!r.sealed || !r.enabled || !this.router.allowed(r.type)) continue
      try {
        this.keys.set(r.id, Buffer.from(await this.cipher.open(r.sealed), 'base64'))
      } catch {
        r.error = 'Reconnect this client'
      }
    }
    if (this.closed || this.server) return
    const server = createServer((s) => this.accept(s))
    server.maxConnections = 56
    this.server = server
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen('\\\\.\\pipe\\' + this.name, () => {
          server.off('error', reject)
          resolve()
        })
      })
    } catch {
      this.server = undefined
      fail('UNAVAILABLE', 'The profile endpoint is busy. Restart this profile.')
    }
    server.on('error', () => this.stop())
    this.tick = setInterval(() => {
      this.router.maintenance()
      this.router.sync()
      this.router.flush()
      this.drainPending()
      this.heartbeat()
    }, 10000)
    this.tick.unref()
    this.drainPending()
  }
  stop() {
    if (this.tick) clearInterval(this.tick)
    this.server?.close()
    this.server = undefined
    this.router.invalidate()
    this.keys.clear()
    this.router.flush()
  }
  close() {
    this.closed = true
    this.stop()
  }
  private file(id: string) {
    return join(this.root, hex.parse(id) + '.json')
  }
  private record(r: Registration, credential: string, key = this.keys.get(r.id)) {
    const target = r.grants[0]
    let wake: unknown
    if (
      key &&
      this.wake &&
      this.router.settings.enabled &&
      this.router.settings.wake &&
      this.router.policy.background &&
      this.router.allowed(r.type) &&
      r.enabled &&
      (r.type === 'cli' || r.type === 'mcp') &&
      r.grants.some((g) => this.router.permitted(r, g))
    ) {
      const { build, sha } = this.wake,
        expires = String(r.expires || 0)
      wake = {
        build,
        sha,
        expires,
        proof: mac(
          key,
          ['wake', this.router.policy.profile, r.id, this.name, build, sha, expires].join('|'),
        ),
      }
    }
    return JSON.stringify({
      id: r.id,
      type: r.type,
      pipe: this.name,
      profile: this.router.policy.profile,
      credential,
      wake,
      ...(r.type === 'repository'
        ? {
            app: target.app,
            name: target.name,
            version: target.version,
            agent: r.agent,
            directory: r.directory,
            excluded: r.excluded,
            files: r.files,
            paused:
              !r.enabled ||
              !this.router.settings.enabled ||
              this.router.settings.paused.includes(target.app) ||
              !this.router.allowed(r.type) ||
              !this.router.permitted(r, target),
          }
        : {}),
    })
  }
  async provision(r: Registration) {
    if (!this.router.allowed(r.type) || r.type === 'artifact' || !this.router.settings.enabled)
      fail('DENIED', 'Enable this interface first.')
    const id = hex.parse(r.id)
    await this.start()
    const secret = randomBytes(32)
    const credential = await native(
      this.binary(),
      this.router.policy.profile,
      id,
      'seal',
      secret.toString('base64'),
    )
    r.sealed = await this.cipher.seal(secret.toString('base64'))
    this.router.register(r)
    try {
      writeFileSync(this.file(id), this.record(r, credential, secret), { flag: 'wx' })
      this.keys.set(id, secret)
      if (r.type !== 'repository') {
        const path = join(this.root, r.type + '.default')
        if (!existsSync(path)) replace(path, id)
      }
    } catch (e) {
      this.router.revoke(id)
      this.keys.delete(id)
      throw e
    }
  }
  async probe(r: Registration) {
    this.router.current(r)
    if (
      r.type !== 'repository' ||
      (await native(this.exe, this.router.policy.profile, r.id, 'probe')) !== 'ready'
    )
      fail('UNAVAILABLE', 'Check the repository connection in Lab.')
    this.router.current(r)
  }
  refresh(r: Registration) {
    const path = this.file(r.id)
    regular(path)
    const { credential } = JSON.parse(readFileSync(path, 'utf8'))
    replace(path, this.record(r, credential))
  }
  revoke(id: string) {
    const r = this.router.clients.get(id)
    if (!r) return
    this.router.revoke(id)
    this.keys.delete(id)
    if (r.type === 'artifact') return
    const path = this.file(id)
    if (existsSync(path)) {
      regular(path)
      unlinkSync(path)
    }
    const pointer = join(this.root, r.type + '.default')
    if (existsSync(pointer) && readFileSync(pointer, 'utf8') === id) unlinkSync(pointer)
    this.discardSpool(id)
  }
  discardSpool(id: string) {
    const folder = join(this.root, 'queue-' + hex.parse(id))
    if (!existsSync(folder) || lstatSync(folder).isSymbolicLink()) return
    for (const file of readdirSync(folder))
      if (/^(?:full|\d+-[a-f0-9]{32}\.(?:event(?:\.bad)?|tmp))$/.test(file)) {
        const path = join(folder, file)
        regular(path)
        unlinkSync(path)
      }
  }
  backlog(id: string) {
    const folder = join(this.root, 'queue-' + hex.parse(id))
    const items = existsSync(folder) && !lstatSync(folder).isSymbolicLink() ? readdirSync(folder) : []
    return {
      queued: items.filter((i) => i.endsWith('.event')).length,
      dead: items.filter((i) => i.endsWith('.bad') || i.endsWith('.tmp')).length,
      full: items.includes('full'),
    }
  }
  drainPending() {
    if (!this.server || this.closed) return
    for (const r of this.router.clients.values()) {
      if (
        r.type !== 'repository' ||
        !r.enabled ||
        !this.keys.has(r.id) ||
        this.draining.has(r.id) ||
        this.draining.size >= 3
      )
        continue
      try {
        this.router.current(r)
        const s = this.router.services.get(r.grants[0]?.app)
        if (!s || this.router.state(s) !== 'available' || !this.backlog(r.id).queued) continue
        this.draining.add(r.id)
        void native(this.exe, this.router.policy.profile, r.id, 'drain')
          .catch(() => {
            r.error = 'Queue could not be delivered'
          })
          .finally(() => {
            this.draining.delete(r.id)
            if (!this.closed) this.router.changed()
          })
      } catch {
        continue
      }
    }
  }
  connected(id: string) {
    return [...this.sockets.values()].filter((i) => i === id).length
  }
  private accept(socket: Socket) {
    this.sockets.set(socket, '')
    socket.setTimeout(3000, () => socket.destroy())
    const ctrl = new AbortController()
    let buffered = '',
      auth = '',
      r: Registration | undefined,
      busy = false
    let receive: ((msg: unknown) => void) | undefined
    let unsubscribe: (() => void) | undefined
    const send = (value: unknown) => {
      if (socket.destroyed) return
      if (socket.writableLength > 1048576) {
        socket.destroy()
        return
      }
      socket.write(JSON.stringify(value) + '\n')
    }
    const dispatch = async (client: Registration, msg: unknown) => {
      if (busy) {
        socket.destroy()
        return
      }
      busy = true
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(60000)])
      try {
        const reply = await this.router.call(client, msg, signal)
        if (signal.aborted || socket.destroyed) return
        this.router.current(client)
        send({ value: reply })
        const parsed = command.parse(msg)
        if (parsed.op === 'subscribe') {
          unsubscribe?.()
          socket.setTimeout(0)
          let cursor = (reply as { cursor: number }).cursor
          const service = this.router.resolve(client, parsed.app)
          let timer: ReturnType<typeof setTimeout> | undefined
          const deliver = (id: string) => {
            if (id !== service.id || timer) return
            timer = setTimeout(async () => {
              timer = undefined
              try {
                const page = (await this.router.call(client, { ...parsed, cursor }, ctrl.signal)) as {
                  items: unknown[]
                  cursor: number
                }
                if (!page.items.length) return
                cursor = page.cursor
                send({ value: page })
                deliver(id)
              } catch (e) {
                send({ error: failure(e) })
                socket.end()
              }
            }, 100)
          }
          const untrack = this.router.follow(client.id, service.id, parsed.name!)
          unsubscribe = () => {
            untrack()
            if (timer) clearTimeout(timer)
            this.router.listeners.delete(deliver)
          }
          this.router.listeners.add(deliver)
          deliver(service.id)
        }
      } catch (e) {
        send({ error: failure(e) })
      } finally {
        busy = false
      }
    }
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      try {
        buffered += chunk
        if (buffered.length > (receive ? 1048576 : 4096)) throw Error()
        let i
        while ((i = buffered.indexOf('\n')) >= 0) {
          const line = buffered.slice(0, i)
          buffered = buffered.slice(i + 1)
          if (!r) {
            const intro = z
              .object({ client: hex, nonce: hex, profile: z.literal(this.router.policy.profile) })
              .strict()
              .parse(JSON.parse(line))
            r = this.router.clients.get(intro.client)
            const secret = this.keys.get(intro.client)
            if (!r || !secret || !['repository', 'cli', 'mcp'].includes(r.type)) throw Error()
            this.router.current(r)
            if (this.connected(r.id) >= (r.type === 'repository' ? 20 : 8)) throw Error()
            this.sockets.set(socket, r.id)
            const challenge = uid(),
              basis = [intro.profile, intro.client, intro.nonce, challenge].join('|')
            send({ challenge, proof: mac(secret, 'server|' + basis) })
            auth = mac(secret, 'client|' + basis)
          } else if (!receive) {
            if (!auth || !same(auth, line)) throw Error()
            this.router.current(r)
            auth = ''
            r.last = Date.now()
            const client = r
            if (r.type === 'mcp') {
              if (!this.mcp) throw Error()
              socket.setTimeout(0)
              receive = this.mcp(r, socket, send)
            } else {
              socket.setTimeout(65000)
              receive = (msg) => void dispatch(client, msg)
            }
          } else {
            this.router.current(r)
            receive(JSON.parse(line))
          }
        }
      } catch {
        socket.destroy()
      }
    })
    socket.on('error', () => socket.destroy())
    socket.once('close', () => {
      ctrl.abort()
      this.sockets.delete(socket)
      unsubscribe?.()
    })
  }
}
