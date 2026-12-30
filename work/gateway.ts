import { createServer } from 'node:net'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { PipeSessions, localFolder, replace, uid } from '../src/gateway/session'
import { mcpChannel } from '../src/gateway/mcp'
import { RepositoryLinks, repository } from '../src/gateway/hooks'
import { gatewayStatus, repositoryInfo } from '../src/gateway/status'
import { management, integration } from '../src/shared/gateway'
import type { Registration, Router } from '../src/gateway/router'
import { z } from 'zod'

type Review = (title: string, detail: string, choices: string[], signal?: AbortSignal) => Promise<number>
const digest = (key: Buffer) => createHash('sha256').update(key).digest('hex')
const secrets = z.record(z.string().min(1).max(1100), z.string().regex(/^[A-Za-z0-9_-]{43}$/))
export class WorkGateway extends PipeSessions {
  readonly nodePath = process.execPath
  readonly root: string
  readonly exe: string
  readonly links: RepositoryLinks
  private readonly pipe = 'LabWork-' + uid()
  private readonly server = createServer((socket) => this.accept(socket))
  private readonly identities: Record<string, string>
  private readonly backupKey?: Buffer
  constructor(
    router: Router,
    private confirm: Review,
  ) {
    super(router)
    this.root = join(router.policy.storage, 'Gateway')
    this.exe = join(this.root, 'lab-work-client.cjs')
    this.links = new RepositoryLinks(this)
    const result = secrets.safeParse(JSON.parse(process.env.ARTIFACTS_LAB_WORK_KEYS || '{}'))
    if (!result.success) throw Error('Check the credential provider configuration.')
    this.identities = result.data
    const backup = this.identities['backup']
    if (backup) this.backupKey = Buffer.from(backup, 'base64url')
    if (
      new Set(Object.values(this.identities).map((k) => digest(Buffer.from(k, 'base64url')))).size !==
      Object.keys(this.identities).length
    )
      throw Error('Each client and hook backup needs a distinct key.')
    delete process.env.ARTIFACTS_LAB_WORK_KEYS
    this.server.maxConnections = 56
    this.mcp = (...args) => mcpChannel(router, ...args)
    router.probe = async (r) => {
      if (!this.keys.has(r.id) || !this.links.inspect(r))
        throw Error('Review hooks and the session credential.')
    }
    router.invalidate = (id) => {
      for (const [s, k] of this.sockets) if (!id || id === k) s.destroy()
    }
    router.review = async ({ client, service, capability, signal }) => {
      const answer = await confirm(
        service.name,
        client.label + ' requests ' + capability.title + ' (' + capability.kind + ').',
        ['Deny', 'Allow once', 'Always allow'],
        signal,
      )
      return answer === 1 ? 'once' : answer === 2 ? 'always' : 'deny'
    }
  }
  readonly cipher = {
    seal: async (text: string) => {
      if (!this.backupKey) throw Error('Supply a separate hook backup key before connecting.')
      const iv = randomBytes(12),
        c = createCipheriv('aes-256-gcm', this.backupKey, iv)
      return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64')
    },
    open: async (text: string) => {
      if (!this.backupKey)
        throw Error('Restore the original backup key to restore the previous hook file.')
      const bytes = Buffer.from(text, 'base64'),
        d = createDecipheriv('aes-256-gcm', this.backupKey, bytes.subarray(0, 12))
      d.setAuthTag(bytes.subarray(-16))
      return Buffer.concat([d.update(bytes.subarray(12, -16)), d.final()]).toString('utf8')
    },
  }
  private credential(r: Registration) {
    const key = this.identities[r.type + ':' + (r.directory || r.label)]
    if (!key) throw Error('No session key for this client. Check the label in Connections.')
    return Buffer.from(key, 'base64url')
  }
  private write() {
    const list = [...this.router.clients.values()]
      .filter((r) => r.enabled && !r.revoked && this.keys.has(r.id))
      .map((r) => ({
        id: r.id,
        type: r.type,
        identity: r.sealed,
        pipe: this.pipe,
        app: r.grants[0].app,
        name: r.grants[0].name,
        directory: r.directory,
      }))
    replace(join(this.root, 'work-clients.json'), JSON.stringify(list))
  }
  async start() {
    if (!this.router.settings.enabled || this.server.listening) return
    if (!(['repository', 'cli', 'mcp'] as const).some((k) => this.router.allowed(k))) return
    if (process.platform !== 'win32') throw Error('The local Gateway currently requires Windows.')
    localFolder(this.root)
    replace(this.exe, readFileSync(join(__dirname, 'lab-work-client.cjs')))
    this.keys.clear()
    for (const r of this.router.clients.values()) {
      if (!r.sealed || r.revoked || !this.router.allowed(r.type)) continue
      try {
        const key = this.credential(r)
        if (digest(key) !== r.sealed) throw Error()
        this.keys.set(r.id, key)
        delete r.error
      } catch {
        r.error = 'Reconnect this credential'
      }
    }
    await new Promise<void>((ok, fail) => {
      this.server.once('error', fail)
      this.server.listen('\\\\.\\pipe\\' + this.pipe, () => {
        this.server.off('error', fail)
        ok()
      })
    })
    this.write()
  }
  close() {
    this.router.invalidate()
    if (this.server.listening) this.server.close()
    this.keys.clear()
  }
  async provision(r: Registration) {
    const key = this.credential(r)
    if (r.type === 'repository' && !this.backupKey)
      throw Error('Configure encrypted hook backups first.')
    await this.enable()
    r.sealed = digest(key)
    this.router.register(r)
    this.keys.set(r.id, key)
    try {
      this.write()
    } catch (err) {
      this.revoke(r.id)
      throw err
    }
  }
  private async enable() {
    this.router.settings.enabled = true
    try {
      await this.start()
      this.router.save()
    } catch (err) {
      this.close()
      this.router.settings.enabled = false
      this.router.save()
      throw err
    }
  }
  refresh(_r: Registration) {
    this.write()
  }
  async forget(id: string, erase: boolean) {
    for (const client of [...this.router.clients.values()]) {
      if (!client.grants.some((g) => g.app === id) && client.consumer !== id) continue
      if (client.type === 'repository') {
        try {
          await this.links.remove(client)
        } catch {
          this.revoke(client.id)
        }
      } else if (client.consumer === id || client.grants.every((g) => g.app === id))
        this.revoke(client.id)
    }
    this.router.forget(id, erase)
    if (this.server.listening) this.write()
  }
  revoke(id: string) {
    this.router.revoke(id)
    this.keys.delete(id)
    if (this.server.listening) this.write()
  }
  info(app: string) {
    return repositoryInfo(this.router, app, this.links, () => ({ queued: 0, dead: 0, full: false }))
  }
  status() {
    return gatewayStatus(
      this.router,
      this,
      { port: 0, streams: 0, connected: () => 0 },
      (id) => this.info(id),
      false,
      '',
    )
  }
  async manage(raw: unknown) {
    const q = management.parse(raw),
      r = this.router
    if (q.op === 'settings') {
      if (q.http || q.wake) throw Error('Keep the terminal open while using the Gateway.')
      if (q.retention) r.settings.retention = Math.min(q.retention, r.policy.gateway?.retentionDays || 7)
      if (q.enabled === true) await this.enable()
      if (q.enabled === false) {
        r.settings.enabled = false
        this.close()
      }
      r.save()
      return { message: 'Gateway settings saved' }
    }
    if (q.op === 'approve') {
      const s = r.service(q.app)
      if (
        s.fingerprint !== q.revision ||
        !r.allowed(q.type) ||
        q.type === 'http' ||
        (q.repository && !this.info(q.app).some((x) => x.id === q.repository))
      )
        throw Error('Review this app and its permissions before granting access.')
      const grants = q.grants.map((g) => {
        const c = s.spec.capabilities.find((x) => x.name === g.name)
        if (!c || c.handler === 'pc' || (c.kind === 'topic' && (g.mode === 'ask' || q.type === 'mcp')))
          throw Error('Unsupported grant')
        return r.grant(q.app, g.name, g.mode, q.repository)
      })
      const id = uid()
      await this.provision({
        id,
        type: q.type,
        label: q.label,
        created: Date.now(),
        enabled: true,
        grants,
        expires: q.hours ? Date.now() + q.hours * 3600000 : undefined,
      })
      return { client: id, message: 'Client connected' }
    }
    if (q.op === 'integration') return this.configure(q.app, q.request)
    if (q.op === 'revoke') {
      this.revoke(q.client)
      return { message: 'Access removed' }
    }
    if (q.op === 'access') {
      const client = r.clients.get(q.client),
        grant = client?.grants.find((g) => g.name === q.name)
      if (!client || !grant || r.service(grant.app).fingerprint !== q.revision)
        throw Error('Review the current service.')
      const next = r.grant(grant.app, grant.name, q.mode, grant.repository)
      if (q.mode !== 'deny' && !r.permitted(client, next))
        throw Error('This client cannot use that operation in this library.')
      client.grants = client.grants.map((g) => (g === grant ? next : g))
      r.invalidate(client.id)
      r.save()
      return { message: 'Permissions updated' }
    }
    throw Error('This operation is unavailable in the browser.')
  }
  async configure(app: string, raw: unknown, signal?: AbortSignal) {
    const q = integration.parse(raw),
      r = this.router,
      s = r.service(app),
      revision = s.fingerprint
    const guard = () => {
      signal?.throwIfAborted()
      if (r.service(app).fingerprint !== revision) throw Error('Review the new version.')
    }
    if (q.command === 'connect') {
      const dirs = r.policy.gateway?.repositories || []
      if (!dirs.length || !r.allowed('repository') || !r.policy.background)
        throw Error('This checkout is outside the configured repository list. Choose a listed checkout.')
      if (q.files || (q.agent && q.agent !== 'Codex'))
        throw Error('Choose a connected Codex checkout to share activity metadata.')
      const selected = await this.confirm(
        'Connect a repository',
        s.name +
          ' will receive Codex activity, session identifiers and test summaries. Lab will add hooks to the chosen checkout. No filenames, prompts, commands or raw output. Review the hooks separately in Codex.',
        ['Cancel', ...dirs],
        signal,
      )
      if (!dirs[selected - 1]) return { cancelled: true }
      guard()
      const c = await this.links.install(
        app,
        q.name || 'development.event',
        repository(dirs[selected - 1]),
      )
      return {
        message: 'Hooks installed. Review this checkout in Codex.',
        repository: c.repository,
        client: c.id,
      }
    }
    const client = [...r.clients.values()].find(
      (c) => c.type === 'repository' && c.grants[0]?.app === app && c.repository === q.repository,
    )
    if (q.command === 'test' && client) {
      const verified =
        this.links.inspect(client) && this.keys.has(client.id) && client.enabled && r.settings.enabled
      return {
        verified,
        message: verified
          ? 'Hooks and session key present. Check the last event to confirm delivery.'
          : 'Review hooks and session credentials.',
      }
    }
    const title = q.command + ' · ' + s.name
    const detail =
      (client?.directory || 'Application service') +
      (q.command === 'clear' || q.deleteHistory
        ? ' · Matching history will be permanently removed.'
        : '') +
      (q.days ? ' · ' + q.days + ' days' : '')
    if (!(await this.confirm(title, detail, ['Cancel', 'Confirm'], signal))) return { cancelled: true }
    guard()
    if (q.command === 'retention' && q.days)
      r.settings.days[app] = Math.min(q.days, s.spec.retentionDays, r.policy.gateway?.retentionDays || 7)
    else if (q.command === 'clear') {
      if (q.repository && !client && !r.store.repositoryNames(app)[q.repository])
        throw Error('Unknown repository')
      const { repository, session, sequence, before } = q
      const removed = r.store.clear(
        app,
        Object.fromEntries(
          Object.entries({ repository, session, sequence, before }).filter(([, v]) => v !== undefined),
        ),
      )
      r.save()
      return { removed, message: 'Selected history cleared' }
    } else if (client) {
      if (q.command === 'remove') {
        await this.links.remove(client)
        if (q.deleteHistory) r.store.clear(app, { repository: q.repository })
      } else if (q.command === 'repair') await this.links.patch(client)
      else if (q.command === 'exclude' && q.tools) client.excluded = q.tools
      else if (['pause', 'resume'].includes(q.command) && !client.revoked)
        client.enabled = q.command === 'resume'
      else throw Error('Review this connection.')
      r.invalidate(client.id)
      if (this.server.listening) this.write()
    } else if (!q.repository && ['pause', 'resume'].includes(q.command)) {
      r.settings.paused = r.settings.paused.filter((id) => id !== app)
      if (q.command === 'pause') r.settings.paused.push(app)
      r.invalidate()
    } else throw Error('Choose an active connection.')
    r.save()
    return { message: 'Gateway updated' }
  }
}
