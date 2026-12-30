import { createServer, type Server } from 'node:net'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  lstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  existsSync,
  readdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { Router, type Registration, type ClientType } from './router'
import { fail } from './store'

import { PipeSessions, regular, localFolder, replace, uid, hex, mac, type Cipher } from './session'
export { localFolder, replace, uid, mac, same, type Cipher } from './session'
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
export class PipeHost extends PipeSessions {
  readonly root: string
  readonly exe: string
  readonly name: string
  private server?: Server
  private draining = new Set<string>()
  private cleanups = new Set<() => void>()
  wake?: { build: string; sha: string }
  private installed = false
  private tick?: ReturnType<typeof setInterval>
  heartbeat = () => {}
  private closed = false
  public otherClose?: (id?: string) => void
  constructor(
    router: Router,
    readonly binary: () => string,
    readonly cipher: Cipher,
  ) {
    super(router)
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
}
