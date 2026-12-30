import type { Reads } from './reads'
import { z } from 'zod'
import { inputOf, outputOf, description, type Capability } from '../contracts/surface'
import { safeJSON, validate } from '../contracts/schema'
import type { Registry } from '../core/registry'
import { EventStore, fail, failure, fingerprint, meta, type Service } from './store'

export const clientType = z.enum(['cli', 'mcp', 'http', 'repository', 'artifact'])
export type ClientType = z.infer<typeof clientType>
export type Decision = 'always' | 'ask' | 'deny'
export type Grant = {
  app: string
  fingerprint: string
  name: string
  version: number
  mode: Decision
  repository?: string
}
export type Registration = {
  id: string
  label: string
  type: ClientType
  grants: Grant[]
  enabled: boolean
  created: number
  last?: number
  expires?: number
  sealed?: string
  repository?: string
  directory?: string
  agent?: string
  files?: boolean
  consumer?: string
  consumerHash?: string
  error?: string
  lastEvent?: number
  revoked?: number
  excluded?: string[]
  backup?: string
  installedHash?: string
}
export const command = z
  .object({
    op: z.enum([
      'apps',
      'status',
      'clients',
      'capabilities',
      'query',
      'resource',
      'invoke',
      'emit',
      'publish',
      'subscribe',
      'batch',
    ]),
    app: z.string().min(1).max(128).optional(),
    name: z.string().min(1).max(48).optional(),
    version: z.number().int().positive().optional(),
    input: z.record(z.string(), z.unknown()).optional(),
    meta: meta.optional(),
    cursor: z.number().int().nonnegative().optional(),
    repository: z.string().max(100).optional(),
    batch: z
      .array(z.object({ input: z.record(z.string(), z.unknown()), meta: meta.optional() }).strict())
      .min(1)
      .max(100)
      .optional(),
  })
  .strict()
export type Command = z.infer<typeof command>
export const kinds = {
  query: 'query',
  invoke: 'action',
  emit: 'event',
  publish: 'topic',
  resource: 'resource',
  subscribe: 'topic',
  batch: 'event',
} as const
export type Review = (r: {
  client: Registration
  service: Service
  capability: Capability
  signal?: AbortSignal
}) => Promise<'once' | 'always' | 'deny'>
export type Settings = {
  enabled: boolean
  http: boolean
  wake: boolean
  retention: number
  paused: string[]
  days: Record<string, number>
  yolo: string[]
}
export type Metrics = {
  received: number
  delivered: number
  duplicates: number
  dropped: number
  failed: number
  calls: number
  last: number
  latency: number
}
const empty = (): Metrics => ({
  received: 0,
  delivered: 0,
  duplicates: 0,
  dropped: 0,
  failed: 0,
  calls: 0,
  last: 0,
  latency: 0,
})
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
export class Router {
  reader?: Reads
  readonly store: EventStore
  private transient = new Set<Registration>()
  async authorizedApp(r: Registration, q: Command, signal: AbortSignal) {
    this.transient.add(r)
    try {
      return await this.call(r, q, signal)
    } finally {
      this.transient.delete(r)
    }
  }
  readonly clients = new Map<string, Registration>()
  readonly counters = new Map<string, Metrics>()
  readonly services = new Map<string, Service>()
  private activeStreams = new Map<symbol, { client: string; app: string; name: string }>()
  follow(client: string, app: string, name: string) {
    const key = Symbol()
    this.activeStreams.set(key, { client, app, name })
    return () => {
      this.activeStreams.delete(key)
    }
  }
  subscriptions(client: string) {
    return [...this.activeStreams.values()].filter((s) => s.client === client).map((s) => s.name)
  }
  readonly catalogueListeners = new Set<() => void>()
  readonly listeners = new Set<(app: string, source: string, repository?: string) => void>()
  settings: Settings
  private buckets = new Map<string, { time: number; available: number }>()
  private dirty = false
  private pending = 0
  private revision = -1

  private expiredAt = 0
  private trimTimer?: ReturnType<typeof setTimeout>
  private audit: {
    client: string
    app: string
    name: string
    result: string
    at: number
    count: number
  }[] = []
  nativeAvailable = (_app: string, _operation?: string) => false
  retireNative = (_registration: string, _name?: string) => {}
  native?: (request: {
    registration: string
    capability: string
    app: string
    operation: string
    scope: string
    label: string
    check: () => void
    signal: AbortSignal
  }) => Promise<unknown>
  changed = () => {}
  opened = (_id: string) => false
  invalidate = (_client?: string) => {}
  review?: Review
  probe?: (r: Registration) => Promise<void>
  async probeAll(app: string, scope?: string, signal?: AbortSignal, review?: () => void) {
    if (!this.probe) return
    const clients = [...this.clients.values()].filter(
      (r) =>
        r.type === 'repository' &&
        !r.revoked &&
        r.enabled &&
        r.grants[0]?.app === app &&
        (!scope || r.repository === scope),
    )
    this.limit('test:' + app, Math.min(300, Math.max(1, clients.length) * 60))
    for (const item of clients) {
      signal?.throwIfAborted()
      review?.()
      try {
        this.current(item)
        await this.probe(item)
        delete item.error
      } catch {
        item.error = 'Review repository connection'
      }
    }
    this.dirty = true
  }
  constructor(
    readonly db: Registry,
    readonly sandbox?: EventStore,
  ) {
    this.store = sandbox || new EventStore(db.db)
    this.settings = this.store.get<Settings>('settings', {
      enabled: false,
      http: false,
      wake: false,
      retention: 30,
      paused: [],
      days: {},
      yolo: [],
    })
    for (const r of this.store.get<Registration[]>('clients', [])) this.clients.set(r.id, r)
    this.audit = this.store.get('audit', [])
    for (const [k, v] of Object.entries(this.store.get<Record<string, Metrics>>('counters', {})))
      this.counters.set(k, v)
    this.sync()
  }
  get policy() {
    return this.db.policy
  }
  maintenance() {
    const now = Date.now()
    if (this.expiredAt <= now) this.sweep()
    for (const r of this.clients.values())
      if (r.enabled && r.expires && r.expires <= now) {
        r.enabled = false
        this.retireNative(r.id)
        this.invalidate(r.id)
        this.dirty = true
        this.changed()
      }
  }
  sync() {
    if (this.sandbox || this.revision === this.db.projectsRevision) return
    this.revision = this.db.projectsRevision
    const prev = [...this.services.values()]
    this.services.clear()
    for (const p of this.db.all('project')) {
      const v = p.installed?.manifest
      if (!p.archived && v?.sdkVersion === 2 && v.gateway) {
        this.services.set(p.id, {
          id: p.id,
          name: v.name,
          spec: v.gateway,
          fingerprint: fingerprint(
            v.gateway.capabilities.some((c) => c.handler === 'pc')
              ? [v.gateway, p.installed!.hash]
              : v.gateway,
          ),
        })
      }
    }
    const renamed = prev.some((s) => this.services.get(s.id)?.name !== s.name)
    const changed = prev.filter((s) => this.services.get(s.id)?.fingerprint !== s.fingerprint)
    if (changed.length) {
      this.settings.yolo = this.settings.yolo.filter(
        (id) => !this.clients.get(id)?.grants.some((g) => changed.some((s) => s.id === g.app)),
      )
      this.save()
      this.invalidate()
    }
    if (renamed && !changed.length) for (const notify of this.catalogueListeners) notify()
    if (this.expiredAt < Date.now()) this.sweep()
  }
  sweep() {
    this.expiredAt = Date.now() + 60000
    clearTimeout(this.trimTimer)
    let remaining = false
    for (const s of this.services.values()) {
      if (this.store.trim(s.id, s.spec.maxEvents, this.days(s), Date.now(), true, 1000)) remaining = true
    }
    if (remaining) {
      this.trimTimer = setTimeout(() => {
        if (this.store.db.isOpen) this.sweep()
      }, 35)
      this.trimTimer.unref()
    }
  }
  days(s: Service) {
    return Math.min(
      this.settings.days[s.id] || this.settings.retention,
      s.spec.retentionDays,
      this.policy.gateway?.retentionDays || 365,
    )
  }
  metrics(app: string) {
    if (!this.counters.has(app)) this.counters.set(app, empty())
    return this.counters.get(app)!
  }
  flush() {
    if (!this.dirty) return
    this.store.atomic(() => {
      this.store.set('audit', this.audit)
      this.store.set('clients', [...this.clients.values()])
      this.store.set('counters', Object.fromEntries(this.counters))
    })
    this.dirty = false
  }
  save() {
    this.store.set('settings', this.settings)
    this.dirty = true
    this.flush()
    this.changed()
  }
  allowed(type: ClientType) {
    const p = this.policy,
      policy = p.gateway
    if (
      p.profile === 'Work' &&
      (!policy?.clients.includes(type) ||
        (type === 'http' && !policy.http) ||
        (type === 'mcp' && !policy.mcp) ||
        (type === 'repository' && !policy.collection))
    )
      return false
    return type !== 'artifact' || p.sharing
  }
  state(s: Service) {
    if (!this.settings.enabled) return 'disabled'
    if (this.settings.paused.includes(s.id)) return 'suspended'
    if (!(this.policy.background && s.spec.background) && !this.opened(s.id)) return 'window closed'
    return 'available'
  }
  service(id: string) {
    this.sync()
    const s = this.services.get(id)
    if (!s) fail('UNAVAILABLE', 'Open an installed Gateway app.')
    return s
  }
  grant(app: string, name: string, mode: Decision = 'always', repository?: string): Grant {
    const s = this.service(app),
      cap = s.spec.capabilities.find((c) => c.name === name)
    if (!cap?.discoverable) fail('UNDECLARED', 'Choose a published capability.')
    return {
      app,
      name,
      version: cap.version,
      fingerprint: s.fingerprint,
      mode,
      ...(repository ? { repository } : {}),
    }
  }
  register(r: Registration) {
    if (!this.allowed(r.type) || !r.grants.length || this.clients.has(r.id) || this.clients.size >= 100)
      fail('DENIED', 'Check the client, permissions and profile policy.')
    if (!r.grants.every((g) => this.permitted(r, g)))
      fail('DENIED', 'A permission is blocked or out of date.')
    this.clients.set(r.id, r)
    this.save()
  }
  current(r: Registration) {
    this.sync()
    if (
      !this.settings.enabled ||
      !this.allowed(r.type) ||
      !r.enabled ||
      r.revoked ||
      (this.clients.get(r.id) !== r && !this.transient.has(r)) ||
      (r.expires && r.expires <= Date.now()) ||
      (r.type === 'http' && !this.settings.http)
    )
      fail('DENIED', 'Review this client in Connections → Gateway.')
    if (r.consumer) {
      const p = this.db.get('project', r.consumer)
      if (!p || p.archived || !p.installed || r.consumerHash !== p.installed.hash)
        fail('DENIED', 'Review the updated client application.')
    }
    if (
      r.type === 'repository' &&
      this.policy.profile === 'Work' &&
      (r.agent !== 'Codex' ||
        r.files ||
        !this.policy.gateway?.repositories.some((p) => p.toLowerCase() === r.directory?.toLowerCase()))
    )
      fail('DENIED', 'This checkout is outside the configured repository list.')
  }
  permitted(r: Registration, g: Grant) {
    const s = this.services.get(g.app),
      p = this.policy
    const c = s?.spec.capabilities.find((k) => k.name === g.name && g.version === k.version)
    if (!s || !c || !c.discoverable || s.fingerprint !== g.fingerprint || g.mode === 'deny') return false
    if (
      c.handler === 'pc' &&
      (!['mcp', 'cli', 'http'].includes(r.type) ||
        !!g.repository ||
        !p.background ||
        !this.nativeAvailable(s.id, c.operation))
    )
      return false
    if (r.type === 'repository') {
      if (
        !c.preset ||
        c.kind !== 'event' ||
        !r.repository ||
        g.mode !== 'always' ||
        !p.background ||
        !s.spec.background
      )
        return false
      if (
        p.profile === 'Work' &&
        (r.agent !== 'Codex' ||
          r.files ||
          !p.gateway?.repositories.some((path) => path.toLowerCase() === r.directory?.toLowerCase()))
      )
        return false
    }
    if (p.profile === 'Work') {
      if (
        !p.gateway?.capabilities.includes(c.name) &&
        !p.gateway?.capabilities.includes(s.id + '/' + c.name)
      )
        return false
      if ((c.preset && !p.gateway.collection) || (c.handler === 'report' && !p.gateway.export))
        return false
    }
    return true
  }
  list(r: Registration) {
    this.current(r)
    return [...this.services.values()]
      .map((s) => ({
        id: s.id,
        name: s.name,
        alias: slug(s.name),
        state: this.state(s),
        capabilities: s.spec.capabilities
          .filter(
            (c) =>
              c.discoverable &&
              r.grants.some((g) => g.app === s.id && g.name === c.name && this.permitted(r, g)),
          )
          .map((c) => description(c, s.spec)),
      }))
      .filter((s) => s.capabilities.length)
  }
  resolve(r: Registration, id?: string) {
    const names = new Set(r.grants.filter((g) => this.permitted(r, g)).map((g) => g.app))
    if (id && names.has(id)) return this.service(id)
    const found = [...this.services.values()].filter(
      (s) => names.has(s.id) && id && [slug(s.name), s.name].includes(id),
    )
    if (found.length > 1) fail('AMBIGUOUS', 'Several apps match. Choose the installation ID from apps.')
    if (!found.length) fail('DENIED', 'Select an app authorized for this client.')
    return found[0]
  }
  revoke(id: string) {
    const r = this.clients.get(id)
    if (!r) return
    r.enabled = false
    r.revoked = Date.now()
    delete r.sealed
    this.settings.yolo = this.settings.yolo.filter((k) => k !== id)
    this.buckets.delete(id)
    this.buckets.delete('mcp:' + id)
    this.retireNative(id)
    this.invalidate(id)
    if (r.type !== 'repository' || !r.directory) this.clients.delete(id)
    this.save()
  }
  forget(app: string, erase: boolean) {
    for (const r of [...this.clients.values()])
      if (r.consumer === app || r.grants.some((g) => g.app === app)) {
        r.grants = r.grants.filter((g) => g.app !== app)
        if (!r.grants.length || r.consumer === app) this.revoke(r.id)
        else this.invalidate(r.id)
      }
    if (erase) {
      this.store.clear(app)
      this.counters.delete(app)
      this.audit = this.audit.filter((x) => x.app !== app)
      delete this.settings.days[app]
      this.settings.paused = this.settings.paused.filter((id) => id !== app)
    }
    this.save()
  }
  status(app?: string) {
    this.sync()
    return {
      profile: this.policy.profile,
      enabled: this.settings.enabled,
      pending: this.pending,
      services: [...this.services.values()]
        .filter((s) => !app || s.id === app)
        .map((s) => ({
          id: s.id,
          name: s.name,
          state: this.state(s),
          days: this.days(s),
          ...this.store.size(s.id),
          ...this.metrics(s.id),
        })),
      recent: this.audit.filter((x) => !app || x.app === app),
    }
  }
  private record(r: Registration, s: Service, c: Capability, result: string, start: number, n = 1) {
    const now = Date.now(),
      m = this.metrics(s.id),
      previous = this.audit[0]
    if (
      previous &&
      previous.app === s.id &&
      previous.client === r.id &&
      previous.name === c.name &&
      previous.result === result &&
      now - previous.at < 300000
    ) {
      previous.at = now
      previous.count += n
    } else {
      this.audit.unshift({ client: r.id, app: s.id, name: c.name, result, at: now, count: n })
      this.audit.length = Math.min(100, this.audit.length)
    }
    m.calls++
    m.latency = Math.round((performance.now() - start) * 100) / 100
    if (result !== 'OK') m.failed++
    else {
      m.last = now
      r.last = now
      delete r.error
    }
    this.dirty = true
  }
  limit(id: string, units = 1) {
    const now = Date.now()
    const b = this.buckets.get(id) || { time: now, available: 300 }
    b.available = Math.min(300, b.available + (now - b.time) * 0.12)
    b.time = now
    this.buckets.set(id, b)
    if (b.available < units) fail('BUSY', 'Slow down and retry with the same event ID.')
    b.available -= units
  }
  async call(r: Registration, raw: unknown, signal?: AbortSignal, progress?: (n: number) => void) {
    signal?.throwIfAborted()
    this.current(r)
    safeJSON(raw, 512000)
    const q = command.parse(raw)
    this.limit(r.id, q.batch?.length)
    const discovery = ['apps', 'status', 'clients', 'capabilities'].includes(q.op)
    if (
      (discovery &&
        (q.name !== undefined ||
          q.version !== undefined ||
          q.input !== undefined ||
          (q.app !== undefined && q.op !== 'capabilities'))) ||
      (q.op !== 'batch' && q.batch !== undefined) ||
      (q.op === 'batch' && (q.input !== undefined || !q.batch)) ||
      (q.op !== 'subscribe' && (q.repository !== undefined || q.cursor !== undefined)) ||
      (q.op === 'subscribe' && q.input !== undefined) ||
      (q.meta !== undefined && q.op !== 'invoke' && q.op !== 'emit')
    )
      fail('INVALID', 'Only use fields supported by this operation.')
    if (r.type === 'repository' && q.op === 'status') {
      const g = r.grants[0]
      if (!g || !this.permitted(r, g) || this.state(this.service(g.app)) !== 'available')
        fail('DENIED', 'Review this repository in Lab.')
      return { profile: this.policy.profile, enabled: true }
    }
    if (r.type === 'repository' && q.op !== 'emit' && q.op !== 'batch')
      fail('DENIED', 'Repository clients can only submit events.')
    if (q.op === 'status')
      return {
        profile: this.policy.profile,
        enabled: true,
        client: r.label,
        available: this.list(r).length,
      }
    if (q.op === 'clients')
      return [{ id: r.id, label: r.label, profile: this.policy.profile, permissions: this.list(r) }]
    if (q.op === 'apps')
      return this.list(r).map(({ capabilities, ...a }) => ({ ...a, count: capabilities.length }))
    const s = this.resolve(r, q.app)
    if (q.op === 'capabilities') return this.list(r).find((a) => a.id === s.id)?.capabilities || []
    const grant = r.grants.find((g) => g.app === s.id && g.name === q.name && this.permitted(r, g))
    const c = s.spec.capabilities.find((x) => x.name === q.name && x.version === grant?.version)
    if (
      !grant ||
      !c ||
      c.kind !== kinds[q.op] ||
      q.op === 'publish' ||
      (q.version && q.version !== c.version)
    )
      fail('DENIED', 'This operation is outside the approved scope.')
    const start = performance.now()
    try {
      if (q.op === 'batch') {
        if (!q.batch) fail('INVALID', 'Send a batch.')
        for (const item of q.batch) validate(inputOf(c), item.input)
      } else if (q.op !== 'subscribe') validate(inputOf(c), q.input || {})
      if (this.state(s) !== 'available') fail('UNAVAILABLE', 'Resume this app or open its window.')
      if (
        grant.mode === 'ask' &&
        !(
          this.policy.yolo &&
          this.policy.profile === 'Personal' &&
          this.settings.yolo.includes(r.id) &&
          c.sensitivity !== 'sensitive'
        )
      ) {
        if (!this.review || this.pending >= 4 || q.op === 'subscribe')
          fail('APPROVAL', 'Review access in Connections.')
        this.pending++
        let decision
        try {
          decision = await this.review({ client: r, service: s, capability: c, signal })
        } finally {
          this.pending--
        }
        this.current(r)
        signal?.throwIfAborted()
        if (!r.grants.includes(grant) || !this.permitted(r, grant) || this.state(s) !== 'available')
          fail('CHANGED', 'Access changed during review.')
        if (decision === 'deny') fail('DENIED', 'Access was declined.')
        if (decision === 'always') {
          grant.mode = 'always'
          this.save()
        }
      }
      if (this.expiredAt < Date.now()) this.sweep()
      progress?.(0)
      if (c.handler === 'test') {
        const check = () => {
          this.current(r)
          if (!r.grants.includes(grant) || !this.permitted(r, grant) || this.state(s) !== 'available')
            fail('CHANGED', 'Access changed.')
        }
        await this.probeAll(s.id, grant.repository, signal, check)
        check()
      }
      const result =
        c.handler === 'pc'
          ? await this.nativeAction(r, s, c, grant, signal)
          : await this.run(s, c, q, r, grant.repository, signal)
      if (c.kind === 'query' || c.kind === 'resource' || c.handler === 'report') {
        this.current(r)
        signal?.throwIfAborted()
        if (!r.grants.includes(grant) || !this.permitted(r, grant) || this.state(s) !== 'available')
          fail('CHANGED', 'Access changed during the read.')
      }
      this.record(r, s, c, 'OK', start, q.batch?.length)
      progress?.(1)
      return result
    } catch (e) {
      this.record(r, s, c, failure(e).code, start)
      throw e
    }
  }
  private async nativeAction(
    r: Registration,
    s: Service,
    c: Capability,
    grant: Grant,
    signal?: AbortSignal,
  ) {
    if (
      !this.native ||
      !c.operation ||
      c.kind !== 'action' ||
      c.sensitivity !== 'sensitive' ||
      this.sandbox ||
      this.clients.get(r.id) !== r
    )
      fail('DENIED', 'PC operations require a registered client and the installed host.')
    const controller = new AbortController()
    const active = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(120000),
      ...(signal ? [signal] : []),
    ])
    const check = () => {
      active.throwIfAborted()
      this.current(r)
      if (
        !r.grants.includes(grant) ||
        !this.permitted(r, grant) ||
        grant.fingerprint !== s.fingerprint ||
        this.state(s) !== 'available'
      )
        fail('CHANGED', 'Access changed during the operation.')
    }
    check()
    const timer = setInterval(() => {
      try {
        check()
      } catch {
        controller.abort()
      }
    }, 150)
    try {
      const answer = await this.native({
        registration: r.id,
        capability: c.name,
        app: s.id,
        operation: c.operation,
        check,
        signal: active,
        label: r.label + ' · ' + r.type.toUpperCase() + ' · ' + r.id.slice(0, 8) + ' → ' + c.name,
        scope: fingerprint([r.id, r.type, r.created, grant.fingerprint, c.name, c.version]),
      })
      check()
      safeJSON(answer, 128000)
      validate(outputOf(c, s.spec), answer)
      // No process logs, exit diagnostics, env or raw caller input cross this boundary.
      return answer
    } catch (error) {
      if (active.aborted) fail('CANCELLED', 'Operation stopped or client access changed.')
      const code = String((error as { code?: unknown })?.code)
      if (['DENIED', 'POLICY', 'CANCELLED', 'CHANGED', 'TIMEOUT', 'APPROVAL'].includes(code))
        fail(code, 'Check PC Access in Lab.')
      fail('UNAVAILABLE', 'The app could not return a valid result. Check Activity in Lab.')
    } finally {
      clearInterval(timer)
    }
  }
  owner(id: string, request: Command, signal?: AbortSignal) {
    const s = this.service(id),
      q = command.parse(request)
    const c = s.spec.capabilities.find((c) => c.name === q.name)
    if (
      !c ||
      !Object.hasOwn(kinds, q.op) ||
      c.kind !== kinds[q.op as keyof typeof kinds] ||
      (q.version && q.version !== c.version)
    )
      fail('UNDECLARED', 'Declare this operation in the app manifest.')
    if (this.settings.paused.includes(id) && ['emit', 'batch'].includes(q.op))
      fail('UNAVAILABLE', 'Collection is paused.')
    if (
      !this.sandbox &&
      this.policy.profile === 'Work' &&
      ((c.preset && !this.policy.gateway?.collection) ||
        (c.handler === 'report' && !this.policy.gateway?.export))
    )
      fail('DENIED', 'This operation is disabled in this library.')
    this.limit('owner:' + id, q.batch?.length)
    if (c.handler === 'test' && this.probe)
      return this.probeAll(id, undefined, signal).then(() =>
        this.run(s, c, q, undefined, undefined, signal),
      )
    return this.run(s, c, q, undefined, undefined, signal)
  }
  read(
    s: Service,
    c: Capability,
    input: Record<string, unknown>,
    scope?: string,
    signal?: AbortSignal,
  ): any {
    const days = this.days(s),
      epoch = this.store.epoch(s.id)
    s = this.store.active(s, days)
    if (this.reader && this.store.size(s.id).rows >= 2048) {
      return this.reader.run({ service: s, contract: c, input, scope }, signal).then((value) => {
        signal?.throwIfAborted()
        if (
          this.service(s.id).fingerprint !== s.fingerprint ||
          this.days(s) !== days ||
          this.store.epoch(s.id) !== epoch
        )
          fail('CHANGED', 'The service changed while reading.')
        return value
      })
    }
    return this.store.read(s, c, input, scope)
  }
  run(
    s: Service,
    c: Capability,
    q: Command,
    client?: Registration,
    scope?: string,
    signal?: AbortSignal,
  ) {
    signal?.throwIfAborted()
    const a = {
      id: client?.id || s.id,
      repository: client?.repository || scope,
      hook: client?.type === 'repository',
    }
    const input = q.input || {}
    if (q.op !== 'batch' && q.op !== 'subscribe') validate(inputOf(c), input)
    if (q.op === 'subscribe') {
      if (scope && q.repository && scope !== q.repository)
        fail('DENIED', 'Select the approved repository.')
      return this.store.since(
        this.store.active(s, this.days(s)),
        c,
        q.cursor || 0,
        scope || q.repository,
      )
    }
    if (c.handler === 'pc') {
      // Preview can validate an input and display the output contract. Never
      // start a program or fabricate an observed value from a simulated client.
      if (this.sandbox)
        return {
          simulated: true,
          executed: false,
          operation: c.operation,
          expectedResult: outputOf(c, s.spec),
        }
      fail('DENIED', 'Use an approved external client or call lab.pc.execute from the app.')
    }
    if (['health', 'test'].includes(c.handler)) {
      const integrations = [...this.clients.values()]
        .filter(
          (r) =>
            r.type === 'repository' &&
            !r.revoked &&
            r.grants.some((g) => g.app === s.id) &&
            (!scope || r.repository === scope),
        )
        .map((r) => ({
          id: r.repository!,
          name: r.label,
          type: r.agent || 'Repository',
          last: r.lastEvent || null,
          status:
            r.error || (!r.enabled ? 'Paused' : r.lastEvent ? 'Receiving' : 'Waiting for first event'),
        }))
      const out = { integrations }
      validate(outputOf(c, s.spec), out)
      return out
    }
    if (c.kind === 'query' || c.kind === 'resource' || c.handler === 'report')
      return this.read(s, c, input, scope, signal)
    const batch = q.op === 'batch' ? q.batch : [{ input, meta: q.meta }]
    if (!batch) fail('INVALID', 'Send a nonempty batch.')
    if (
      client?.type === 'repository' &&
      batch.some(
        (e) =>
          e.input.agent !== client.agent ||
          client.excluded?.includes(String(e.input.tool)) ||
          (!client.files && e.input.references),
      )
    )
      fail('DENIED', 'This field is outside the collection policy.')
    const stats = this.metrics(s.id)
    const results = this.store.atomic(() => {
      const values = batch.map((e) => {
        signal?.throwIfAborted()
        const out = this.store.write(s, c, a, e.input, e.meta)
        validate(outputOf({ ...c, kind: 'event' }, s.spec), out)
        return out
      })
      this.store.trim(s.id, s.spec.maxEvents, this.days(s), Date.now(), false)
      return values
    })
    const fresh = results.filter((v) => !v.duplicate).length
    stats.received += batch.length
    stats.delivered += fresh
    stats.duplicates += batch.length - fresh
    if (client && c.kind === 'event') client.lastEvent = Date.now()
    this.dirty = true
    if (fresh) for (const l of this.listeners) l(s.id, c.name, a.repository)
    return q.op === 'batch' ? { results } : results[0]
  }
}
