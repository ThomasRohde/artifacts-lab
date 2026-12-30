import { DatabaseSync } from 'node:sqlite'
import { gatewayContracts } from '../contracts/gateway'
import { stop, recovery, type Code } from '../contracts/errors'
import { inputOf, description, type Capability, type Surface } from '../contracts/surface'
import { validate } from '../contracts/schema'
import type { Request, Environment, Adapter } from '../core/adapter'
import { Router, command, kinds, type Command, type Registration } from './router'
import { EventStore, GatewayError, fingerprint } from './store'

export class GatewayAdapter {
  readonly router: Router
  private preview?: Router
  private pending = new Map<string, ReturnType<typeof setTimeout>>()
  private watching = new Map<
    string,
    { request: Request; owner: string; topic: string; hash: string; cursor: number; dispose: () => void }
  >()
  constructor(readonly env: Environment) {
    this.router = new Router(env.db)
    this.router.listeners.add((app) => this.changed(app, 'installed'))
  }
  close() {
    this.preview?.store.db.close()
    this.preview = undefined
    for (const handle of this.pending.values()) clearTimeout(handle)
    this.pending.clear()
    for (const item of this.watching.values()) item.dispose()
    this.watching.clear()
  }
  private changed(app: string, scope: 'preview' | 'installed') {
    const key = scope + app
    if (this.pending.has(key)) return
    this.pending.set(
      key,
      setTimeout(() => {
        this.pending.delete(key)
        this.env.hooks.event?.(app, scope, 'gateway')
        if (scope === 'preview') return
        for (const [id, entry] of this.watching) {
          const { request: r, owner, topic, hash } = entry
          if (owner !== app) continue
          try {
            const s = this.router.service(owner),
              c = s.spec.capabilities.find((x) => x.name === topic && x.kind === 'topic')
            if (
              !c ||
              s.fingerprint !== hash ||
              !r.host.allowed(r.caller.appId, r.action!) ||
              this.env.db.get('project', r.caller.appId)?.installed?.hash !== r.caller.hash
            ) {
              entry.dispose()
              this.watching.delete(id)
              continue
            }
            if (this.router.state(s) !== 'available' || !this.router.allowed('artifact')) continue
            const page = this.router.store.since(
              this.router.store.active(s, this.router.days(s)),
              c,
              entry.cursor,
            )
            if (page.items.length) {
              entry.cursor = page.cursor
              this.env.hooks.event?.(r.caller.appId, 'installed', 'gateway:' + topic)
            }
          } catch {
            entry.dispose()
            this.watching.delete(id)
          }
        }
      }, 100),
    )
  }
  refresh(app: string) {
    this.changed(app, 'installed')
  }
  sandbox(app: string, spec: Surface) {
    if (!this.preview) {
      this.preview = new Router(this.env.db, new EventStore(new DatabaseSync(':memory:')))
      this.preview.settings.enabled = true
      this.preview.opened = () => true
      this.preview.listeners.add((id) => this.changed(id, 'preview'))
    }
    const hash = fingerprint(spec)
    if (this.preview.services.get(app)?.fingerprint !== hash) {
      this.preview.store.clear(app)
      if (this.preview.services.size >= 12) {
        const old = this.preview.services.keys().next().value!
        this.preview.store.clear(old)
        this.preview.services.delete(old)
      }
      this.preview.services.set(app, {
        id: app,
        name: 'Studio preview',
        spec: { ...spec, maxEvents: Math.min(spec.maxEvents, 2000) },
        fingerprint: hash,
      })
    }
    return this.preview
  }
  trial(id: string, raw: unknown, denied = false) {
    const project = this.env.db.require('project', id)
    if (!project.manifest.gateway || !project.draftHash || project.failed)
      stop('INVALID', 'Build a draft with a Gateway declaration first.')
    const test = this.sandbox(id, project.manifest.gateway)
    if (denied) stop('DENIED', 'Simulated client has no permission for this operation.')
    if (raw === null) {
      test.store.clear(id)
      this.changed(id, 'preview')
      return { cleared: true }
    }
    const q = command.parse(raw)
    return test.owner(id, q)
  }
  private cross(r: Request) {
    const { op, name, version, provider, input, cursor, id } = r.input
    const s = this.router.service(provider)
    const c = s.spec.capabilities.find((x) => x.name === name && x.version === version)
    if (!c || !c.discoverable || c.kind !== kinds[op as keyof typeof kinds] || s.id === r.caller.appId)
      stop('DENIED', 'Choose a published operation from a different installed app.')
    const client: Registration = {
      id: r.caller.appId,
      label: r.manifest.name,
      type: 'artifact',
      enabled: true,
      consumer: r.caller.appId,
      consumerHash: r.caller.hash,
      created: Date.now(),
      grants: [this.router.grant(provider, name)],
    }
    if (
      !this.router.allowed('artifact') ||
      !this.router.settings.enabled ||
      !this.router.permitted(client, client.grants[0])
    )
      stop('POLICY', 'Gateway sharing is unavailable.')
    const q = command.parse({
      app: provider,
      name,
      version,
      op,
      ...(input ? { input } : {}),
      ...(cursor !== undefined ? { cursor } : {}),
      ...(id ? { meta: { id } } : {}),
    })
    if (op !== 'subscribe') validate(inputOf(c), q.input || {})
    return { client, q, s, c }
  }
  private async use(r: Request) {
    const { client, q, s, c } = this.cross(r)
    const value = await this.router.authorizedApp(client, q, r.caller.signal)
    if (q.op === 'subscribe' && r.action && r.host.allowed(r.caller.appId, r.action)) {
      const key = r.caller.appId + ':' + r.action
      if (!this.watching.has(key) && this.watching.size >= 256) stop('LIMIT')
      this.watching.get(key)?.dispose()
      const session = r.caller.session
      const abort = () => {
        const v = this.watching.get(key)
        if (v?.request === r) {
          v.dispose()
          this.watching.delete(key)
        }
      }
      const dispose = () => session?.removeEventListener('abort', abort)
      this.watching.set(key, {
        request: r,
        owner: s.id,
        topic: c.name,
        hash: s.fingerprint,
        cursor: (value as { cursor: number }).cursor,
        dispose,
      })
      session?.addEventListener('abort', abort, { once: true })
    }
    return value
  }
  private async execute(r: Request, simulation = false) {
    const app = r.caller.appId
    const spec = r.manifest.gateway
    const id = r.contract.id.slice('gateway.'.length)
    const { name, input, id: eventId, version, correlation } = r.input
    if (id === 'unfollow') {
      if (!simulation)
        for (const [id, v] of this.watching) {
          if (v.request.caller.appId === app && v.owner === r.input.provider && v.topic === name) {
            v.dispose()
            this.watching.delete(id)
          }
        }
      return null
    }
    if (id === 'discover') {
      if (simulation || !this.router.allowed('artifact') || !this.router.settings.enabled) return []
      this.router.sync()
      return [...this.router.services.values()]
        .filter((s) => s.id !== app)
        .slice(0, 100)
        .map((s) => ({
          id: s.id,
          name: s.name,
          capabilities: s.spec.capabilities
            .filter(
              (c) =>
                c.discoverable &&
                c.handler !== 'pc' &&
                (this.router.policy.profile !== 'Work' ||
                  this.router.policy.gateway?.capabilities.some(
                    (k) => k === c.name || k === s.id + '/' + c.name,
                  )),
            )
            .map(({ name, kind, title, version }) => ({ name, kind, title, version })),
        }))
        .filter((s) => s.capabilities.length)
    }
    if (id === 'consume' || id === 'invoke') return simulation ? r.contract.fixture : this.use(r)
    if (!spec) stop('UNSUPPORTED', 'Add a Gateway service to the manifest.')
    const router = simulation ? this.sandbox(app, spec) : this.router
    const s = router.service(app)
    if (id === 'resetPreview') {
      if (!simulation) stop('DENIED', 'This operation is only for preview.')
      router.store.clear(app)
      this.changed(app, 'preview')
      return null
    }
    if (id === 'configure') {
      if (simulation) return { simulated: true }
      if (r.caller.target !== 'installed' || !r.caller.focused() || !r.caller.activated?.())
        stop('DENIED', 'Use a button in the installed app to review this change.')
      return this.env.hooks.native(r.caller, 'gateway', [r.input])
    }
    if (id === 'inspect') {
      return {
        app,
        profile: this.env.db.policy.profile,
        simulated: simulation,
        days: router.days(s),
        maximum: Math.min(spec.retentionDays, router.policy.gateway?.retentionDays || 365),
        paused: router.settings.paused.includes(app),
        enabled: router.settings.enabled,
        capabilities: spec.capabilities.map((c) => description(c, s.spec)),
        ...router.store.size(app),
        repositoryNames: simulation ? {} : router.store.repositoryNames(app),
        integrations: simulation ? [] : await this.env.hooks.native(r.caller, 'gateway.info', []),
      }
    }
    if (id === 'history') {
      const source = spec.capabilities.find(
        (x) => x.name === name && ['append', 'upsert', 'publish'].includes(x.handler),
      )
      if (!source) stop('UNSUPPORTED', 'Choose a declared record stream.')
      const read: Capability = {
        name: 'history',
        kind: 'query',
        handler: 'list',
        title: 'Private records',
        description: 'Read this stream',
        source: source.name,
        version: 1,
        sensitivity: 'private',
        discoverable: false,
      }
      validate(inputOf(read), input || {})
      router.limit('owner:' + app)
      return router.read(s, read, input || {}, undefined, r.caller.signal)
    }
    const op = (
      { query: 'query', action: 'invoke', emit: 'emit', publish: 'publish' } as Record<
        string,
        Command['op']
      >
    )[id]
    return router.owner(
      app,
      { op, name, input, version, meta: { id: eventId, correlation } },
      r.caller.signal,
    )
  }
  adapter(): Adapter {
    const run = async (r: Request, simulation = false) => {
      try {
        return await this.execute(r, simulation)
      } catch (e) {
        if (e instanceof GatewayError)
          stop(Object.hasOwn(recovery, e.code) ? (e.code as Code) : 'INVALID', e.message)
        throw e
      }
    }
    return {
      name: 'Local Gateway',
      ids: gatewayContracts.map((x) => x.id),
      plan: (r) => {
        if (!['gateway.consume', 'gateway.invoke'].includes(r.contract.id)) return {}
        const { s, c } = this.cross(r)
        return {
          binding: fingerprint([r.caller.hash, s.id, s.fingerprint, c.name, c.version, c.kind]),
          resource: s.id + '/' + c.name,
          label: s.name + ' · ' + c.name,
          detail:
            'Allow ' +
            r.manifest.name +
            ' to ' +
            (c.kind === 'topic'
              ? 'follow changes to'
              : c.kind === 'action' || c.kind === 'event'
                ? 'send data to'
                : 'read') +
            ' ' +
            c.title +
            ' in ' +
            s.name +
            '?\n\n' +
            c.name +
            ' v' +
            c.version +
            ' · ' +
            s.id,
          write: c.kind === 'action' || c.kind === 'event',
          noYolo: c.sensitivity === 'sensitive',
        }
      },
      execute: (r) => run(r),
      simulate: (r) => run(r, true),
    }
  }
}
