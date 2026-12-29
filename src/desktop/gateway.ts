import { app, dialog, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, basename, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { description } from '../contracts/surface'
import { integration, management, type Managed, type Integration } from '../shared/gateway'
import { PipeHost, replace, uid } from '../gateway/pipe'
import { Loopback } from '../gateway/http'
import { mcpChannel } from '../gateway/mcp'
import { RepositoryLinks, hookPath } from '../gateway/hooks'
import { Reads } from '../gateway/reads'
import { GatewayActivity } from '../gateway/activity'
import { writeLocalPlugin } from '../gateway/plugin'
import { fail, GatewayError, type Service } from '../gateway/store'
import type { Registration, Router, ClientType } from '../gateway/router'
import type { Lab } from './lab'

const cancelled: Managed = { message: 'No changes made', cancelled: true }
const interfaces: ClientType[] = ['cli', 'http', 'mcp', 'repository', 'artifact']
const cipher = {
  async seal(text: string) {
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      fail('DENIED', 'Unlock Windows secure storage to connect a client.')
    return (await safeStorage.encryptStringAsync(text)).toString('base64')
  },
  async open(text: string) {
    return (await safeStorage.decryptStringAsync(Buffer.from(text, 'base64'))).result
  },
}

export class DesktopGateway {
  readonly router: Router
  readonly host: PipeHost
  readonly http: Loopback
  readonly links: RepositoryLinks
  readonly journal: GatewayActivity
  private editing = false
  private problem = ''
  private closed = false
  constructor(
    private lab: Lab,
    binary: () => string,
  ) {
    const router = (this.router = lab.broker.gateway.router)
    router.reader = new Reads(router.policy.storage)
    this.host = new PipeHost(router, binary, cipher)
    this.http = new Loopback(this.host)
    this.links = new RepositoryLinks(this.host)
    this.journal = new GatewayActivity(router, (id) => this.info(id))
    this.host.heartbeat = () => this.journal.update(this.problem)
    this.host.mcp = (...args) => mcpChannel(router, ...args)
    router.opened = (id) => lab.windows.live.has(id)
    router.probe = async (r) => {
      if (!this.links.inspect(r)) fail('UNAVAILABLE', 'Check hook installation.')
      await this.host.probe(r)
    }
    router.changed = () => {
      if (!this.closed) lab.changed()
    }
    router.review = async ({ client, service, capability, signal }) => {
      if (this.closed || signal?.aborted) return 'deny'
      const decision = await dialog.showMessageBox({
        type: 'question',
        title: 'Artifacts Lab · ' + lab.policy.profile,
        message:
          client.label +
          ' wants to ' +
          (capability.kind === 'query' || capability.kind === 'resource'
            ? 'read from '
            : capability.kind === 'event'
              ? 'send data to '
              : 'make a change in ') +
          service.name,
        detail: [
          capability.title,
          capability.description,
          ...(capability.handler === 'pc'
            ? [
                'This requests a fixed Windows operation. PC Access requires a separate approval for this client.',
              ]
            : []),
          '',
          capability.kind +
            ' · ' +
            capability.name +
            ' v' +
            capability.version +
            ' · ' +
            capability.sensitivity,
          'Client ' + client.id.slice(0, 8) + ' · App ' + service.id.slice(0, 8),
          'Always allow applies only to this client and action. Revoke in Connections → Gateway.',
        ].join('\n'),
        buttons: ['Deny', 'Allow once', 'Always allow this action'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        signal,
      })
      return decision.response === 2 ? 'always' : decision.response === 1 ? 'once' : 'deny'
    }
  }
  async start() {
    try {
      await this.apply()
    } catch (e) {
      this.problem =
        e instanceof GatewayError
          ? e.message
          : 'Check local Windows access and retry in Connections → Gateway.'
    } finally {
      this.journal.update(this.problem)
    }
  }
  close() {
    this.closed = true
    this.journal.update(this.problem)
    this.router.reader?.close()
    this.http.close()
    this.host.close()
    this.lab.broker.gateway.close()
  }
  private async apply() {
    const r = this.router
    this.problem = ''
    r.sync()
    if (!r.settings.http || !r.settings.enabled || !r.allowed('http')) this.http.close()
    if (!r.settings.enabled) {
      this.refreshCollectors()
      this.host.stop()
      this.journal.update()
      return
    }
    await this.host.start()
    if (this.canWake() && r.settings.wake && !this.host.wake) {
      const h = createHash('sha256')
      for await (const chunk of createReadStream(process.execPath)) h.update(chunk)
      this.host.wake = { build: basename(dirname(process.execPath)), sha: h.digest('hex') }
    }
    this.refreshCollectors()
    await this.http.open()
    this.journal.update()
  }
  private refreshCollectors() {
    for (const client of this.router.clients.values()) {
      if (!['repository', 'cli', 'mcp'].includes(client.type) || client.revoked) continue
      try {
        this.host.refresh(client)
      } catch {
        client.error = 'Repair the local helper'
      }
    }
  }
  private repositories(id: string) {
    return [...this.router.clients.values()].filter(
      (r) => r.type === 'repository' && r.grants[0]?.app === id,
    )
  }
  private queue(r: Registration) {
    try {
      return this.host.backlog(r.id)
    } catch {
      return { queued: 0, dead: 0, full: false }
    }
  }
  info(id: string) {
    this.router.service(id)
    return this.repositories(id).map((r) => {
      const installed = this.links.inspect(r)
      const queue = this.queue(r)
      const access = !r.revoked && this.router.permitted(r, r.grants[0]) && this.router.allowed(r.type)
      return {
        id: r.repository,
        name: r.label,
        agent: r.agent,
        installed,
        enabled: r.enabled && access && !this.router.settings.paused.includes(id),
        connected: r.lastEvent || null,
        last: r.lastEvent || null,
        created: r.created,
        files: !!r.files,
        excluded: r.excluded || [],
        ...queue,
        status: r.revoked
          ? 'Access removed'
          : !access
            ? 'Review access'
            : !r.enabled
              ? 'Paused'
              : !installed
                ? 'Repair hooks'
                : r.error ||
                  (queue.full
                    ? 'Queue full'
                    : queue.dead
                      ? 'Check delivery'
                      : queue.queued
                        ? 'Catching up'
                        : r.lastEvent
                          ? 'Receiving'
                          : 'Waiting for ' + r.agent),
      }
    })
  }
  status() {
    const router = this.router
    const basic = router.status()
    const services = basic.services.map((v) => {
      const s = router.service(v.id)
      return {
        ...v,
        revision: s.fingerprint,
        background: s.spec.background,
        maximum: Math.min(s.spec.retentionDays, router.policy.gateway?.retentionDays || 365),
        maxEvents: s.spec.maxEvents,
        open: router.opened(v.id),
        repositories: this.info(v.id),
        capabilities: s.spec.capabilities.map((c) => ({
          ...description(c, s.spec),
          discoverable: c.discoverable,
          development: !!c.preset,
          allowed:
            (c.handler !== 'pc' || router.nativeAvailable(s.id, c.operation)) &&
            (router.policy.profile === 'Personal' ||
              !!router.policy.gateway?.capabilities.some(
                (k) => k === c.name || k === s.id + '/' + c.name,
              )),
        })),
      }
    })
    const clients = [...router.clients.values()].map((r) => {
      const {
        id,
        label,
        type,
        grants,
        created,
        last,
        expires,
        enabled,
        repository,
        directory,
        revoked,
        error,
      } = r
      let preferred = false
      const path = join(this.host.root, type + '.default')
      try {
        preferred = existsSync(path) && readFileSync(path, 'utf8') === id
      } catch {
        preferred = false
      }
      return {
        id,
        label,
        type,
        grants: grants.map((g) => ({ ...g, valid: router.permitted(r, { ...g, mode: 'always' }) })),
        created,
        last,
        expires,
        enabled,
        repository,
        directory,
        revoked,
        error,
        connected: this.host.connected(id) + this.http.connected(id),
        subscriptions: router.subscriptions(id),
        preferred,
        yolo: router.settings.yolo.includes(id),
      }
    })
    return {
      ...basic,
      services,
      clients,
      settings: structuredClone(router.settings),
      allowed: interfaces.filter((i) => router.allowed(i)),
      background: router.policy.background,
      allowYolo: router.policy.yolo && router.policy.profile === 'Personal',
      canWake: this.canWake(),
      retention: router.policy.gateway?.retentionDays || 365,
      problem: this.problem,
      helper: this.host.exe,
      port: this.http.port,
      streams: this.http.streams,
    }
  }
  private canWake() {
    return (
      app.isPackaged &&
      this.router.policy.background &&
      !this.lab.npm &&
      /\\Versions\\\d+\.\d+\.\d+-[a-f0-9]{12}\\Artifacts Lab\.exe$/i.test(process.execPath)
    )
  }
  private validate(id: string) {
    const client = this.router.clients.get(id)
    if (!client) fail('UNAVAILABLE', 'The connection was already removed.')
    return client
  }
  private async run<T>(fn: () => Promise<T>) {
    if (this.closed || this.editing) fail('BUSY', 'Finish the open Gateway review first.')
    this.editing = true
    try {
      return await fn()
    } finally {
      this.editing = false
    }
  }
  async manage(raw: unknown): Promise<Managed> {
    const req = management.parse(raw)
    if (req.op === 'integration') return this.configure(req.app, req.request)
    return this.run(async () => {
      const r = this.router
      const settings = r.settings
      if (req.op === 'settings') {
        if (
          (req.http && !r.allowed('http')) ||
          (req.wake && !this.canWake()) ||
          (req.enabled && !interfaces.some((type) => r.allowed(type)))
        )
          fail('DENIED', 'This profile does not allow that interface.')
        if (req.enabled !== undefined) settings.enabled = req.enabled
        if (req.http !== undefined) settings.http = req.http
        if (req.wake !== undefined) settings.wake = req.wake
        if (req.retention) {
          if (
            !(await this.lab.windows.confirm(
              'Keep records for up to ' + req.retention + ' days?',
              'Older records in services using the profile default will be removed. App and policy limits still apply.',
              'Apply retention',
            ))
          )
            return cancelled
          settings.retention = req.retention
          r.sweep()
        }
        r.save()
        await this.apply()
        return { message: settings.enabled ? 'Gateway preferences saved' : 'External access stopped' }
      }
      if (req.op === 'approve') {
        const service = r.service(req.app)
        if (service.fingerprint !== req.revision)
          fail('CHANGED', 'This app changed. Review access again.')
        if (new Set(req.grants.map((g) => g.name)).size !== req.grants.length)
          fail('INVALID', 'Choose distinct capabilities.')
        if (req.type === 'http' && !settings.http) fail('DENIED', 'Enable local HTTP first.')
        if (
          req.repository &&
          !this.repositories(req.app).some((c) => !c.revoked && c.repository === req.repository)
        )
          fail('DENIED', 'Select one of this app’s connected repositories.')
        const grants = req.grants.map((g) => {
          const c = service.spec.capabilities.find((c) => c.name === g.name)
          if (
            !c?.discoverable ||
            (c.kind === 'topic' && g.mode === 'ask') ||
            (req.type === 'mcp' && c.kind === 'topic')
          )
            fail('INVALID', 'Use standing access for topics and a client that supports subscriptions.')
          if (req.repository && !['query', 'resource', 'topic'].includes(c.kind))
            fail('DENIED', 'Use read-only access for a repository filter.')
          return r.grant(req.app, g.name, g.mode, req.repository)
        })
        const id = uid()
        await this.host.provision({
          id,
          type: req.type,
          label: req.label,
          created: Date.now(),
          enabled: true,
          grants,
          ...(req.hours ? { expires: Date.now() + req.hours * 3600000 } : {}),
        })
        return { message: req.label + ' is ready', client: id }
      }
      const client = this.validate(req.client)
      if (req.op === 'revoke') {
        if (client.type === 'repository') await this.links.remove(client)
        else this.host.revoke(client.id)
        return { message: 'Access removed' }
      }
      if (req.op === 'discard') {
        if (client.type !== 'repository') fail('INVALID', 'Select a repository.')
        if (
          !(await this.lab.windows.confirm(
            'Discard undelivered observations?',
            'This clears the private retry queue and rejected events. Saved history stays in the app.',
            'Discard',
          ))
        )
          return cancelled
        const pending = this.queue(client)
        r.metrics(client.grants[0].app).dropped += pending.queued + pending.dead
        this.host.discardSpool(client.id)
        r.save()
        return { message: 'Retry queue cleared' }
      }
      if (client.type === 'repository' || client.type === 'artifact')
        fail('DENIED', 'Use the integration controls for this client.')
      if (req.op === 'access') {
        const grant = client.grants.find((g) => g.name === req.name)
        if (!grant || r.service(grant.app).fingerprint !== req.revision)
          fail('CHANGED', 'Review the updated app.')
        const next = r.grant(grant.app, req.name, req.mode, grant.repository)
        if (req.mode !== 'deny' && !r.permitted(client, next))
          fail('DENIED', 'This permission is no longer available.')
        Object.assign(grant, next)
        if (req.mode === 'deny') r.retireNative(client.id, grant.name)
        r.invalidate(client.id)
        r.save()
        this.host.refresh(client)
        return { message: 'Access updated. Reconnect open clients.' }
      }
      r.current(client)
      if (req.op === 'default') {
        replace(join(this.host.root, client.type + '.default'), client.id)
        return { message: 'Default client changed for ' + r.policy.profile }
      }
      if (req.op === 'yolo') {
        if (req.on) {
          if (!r.policy.yolo || r.policy.profile !== 'Personal')
            fail('DENIED', 'Automatic approvals are disabled in this profile.')
          if (
            !(await this.lab.windows.confirm(
              'Trust ' + client.label + ' for routine requests?',
              'YOLO skips prompts within the chosen permissions. Sensitive actions, denied access and policy limits still apply.',
              'Trust this client',
            ))
          )
            return cancelled
          r.current(client)
        }
        settings.yolo = settings.yolo.filter((id) => id !== client.id)
        if (req.on) settings.yolo.push(client.id)
        r.invalidate(client.id)
        r.save()
        return { message: req.on ? 'YOLO enabled for this client' : 'Approvals restored' }
      }
      return this.plugin(client)
    })
  }
  private plugin(client: Registration): Managed {
    if (client.type !== 'mcp' || (this.lab.policy.profile === 'Work' && !this.lab.policy.gateway?.mcp))
      fail('DENIED', 'Select an approved MCP client.')
    const dir = join(this.host.root, 'Plugins', client.id)
    writeLocalPlugin(dir, this.host.exe, this.lab.policy.profile, client.id)
    return { message: 'Desktop plugin prepared. Add the local marketplace to your client.', path: dir }
  }
  async configure(id: string, raw: unknown, signal?: AbortSignal): Promise<Managed> {
    return this.run(async () => {
      const q = integration.parse(raw),
        r = this.router
      const s = r.service(id),
        profile = r.policy.profile
      const current = () => {
        if (this.closed || signal?.aborted || r.service(id).fingerprint !== s.fingerprint)
          fail('CHANGED', 'Reopen the app before changing this integration.')
      }
      const consent = async (title: string, details: string, ok: string) => {
        const yes = await this.lab.windows.confirm(
          title,
          profile + ' · ' + s.name + '\n\n' + details,
          ok,
        )
        current()
        return yes
      }
      const refresh = (message: string, more: Partial<Managed> = {}) => {
        r.save()
        this.lab.broker.gateway.refresh(id)
        return { message, ...more }
      }
      if (q.command === 'connect') {
        const agent = q.agent || 'Codex'
        if (r.policy.profile === 'Work' && agent !== 'Codex')
          fail('DENIED', 'Adapter previews are unavailable in Work.')
        if (q.files && (agent !== 'Codex' || r.policy.profile === 'Work'))
          fail('DENIED', 'Only Codex in Personal supports file names.')
        const name = q.name || s.spec.capabilities.find((c) => c.preset)?.name
        if (
          !name ||
          !s.spec.capabilities.some(
            (c) =>
              c.name === name && c.preset === 'development' && c.kind === 'event' && s.spec.background,
          )
        )
          fail('INVALID', 'Choose a background development event.')
        if (!r.allowed('repository') || !r.policy.background)
          fail(
            'DENIED',
            'Repository connections require permission to collect activity in the background.',
          )
        const choice = await dialog.showOpenDialog({
          title: 'Choose a Git repository for ' + s.name,
          properties: ['openDirectory'],
          buttonLabel: 'Review repository',
        })
        if (choice.canceled || !choice.filePaths[0]) return cancelled
        current()
        const dir = choice.filePaths[0]
        if (
          !(await consent(
            'Connect ' + agent + ' to ' + s.name + '?',
            dir +
              '\n\nLab will add observation hooks to ' +
              hookPath[agent] +
              ' in this checkout only. Existing hooks stay intact. Review Git status and keep this local file out of commits. The local Gateway will start for this profile.\n\nShared with this app · time, session and operation IDs, tool category, observed duration and available results. ' +
              (q.files ? 'Up to eight sanitized file references are included. ' : 'No file names. ') +
              'No prompts, source, commands, output or credentials.\n\nCollection can continue with the app closed. Up to 256 encrypted observations can wait locally if Lab exits. History lasts up to ' +
              r.days(s) +
              ' days. Pause or remove in Connections → Gateway.',
            'Connect repository',
          ))
        )
          return cancelled
        if (!r.settings.enabled) {
          r.settings.enabled = true
          r.save()
          await this.apply()
        }
        current()
        const connection = await this.links.install(id, name, dir, q.files, agent)
        try {
          await this.host.probe(connection)
          return refresh(
            agent === 'Codex'
              ? 'Connected. Review the project hooks in Codex with /hooks before your first session.'
              : 'Installed the ' +
                  agent +
                  ' preview. Review project hooks and start a new session. Check for a first observation.',
            { repository: connection.repository, verified: true },
          )
        } catch {
          connection.error = 'Check the helper'
          return refresh('Hooks installed. Test the connection again in Integrations.', {
            repository: connection.repository,
            verified: false,
          })
        }
      }
      if (q.command === 'clear') {
        const filter = {
          ...(q.repository ? { repository: q.repository } : {}),
          ...(q.session ? { session: q.session } : {}),
          ...(q.sequence ? { sequence: q.sequence } : {}),
          ...(q.before ? { before: q.before } : {}),
        }
        const scope = Object.keys(filter).length
          ? Object.keys(filter).join(', ')
          : 'all local service records including saved bookmarks'
        if (
          !(await consent(
            'Delete saved activity?',
            'Delete ' +
              scope +
              ' for this app. This cannot be undone. New observations can still arrive.',
            'Delete records',
          ))
        )
          return cancelled
        const removed = r.store.clear(id, filter)
        return refresh(removed + ' records deleted', { removed })
      }
      if (q.command === 'export') return this.export(s, q, current)
      if (q.command === 'retention') {
        if (!q.days || q.days > Math.min(s.spec.retentionDays, r.policy.gateway?.retentionDays || 365))
          fail('INVALID', 'Choose a retention period within this app’s limit.')
        if (
          !(await consent(
            'Change data retention?',
            'Keep up to ' + q.days + ' days of service records. Older records will be removed now.',
            'Apply retention',
          ))
        )
          return cancelled
        r.settings.days[id] = q.days
        r.sweep()
        return refresh('Retention updated')
      }
      if (!q.repository && ['pause', 'resume'].includes(q.command)) {
        const pause = q.command === 'pause'
        if (
          !(await consent(
            pause ? 'Suspend this service?' : 'Resume this service?',
            pause
              ? 'New events, external requests and repository collection will stop. You can still read saved activity.'
              : 'Previously approved clients can use this service again.',
            pause ? 'Suspend' : 'Resume',
          ))
        )
          return cancelled
        r.settings.paused = r.settings.paused.filter((k) => k !== id)
        if (pause) r.settings.paused.push(id)
        this.refreshCollectors()
        for (const c of r.clients.values()) if (c.grants.some((g) => g.app === id)) r.invalidate(c.id)
        return refresh(pause ? 'Service suspended' : 'Service resumed')
      }
      const client = this.repositories(id).find((c) => c.repository === q.repository)
      if (!client) fail('UNAVAILABLE', 'Select a connected repository.')
      if (q.command === 'remove') {
        if (
          !(await consent(
            'Remove ' + client.label + '?',
            'Stop collection and remove only the hooks added by Lab in ' +
              client.directory +
              '. ' +
              (q.deleteHistory
                ? 'Also permanently delete this repository’s saved activity.'
                : 'Keep recorded history.'),
            'Remove integration',
          ))
        )
          return cancelled
        try {
          await this.links.remove(client)
        } catch {
          return refresh(
            'Access stopped. The hook file could not be updated. Check the original folder and retry removal.',
          )
        }
        if (q.deleteHistory) r.store.clear(id, { repository: q.repository! })
        return refresh('Repository disconnected')
      }
      if (client.revoked || !r.allowed('repository') || !r.permitted(client, client.grants[0]))
        fail('DENIED', 'Review this repository’s access in Connections.')
      if (q.command === 'test' || q.command === 'repair') {
        if (q.command === 'repair') {
          if (client.directory && !existsSync(client.directory)) {
            const moved = await dialog.showOpenDialog({
              title: 'Find the moved ' + client.label + ' checkout',
              properties: ['openDirectory'],
              buttonLabel: 'Check original hooks',
            })
            current()
            if (moved.canceled || !moved.filePaths[0]) return cancelled
            if (
              !(await consent(
                'Reconnect a moved repository?',
                'Keep the history of ' +
                  client.label +
                  ' and repair its original hooks here.\n' +
                  moved.filePaths[0] +
                  '\n\nOnly choose the same checkout. No other folder will be monitored.',
                'Reconnect',
              ))
            )
              return cancelled
            this.links.relocate(client, moved.filePaths[0])
          } else if (
            !(await consent(
              'Restore missing hooks?',
              'Check this checkout and add missing Lab hooks only.\n' + client.directory,
              'Repair',
            ))
          )
            return cancelled
          await this.links.patch(client)
          this.host.refresh(client)
        }
        try {
          if (!this.links.inspect(client)) fail('UNAVAILABLE', 'A hook is missing.')
          await this.host.probe(client)
          delete client.error
          return refresh(
            'Helper and hook file verified. The first real event confirms the agent is sending observations.',
            { verified: true },
          )
        } catch {
          client.error = this.links.inspect(client) ? 'Check service and access' : 'Repair hooks'
          return refresh(client.error + '. Test after resuming collection.', { verified: false })
        }
      }
      if (!['exclude', 'pause', 'resume'].includes(q.command))
        fail('INVALID', 'Select a repository operation.')
      const exclude = q.command === 'exclude',
        pause = q.command === 'pause'
      if (
        !(await consent(
          exclude
            ? 'Update tool exclusions?'
            : pause
              ? 'Pause ' + client.label + '?'
              : 'Resume ' + client.label + '?',
          exclude
            ? 'Exclude from future collection in ' +
                client.label +
                ' · ' +
                (q.tools?.join(', ') || 'none')
            : pause
              ? 'No new observations will be recorded.'
              : 'The approved ' + client.agent + ' hooks will collect metadata again.',
          exclude ? 'Update exclusions' : pause ? 'Pause' : 'Resume',
        ))
      )
        return cancelled
      if (exclude) client.excluded = [...new Set(q.tools || [])]
      else client.enabled = !pause
      this.host.refresh(client)
      r.invalidate(client.id)
      if (client.enabled && !this.host.keys.has(client.id) && client.sealed)
        this.host.keys.set(client.id, Buffer.from(await cipher.open(client.sealed), 'base64'))
      return refresh(exclude ? 'Exclusions updated' : pause ? 'Collection paused' : 'Collection resumed')
    })
  }
  private async export(s: Service, q: Integration, current: () => void): Promise<Managed> {
    const r = this.router
    if (!r.policy.nativeFiles || (r.policy.profile === 'Work' && !r.policy.gateway?.export))
      fail('DENIED', 'Report export is disabled by this profile.')
    const source = s.spec.capabilities.find((c) => c.preset === 'development')
    if (!source) fail('INVALID', 'Choose an app with development activity.')
    const options = await dialog.showSaveDialog({
      title: 'Export a sanitized report · ' + s.name,
      defaultPath: 'development-summary.json',
      filters: [{ name: 'JSON report', extensions: ['json'] }],
    })
    if (options.canceled || !options.filePath) return cancelled
    current()
    const report = {
      generatedAt: new Date().toISOString(),
      summary: await r.read(
        s,
        { ...source, kind: 'query', handler: 'summary', source: source.name },
        {},
        q.repository,
      ),
      byDay: await r.read(
        s,
        { ...source, kind: 'query', handler: 'groups', source: source.name, groupBy: 'day' },
        { limit: 365 },
        q.repository,
      ),
    }
    current()
    writeFileSync(options.filePath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
    return { message: 'Saved totals and daily counts. No paths, prompts or raw activity are included.' }
  }
  async forget(id: string, erase: boolean) {
    for (const client of [...this.router.clients.values()]) {
      if (!client.grants.some((g) => g.app === id)) continue
      if (client.type === 'repository') {
        try {
          await this.links.remove(client)
        } catch {
          this.host.revoke(client.id)
        }
      } else if (client.grants.every((g) => g.app === id)) this.host.revoke(client.id)
    }
    this.router.forget(id, erase)
    this.journal.forget(id)
  }
  async updated(id: string, previous?: string) {
    this.router.sync()
    if (previous && this.router.services.get(id)?.fingerprint !== previous) await this.forget(id, false)
  }
}
