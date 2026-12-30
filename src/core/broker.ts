import type { ActivityFacts, RunningAction } from '../shared/activity'
import { pcAdapter, pcBlocked, isExecution, pcScope } from './pc'
import { GatewayAdapter } from '../gateway/adapter'
import { canReviewInPreview, playgroundId } from '../shared/explore'
import { serviceIds } from '../contracts/services'
import { Services } from './services'
import { Intelligence } from './intelligence'
import { Automations } from './automations'
import { randomUUID } from 'node:crypto'
import type { Approval, Choice, Grant, Job } from '../shared/types'
import type { Manifest } from '../shared/project'
import type { Registry } from './registry'
import type { Connectors } from './connectors'
import type { Gateway } from '../agents'
import { forReview, redact, serviceData } from '../agents/process'
import { everyday } from '../shared/capabilities'
import { requireOption } from './policy'
import { catalogue, contracts } from '../contracts/catalog'
import type { Contract } from '../contracts/definition'
import { declared, resources } from '../contracts/manifest'
import { safeJSON, validate } from '../contracts/schema'
import { CapabilityError, stop, errorOf } from '../contracts/errors'
import { Publications } from './publications'
import { listeningAdapter } from './listening'
import { desktopAdapter } from './desktop-adapter'
import { FileHandles } from './handles'
import { dataAdapter } from './collections'
import { basicAdapter } from './basic-adapter'
import { usageAdapter, usesApiMeter } from './usage'
import { opaque } from './meter'
import { exampleResult, exampleValue, simulate, scenarioError } from './simulation'
import type {
  Adapter,
  Caller,
  Connection,
  Environment,
  Hooks,
  Plan,
  Request,
  SourceBinding,
  Dependency,
} from './adapter'
export type { Caller }

// Native pickers have existing nullable return contracts. Preserve those
// values for the guest while recording a neutral cancellation in the host.
function cancelledPicker(id: string, output: unknown) {
  switch (id) {
    case 'pc.pickFolder':
    case 'files.pick':
    case 'files.folder.pick':
      return output === null
    case 'files.save':
      return output === false
    case 'audio.pick':
      return Array.isArray(output) && output.length === 0
    default:
      return false
  }
}
type Pending = {
  record: Approval
  caller: Caller
  current: () => void
  finish: (approved: boolean) => void
}
type Flight = {
  pc: boolean
  visible?: RunningAction
  abort: AbortController
  app: string
  dependencies: Dependency[]
  window: number
}
export class Broker {
  private pending = new Map<string, Pending>()
  private nativeTrust = new Map<number, string>()
  pcYolo() {
    return [...this.nativeTrust.keys()].map((k) => this.temporary.get(k)!).filter(Boolean)
  }
  private temporary = new Map<number, string>()
  private running = new Map<string, Flight>()
  operations() {
    return [...this.running.values()].flatMap((f) => (f.visible ? [f.visible] : []))
  }
  stopOperation(id: string) {
    for (const f of this.running.values())
      if (f.visible?.id === id) {
        f.abort.abort(new CapabilityError('CANCELLED'))
        return
      }
    throw Error('This operation has already finished.')
  }
  private adapters = new Map<string, Adapter>()
  private reviewing?: { id: string; signal: AbortSignal }
  private scenarios = new Map<string, string>()
  readonly publications: Publications
  readonly gateway: GatewayAdapter
  readonly ai: Intelligence
  readonly flows: Automations
  readonly services: Services
  readonly files: FileHandles
  readonly env: Environment
  constructor(
    public db: Registry,
    mcp: Connectors,
    gateway: Gateway,
    public hooks: Hooks,
  ) {
    const env = (this.env = { db, mcp, gateway, hooks })
    this.gateway = new GatewayAdapter(env)
    let serial = 0
    this.gateway.router.nativeAvailable = (app, operation) => {
      const project = this.db.get('project', app),
        release = project?.installed,
        policy = this.db.policy
      if (
        !hooks.pcHelper ||
        !release ||
        project?.pcDisabled ||
        !policy.background ||
        pcBlocked(policy, 'pc.execute', app, release.hash)
      )
        return false
      const op = release.manifest.pc?.operations.find((o) => o.id === operation)
      if (!op?.background || op.elevated || op.access !== 'read') return false
      return (
        policy.profile === 'Personal' ||
        !!(
          policy.pc?.background &&
          policy.pc.applications.some(
            (a) =>
              a.app === app &&
              a.hash === release.hash &&
              a.operations.includes(op.id) &&
              a.runtimes.includes(op.runtime),
          )
        )
      )
    }
    this.gateway.router.retireNative = (registration, name) => {
      for (const grant of this.db.all('grant')) {
        const client = grant.pc?.client
        if (client?.registration === registration && (!name || name === client.capability))
          this.db.delete('grant', grant.id)
      }
    }
    this.gateway.router.native = async ({
      app,
      operation,
      check,
      scope,
      label,
      signal,
      registration,
      capability,
    }) => {
      check()
      const release = this.db.require('project', app).installed
      if (
        !release ||
        !release.manifest.gateway?.capabilities.some(
          (c) => c.handler === 'pc' && c.operation === operation,
        )
      )
        stop('DENIED')
      const result = await this.invoke(
        {
          appId: app,
          target: 'background',
          windowId: 0,
          hash: release.hash,
          externalPc: { scope, label, check, registration, capability },
          focused: () => false,
          delta: () => {},
          signal,
        },
        'pc.execute',
        { operation, parameters: {} },
        ++serial,
      )
      check()
      if (result.exitCode !== 0 || result.truncated || result.simulated) stop('UNAVAILABLE')
      return result.data
    }
    this.ai = new Intelligence(env)
    this.services = new Services(env)
    this.flows = new Automations(this)
    this.files = new FileHandles(db, (app, ids) => {
      const resources = new Set(ids.map((id) => opaque(id)))
      this.invalidate(
        (g) =>
          g.appId === app &&
          !!g.resource &&
          resources.has(g.resource) &&
          !!g.capability &&
          ['files.', 'documents.', 'shell.item.', 'audio.'].some((n) => g.capability!.startsWith(n)),
      )
    })
    this.publications = new Publications(env, (owner, name, binding) => {
      this.invalidate(
        (g) =>
          g.binding === binding ||
          (g.appId === owner && !!g.capability?.endsWith('.publish') && g.resource === opaque(name)),
      )
    })
    for (const a of [
      basicAdapter(env),
      pcAdapter(env),
      usageAdapter(env),
      dataAdapter(env),
      this.hooks.documents || desktopAdapter(env, this.files),
      listeningAdapter(env, this.files),
      this.publications.adapter(),
      this.gateway.adapter(),
      this.flows.adapter(),
      ...this.ai.adapters(),
      ...this.services.adapters(),
    ])
      this.register(a)
    // 1.x permissions and scheduled commands never authorize semantic operations.
    for (const j of db.all('job'))
      if (j.enabled || j.blocked)
        db.put('job', {
          ...j,
          enabled: false,
          blocked: undefined,
          error: 'Paused for migration. Recreate this schedule in Automations.',
        })
  }
  // Host code only. Neither a guest nor a connector can register contracts.
  register(a: Adapter) {
    for (const k of a.ids)
      if (!catalogue.has(k) || this.adapters.has(k)) throw Error('Invalid adapter registration ' + k)
    for (const k of a.ids) this.adapters.set(k, a)
  }
  get busy() {
    return !!(this.running.size || this.pending.size)
  }
  get realPreview() {
    return this.reviewing?.id
  }
  get previewScenarios() {
    return Object.fromEntries(this.scenarios)
  }
  scenario(id: string) {
    return this.scenarios.get(id) || 'Connected'
  }
  setScenario(id: string, value: string) {
    this.db.require('project', id)
    scenarioError(value)
    this.scenarios.set(id, value)
    this.reviewing = undefined
    this.hooks.changed()
  }
  reviewNative(c: Caller, enabled: boolean) {
    if (c.target !== 'preview' || c.signal.aborted) stop('INVALID', 'Open the preview first.')
    this.reviewing = enabled ? { id: c.appId, signal: c.signal } : undefined
    if (enabled)
      c.signal.addEventListener(
        'abort',
        () => {
          if (this.reviewing?.signal === c.signal) {
            this.reviewing = undefined
            this.hooks.changed()
          }
        },
        { once: true },
      )
    this.hooks.changed()
  }
  approvals() {
    return [...this.pending.values()].map((p) => p.record)
  }
  yolo() {
    return [...this.temporary.values()]
  }
  private clearPcTrust(id: string) {
    for (const [w, app] of this.temporary) if (app === id) this.nativeTrust.delete(w)
  }
  pcAccess(id: string, enabled: boolean) {
    const p = this.db.require('project', id)
    if (enabled === !p.pcDisabled) return
    p.pcDisabled = enabled ? undefined : true
    this.db.put('project', p)
    if (!enabled) {
      this.clearPcTrust(id)
      if (this.reviewing?.id === id) this.reviewing = undefined
      for (const f of this.running.values())
        if (f.app === id && f.pc)
          f.abort.abort(new CapabilityError('DENIED', 'PC Access was turned off.'))
      for (const g of this.db.all('grant', id))
        if (g.capability?.startsWith('pc.') && this.db.get('grant', g.id)) this.revoke(g.id)
    }
    for (const notify of this.gateway.router.catalogueListeners) notify()
    this.db.log('info', enabled ? 'PC requests enabled' : 'PC Access turned off', '', id, {
      facts: { source: 'permission', capability: 'pc.execute' },
    })
    this.hooks.accessChanged?.(id)
    this.hooks.changed()
  }
  temporaryGrant(c: Caller, on: boolean, includePc = false) {
    requireOption(this.db.policy, 'yolo')
    if (c.target !== 'installed' || c.signal.aborted)
      stop('DENIED', 'Only open installed windows can use YOLO.')
    if (on) {
      if (includePc) {
        this.current(c)
        if (this.db.policy.profile !== 'Personal' || this.db.require('project', c.appId).pcDisabled)
          stop('POLICY', 'PC Access is turned off.')
        this.nativeTrust.set(c.windowId, c.hash)
      }
      if (!includePc) this.nativeTrust.delete(c.windowId)
      this.temporary.set(c.windowId, c.appId)
      const signal = c.session || c.signal
      signal.addEventListener(
        'abort',
        () => {
          this.temporary.delete(c.windowId)
          this.nativeTrust.delete(c.windowId)
          this.hooks.changed()
        },
        { once: true },
      )
    } else {
      this.temporary.delete(c.windowId)
      this.nativeTrust.delete(c.windowId)
    }
    this.hooks.changed()
  }
  allowed(id: string, action: string) {
    const g = this.db.get('grant', id + ':' + action)
    return !!g?.capability && (!g.automatic || everyday(this.db.require('project', id), this.db.policy))
  }
  private save(a: Approval, automatic = false) {
    const old = this.db.get('grant', a.appId + ':' + a.action)
    this.db.put('grant', {
      id: a.appId + ':' + a.action,
      appId: a.appId,
      at: Date.now(),
      action: a.action,
      service: a.service ? redact(a.service).slice(0, 240) : undefined,
      capability: a.capability,
      connection: a.connection,
      resource: a.resource,
      background: a.background,
      workflow: a.workflow,
      metered: a.metered,
      automatic,
      binding: a.binding || old?.binding,
      ...(a.pc
        ? {
            pc: {
              operation: a.pc.operation,
              runtime: a.pc.runtime,
              digest: a.pc.digest,
              hash: a.pc.hash,
              ...(a.pc.client ? { client: a.pc.client } : {}),
              parameters: opaque(a.pc.parameters),
              scope: pcScope(a.pc),
              elevated: a.pc.elevated,
            },
          }
        : {}),
    })
    if (a.connection && a.capability && serviceIds.includes(a.capability) && !a.background)
      this.db.db
        .prepare('INSERT OR IGNORE INTO settings VALUES(?,?)')
        .run('account:' + opaque(a.appId, a.capability), a.connection)
    this.hooks.accessChanged?.(a.appId)
    this.hooks.changed()
  }
  private invalidate(test: (scope: SourceBinding) => boolean, preserveAccount = false) {
    this.flows.invalidate(test)
    for (const g of this.db.all('grant'))
      if (test(g) && this.db.get('grant', g.id)) this.revoke(g.id, preserveAccount)
    for (const f of this.running.values())
      if (f.dependencies.some((d) => test(d.scope)))
        f.abort.abort(
          new CapabilityError('CHANGED', 'A source is no longer available. Review its connection.'),
        )
  }
  refreshConnections(id?: string) {
    const cache = new Map<string, Set<string>>()
    this.invalidate((g) => {
      if ((id && g.appId !== id) || !g.capability || !g.connection) return false
      const def = catalogue.get(g.capability)
      if (!def) return true
      if (this.blocked(def)) return true
      if (!serviceIds.includes(def.id) && !def.id.startsWith('ai.')) return false
      // Discovery starts empty. An explicit key removal must still retire its paid route immediately.
      if (
        def.id.startsWith('ai.') &&
        !this.env.gateway.agents.size &&
        !g.metered &&
        !usesApiMeter(g.connection)
      )
        return false
      const key = g.appId + ':' + g.capability
      if (!cache.has(key)) cache.set(key, new Set(this.offers(def, g.appId).map((x) => x.id)))
      return !cache.get(key)!.has(g.connection)
    }, true) // Keep a disconnected preference until the user chooses another account.
  }
  reconcileSharing(owner?: string) {
    // Recovery, schema replacement and crash recovery may have removed export rows atomically.
    const owners = owner
      ? [owner]
      : this.db.db
          .prepare('SELECT DISTINCT app FROM lab_exports')
          .all()
          .map((row) => String(row.app))
    for (const id of owners) this.publications.reconcile(id)
    const active = this.publications.available()
    const published = new Set(active.map((x) => x.owner + ':' + opaque(x.pub.id)))
    const readable = new Set(active.map((x) => opaque(x.binding)))
    this.invalidate((g) => {
      if (g.capability?.endsWith('.publish') && g.resource)
        return !published.has(g.appId + ':' + g.resource)
      return (
        !!g.binding &&
        ['actions.invoke', 'apps.open', 'datasets.read', 'datasets.write'].includes(
          g.capability || '',
        ) &&
        !readable.has(g.binding)
      )
    })
  }
  reconcile(id?: string) {
    this.refreshConnections(id)
    this.flows.reconcile(id)
    this.files.stop(id)
    for (const driver of this.hooks.devices || []) driver.stop(id)
    for (const [w, app] of this.temporary) if (!id || app === id) this.nativeTrust.delete(w)
    if (!this.db.policy.yolo) this.temporary.clear()
    for (const f of this.running.values())
      if (!id || f.app === id) f.abort.abort(new CapabilityError('CHANGED'))
    for (const [key, p] of this.pending)
      if (!id || p.record.appId === id) {
        this.pending.delete(key)
        p.finish(false)
      }
    for (const g of this.db.all('grant', id))
      if (g.automatic && !everyday(this.db.require('project', g.appId), this.db.policy))
        this.db.delete('grant', g.id)
    this.hooks.accessChanged?.(id)
    this.hooks.changed()
  }
  disconnect(appId: string, connection: string) {
    this.invalidate((g) => g.appId === appId && g.connection === connection)
    for (const d of contracts)
      this.db.db
        .prepare('DELETE FROM settings WHERE id=? AND value=?')
        .run('account:' + opaque(appId, d.id), connection)
    if (this.offers(this.definition('ai.usage.read'), appId).some((x) => x.id === connection))
      this.db.db.prepare('DELETE FROM settings WHERE id=?').run('binding:' + connection)
    this.hooks.accessChanged?.(appId)
    this.hooks.changed()
  }
  revoke(id: string, preserveAccount = false) {
    const g = this.db.require('grant', id)
    this.db.delete('grant', id)
    if (g.pc) this.clearPcTrust(g.appId)
    if (g.capability === 'app.attention') this.db.activity.clearReport(g.appId, g.resource)
    this.db.log('info', 'Access revoked', '', g.appId, {
      facts: { source: 'permission', capability: g.capability },
    })
    if (!preserveAccount && g.connection && g.capability)
      this.db.db
        .prepare('DELETE FROM settings WHERE id=? AND value=?')
        .run('account:' + opaque(g.appId, g.capability), g.connection)
    this.flows.revoke(g)
    this.publications.revoke(g)
    if (g.capability === 'devices.read')
      for (const driver of this.hooks.devices || []) driver.stop(g.appId)
    if (g.capability === 'files.folder.watch') this.files.stop(g.appId)
    const p = this.db.require('project', g.appId)
    p.askFor = [...new Set([...(p.askFor || []), g.action])].slice(-2048)
    this.db.put('project', p)
    for (const f of this.running.values())
      if (f.app === p.id && f.dependencies.some((x) => x.scope.action === g.action))
        f.abort.abort(new CapabilityError('DENIED', 'Access was revoked.'))
    for (const [key, v] of this.pending)
      if (v.record.appId === p.id && v.record.action === g.action) {
        this.pending.delete(key)
        v.finish(false)
      }
    this.hooks.accessChanged?.(p.id)
    this.hooks.changed()
  }
  respond(id: string, choice: Choice) {
    const p = this.pending.get(id)
    if (!p) stop('NOT_FOUND', 'This request expired.')
    const a = p.record
    if (
      !['deny', 'once', 'allow', 'allowMetered', 'yolo'].includes(choice) ||
      (a.onceOnly && choice !== 'once' && choice !== 'deny') ||
      (choice === 'allow' && a.metered) ||
      (choice === 'allowMetered' && !a.metered) ||
      (choice === 'yolo' && (!a.yolo || a.metered || a.background || a.preview))
    )
      stop('DENIED', 'This approval is not available.')
    if (choice !== 'deny') {
      try {
        p.caller.signal.throwIfAborted()
        p.current()
      } catch (error) {
        this.pending.delete(id)
        p.finish(false)
        this.hooks.changed()
        throw error
      }
    }
    if (choice === 'yolo') this.temporaryGrant(p.caller, true, !!a.pc)
    this.pending.delete(id)
    if (choice === 'allow' || choice === 'allowMetered') this.save(a)
    p.finish(choice !== 'deny')
    this.db.log(
      'info',
      choice === 'deny'
        ? 'Denied'
        : choice === 'once'
          ? 'Allowed once'
          : choice === 'yolo'
            ? 'YOLO enabled for this window'
            : 'Permission saved',
      a.capability || '',
      a.appId,
      { facts: { source: 'permission', capability: a.capability, preview: a.preview } },
    )
    this.hooks.changed()
  }
  private definition(id: string) {
    const d = catalogue.get(id)
    if (!d) stop('UNSUPPORTED', 'Unknown capability. Browse supported actions in Explorer.')
    return d
  }
  private blocked(d: Contract) {
    const p = this.db.policy
    if(this.hooks.documents&&d.id==='ai.embeddings.create')return !p.attachments
    if (this.hooks.documents?.ids.includes(d.id)) return !p.attachments || !this.adapters.has(d.id)
    if (this.hooks.documents && !this.adapters.has(d.id)) return true
    return (
      pcBlocked(p, d.id) || !!((d.policy && !p[d.policy]) || (d.personal && p.profile !== 'Personal'))
    )
  }
  offers(d: Contract, appId: string): Connection[] {
    if (this.blocked(d)) return []
    const a = this.adapters.get(d.id)
    if (!a) return []
    return a.connections
      ? a.connections(d, appId)
      : [{ id: opaque(appId, a.name, d.id), name: d.implementations[0], connected: true }]
  }
  inventory() {
    return contracts.map((d) => {
      const choices = this.offers(d, playgroundId)
      const blocked = this.blocked(d)
      const available = choices.some((v) => v.connected)
      return { id: d.id, blocked, available, choices }
    })
  }
  inspect(manifest: Manifest, app: string, d: Contract, installed = true, grants: Grant[] = []) {
    const blocked =
        this.blocked(d) ||
        pcBlocked(this.db.policy, d.id, app) ||
        (d.id.startsWith('pc.') && !!this.db.get('project', app)?.pcDisabled),
      exists = this.adapters.has(d.id),
      requested = declared(manifest, d)
    const connections = this.offers(d, app),
      connected = connections.some((x) => x.connected),
      approval = d.access !== 'private'
    const permitted =
      !blocked &&
      requested &&
      (!approval ||
        (installed &&
          grants.some(
            (g) =>
              g.capability === d.id &&
              !g.background &&
              (!g.connection || connections.some((x) => x.id === g.connection)),
          )))
    const reason = blocked
      ? 'POLICY'
      : !exists
        ? 'UNSUPPORTED'
        : !requested
          ? 'UNDECLARED'
          : !connected
            ? 'UNAVAILABLE'
            : !permitted
              ? 'APPROVAL'
              : undefined
    return {
      id: d.id,
      name: d.name,
      version: d.version,
      available: !blocked && exists && connected,
      connected,
      declared: requested,
      permitted,
      approval: approval && !permitted,
      billing: d.billing,
      reason,
      recovery: reason
        ? reason === 'UNDECLARED'
          ? 'Add this capability in Studio.'
          : new CapabilityError(reason).recovery
        : undefined,
      background: d.background && this.db.policy.background,
      operations: [d.path],
    }
  }
  list(r: Request) {
    const grants = r.scope === 'installed' ? this.db.all('grant', r.caller.appId) : []
    return contracts.map((c) => this.describe(r, c.id, grants))
  }
  describe(r: Request, id: string, grants?: Grant[]) {
    const d = this.definition(id),
      app = r.caller.appId
    const info = this.inspect(
      r.manifest,
      app,
      d,
      r.scope === 'installed',
      grants || this.db.all('grant', app),
    )
    if (
      r.scope === 'preview' &&
      !this.blocked(d) &&
      (d.access !== 'private' || d.restricted || d.simulation || d.id === 'ai.usage.sources')
    ) {
      const issue = scenarioError(this.scenario(app))
      info.available = info.connected = !issue
      info.permitted = !issue && info.declared
      info.approval = false
      info.reason = issue
      info.recovery = issue ? new CapabilityError(issue).recovery : undefined
    }
    return info
  }
  private async select(c: Caller, def: Contract, list: Connection[], wanted?: string, force = false) {
    const key = 'account:' + opaque(c.appId, def.id)
    const remember = (item: Connection) => {
      if (c.target === 'installed' && force && serviceIds.includes(def.id))
        this.db.db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key, item.id)
      return item
    }
    if (wanted) {
      const found = list.find((x) => x.id === wanted)
      if (!found) stop('CHANGED')
      if (!found.connected) stop('SIGN_IN')
      return remember(found)
    }
    const prior =
      c.target === 'installed' || c.target === 'background'
        ? this.db.db.prepare('SELECT value FROM settings WHERE id=?').get(key)
        : undefined
    if (prior && !force) {
      const saved = list.find((x) => x.id === prior.value && x.connected)
      if (!saved) stop('CHANGED')
      return saved
    }
    let available = list.filter((x) => x.connected)
    if (!available.length) {
      if (!c.ifGranted && c.target === 'installed' && c.focused() && (force || c.activated?.())) {
        await this.hooks.native(c, 'connect', [def.id, force])
        c.signal.throwIfAborted()
        available = this.offers(def, c.appId).filter((x) => x.connected)
      }
      if (!available.length) stop(list.length ? 'SIGN_IN' : 'UNAVAILABLE')
    }
    if (available.length === 1) return remember(available[0])
    if (c.ifGranted || c.target === 'background' || c.target === 'check' || !c.focused())
      stop('NO_ACCOUNT')
    const index = Number(
      await this.hooks.native(c, 'choose', [
        def.name,
        available.map((x) => [x.name, x.account, x.billing].filter(Boolean).join(' · ')),
      ]),
    )
    c.signal.throwIfAborted()
    const result = available[index]
    if (!result) stop('CANCELLED')
    if (c.target === 'installed')
      this.db.db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key, result.id)
    return result
  }
  async connection(r: Request, select: boolean) {
    const { input, caller, manifest } = r
    const def = this.definition(input.capability)
    if (!declared(manifest, def)) stop('DENIED', 'Declare this operation before connecting.')
    if (this.blocked(def)) stop('POLICY')
    if (r.scope === 'preview') {
      const error = scenarioError(this.scenario(caller.appId))
      if (error && select) stop(error)
      const fixtures = error
        ? []
        : exampleResult('ai.usage.sources', this.scenario(caller.appId)).map((x: any, i: number) => ({
            id: def.id.startsWith('ai.usage.') ? x.id : 'sample-' + i,
            name: def.implementations[0] + ' · Simulation',
            account: x.account,
            connected: true,
          }))
      if (select && !fixtures.length) stop('NO_ACCOUNT')
      return select ? fixtures[0] : fixtures
    }
    const list = this.offers(def, caller.appId)
    if (!select) return list
    return this.select(caller, def, list, input.connection, true)
  }
  private current(c: Caller) {
    c.signal.throwIfAborted()
    if (
      (c.target === 'check' ||
        (c.target === 'preview' && c.appId === playgroundId && c.windowId === -1 && c.checkpoint)) &&
      c.manifest
    )
      return c.manifest
    const p = this.db.require('project', c.appId),
      preview = c.target === 'preview'
    if (p.archived || !c.hash || c.hash !== (preview ? p.draftHash : p.installed?.hash))
      stop('CHANGED', 'This view is out of date. Reopen it.')
    const m = preview ? p.manifest : p.installed!.manifest
    if (m.sdkVersion !== 2) stop('VERSION')
    return m
  }
  private check(c: Caller, d: Contract) {
    const manifest = this.current(c)
    if (this.blocked(d) || pcBlocked(this.db.policy, d.id, c.appId, c.hash)) stop('POLICY')
    if (d.id.startsWith('pc.') && this.db.get('project', c.appId)?.pcDisabled)
      stop('DENIED', 'PC Access is off for this app. Open its permissions to allow requests.')
    if (!declared(manifest, d)) stop('DENIED', 'Declare ' + d.id + ' in the app manifest first.')
    if (
      c.target === 'background' &&
      (!this.db.policy.background || !d.background || !manifest.background)
    )
      stop('POLICY', 'Background access is unavailable.')
    return manifest
  }
  private permission(r: Request, p: Plan): Approval {
    const c = r.caller,
      d = r.contract,
      preview = c.target === 'preview',
      background = c.target === 'background'
    const metered = !!p.metered || d.billing === 'metered'
    if (c.ifGranted && metered) stop('DENIED', 'Quiet reads cannot incur charges.')
    const scope = resources(r.manifest, d.id)
    if (scope?.length && (!p.resource || !scope.includes(p.resource)))
      stop('DENIED', 'Outside this app’s declared resource scope.')
    const binding = opaque(
      this.db.policy.profile,
      c.appId,
      d.id,
      d.version,
      p.binding || '',
      r.connection?.id,
      p.resource || '',
      metered,
      c.workflow,
    )
    const action = (background ? 'bg/' : 'cap/') + d.id + '/' + binding
    const yolo =
      !preview &&
      !background &&
      !p.once &&
      !p.noYolo &&
      !metered &&
      d.access !== 'publish' &&
      this.db.policy.yolo &&
      d.billing === 'none'
    return {
      id: randomUUID(),
      appId: c.appId,
      windowId: c.windowId || undefined,
      capability: d.id,
      action,
      connection: r.connection?.id,
      resource: p.resource ? opaque(p.resource) : undefined,
      binding: p.binding ? opaque(p.binding) : undefined,
      job: c.job,
      workflow: c.workflow,
      summary: p.pc ? 'Allow PC access' : c.workflowTitle ? c.workflowTitle + ' · ' + d.name : d.name,
      pc: p.pc,
      detail: forReview(
        (c.recipient ? 'The result will go to ' + c.recipient + ' for this task.\n\n' : '') +
          (p.detail || d.description),
      ),
      service: p.label || r.connection?.name || d.scope,
      background,
      yolo,
      metered,
      mayWrite: p.write || d.effect === 'external' || d.effect === 'destructive',
      preview,
      time: Date.now(),
      onceOnly: preview || !!p.once,
    }
  }
  private async authorize(r: Request, a: Approval, p: Plan, current: () => void) {
    const { caller: c, contract: d } = r,
      id = c.appId
    if (
      this.hooks.documents &&
      this.adapters.get(d.id) === this.hooks.documents &&
      c.target === 'installed'
    ) {
      // The Work adapter requires a trusted picker for an initial grant and scopes handles to the view.
      if (c.ifGranted && (d.id === 'files.pick' || d.id === 'files.folder.pick' || d.id === 'files.save')) stop('DENIED')
      return
    }
    if (d.access === 'private' && !p.confirm && !a.metered) return
    if (d.id === 'documents.extract' && !r.input.handle) return
    // Clearing a fixed report can only update this caller’s app-report slot.
    // It never touches host incidents or an approval, even with no saved grant.
    if (d.id === 'app.attention' && r.input.active === false && c.target === 'installed') return
    if (!c.ifGranted && p.trustedPicker && c.target === 'installed' && c.focused() && c.activated?.())
      return
    const project = id === playgroundId ? undefined : this.db.require('project', id)
    const saved = this.db.get('grant', id + ':' + a.action)
    if (
      !a.onceOnly &&
      saved &&
      this.allowed(id, a.action) &&
      (!a.metered || a.background || c.focused()) &&
      (!saved.automatic || (!p.confirm && c.focused()))
    )
      return
    if (c.ifGranted) stop('DENIED', 'No current permission. Connect this source to refresh it.')
    if (a.background && !c.workflow && !c.externalPc) stop('APPROVAL')
    if (
      a.yolo &&
      this.temporary.get(c.windowId) === id &&
      (!a.pc || this.nativeTrust.get(c.windowId) === c.hash) &&
      c.focused()
    )
      return
    if (
      d.access === 'everyday' &&
      !p.confirm &&
      !a.metered &&
      !a.onceOnly &&
      project &&
      everyday(project, this.db.policy) &&
      !project.askFor?.includes(a.action) &&
      c.focused() &&
      (d.effect === 'read' || d.id === 'notifications.show' || c.activated?.())
    ) {
      this.save(a, true)
      return
    }
    if (this.approvals().filter((x) => x.appId === id).length >= 4)
      stop('LIMIT', 'Finish a permission request first.')
    c.signal.throwIfAborted()
    const ok = await new Promise<boolean>((resolve) => {
      const cancel = () => {
        this.pending.delete(a.id)
        resolve(false)
        this.hooks.changed()
      }
      const finish = (yes: boolean) => {
        c.signal.removeEventListener('abort', cancel)
        resolve(yes)
      }
      c.onReview?.()
      this.pending.set(a.id, { caller: c, record: a, current, finish })
      c.signal.addEventListener('abort', cancel, { once: true })
      this.hooks.changed()
      if (!a.background || a.pc) this.hooks.approvals()
    })
    c.signal.throwIfAborted()
    if (!ok) {
      r.declined = true
      stop('DENIED')
    }
  }
  private resolve(r: Request, adapter: Adapter) {
    if (
      r.connection &&
      !this.offers(r.contract, r.caller.appId).some((x) => x.id === r.connection?.id && x.connected)
    )
      stop('CHANGED')
    const plan = adapter.plan?.(r) || {}
    return r.caller.checkpoint || (r.caller.target === 'preview' && canReviewInPreview(r.contract.id))
      ? { ...plan, confirm: true, once: true, noYolo: true }
      : plan
  }
  async invoke(c: Caller, id: string, input: unknown = {}, key = 0, timeout = 120000): Promise<any> {
    const d = this.definition(id),
      adapter = this.adapters.get(id)
    if (!adapter) stop('UNSUPPORTED')
    if (c.ifGranted && (d.effect !== 'read' || d.access === 'choose' || d.id === 'connections.connect'))
      stop('INVALID', 'Quiet checks only support reads without pickers.')
    let manifest: Manifest
    try {
      manifest = this.check(c, d)
    } catch (e) {
      if (
        c.target === 'installed' &&
        e instanceof CapabilityError &&
        (e.code === 'DENIED' || e.code === 'POLICY') &&
        this.db.get('project', c.appId)
      ) {
        // An undeclared or policy-blocked call is an audit event. Retrying
        // inside the app cannot change this policy.
        this.db.log('error', d.name, d.id + ' · ' + e.code, c.appId, {
          facts: { source: 'capability', capability: id, code: e.code, nested: true },
        })
        this.hooks.changed()
      }
      throw e
    }
    try {
      safeJSON(input)
      validate(d.input, input, 'lab.' + d.path)
    } catch (e) {
      stop('INVALID', redact(e))
    }
    const tag = [c.windowId, c.workflow || '', key].join(':')
    if (
      this.running.has(tag) ||
      [...this.running.values()].filter((f) => f.app === c.appId).length >= 24
    )
      stop('LIMIT', 'Too many requests in progress.')
    const f: Flight = {
      pc: id.startsWith('pc.'),
      app: c.appId,
      abort: new AbortController(),
      window: c.windowId,
      dependencies: [],
    }
    this.running.set(tag, f)
    const signal = AbortSignal.any([c.signal, f.abort.signal, AbortSignal.timeout(timeout)])
    const caller = { ...c, session: c.session || c.signal, signal }
    const scope = c.target === 'preview' || c.target === 'check' ? 'preview' : 'installed'
    const r: Request = {
      caller,
      manifest,
      contract: d,
      input: input as Request['input'],
      scope,
      key,
      timeoutMs: timeout,
      host: this,
      retain: (source) => f.dependencies.push(source),
      verifySources: () => {
        for (const dep of f.dependencies) dep.current()
      },
    }
    const pcStart = Date.now()
    let pcOutcome = 'Denied'
    let audited = false,
      requested: string | undefined
    let visibleTimer: ReturnType<typeof setTimeout> | undefined
    // Keep an early selection failure separate from a failure *after*
    // binding to a specific physical endpoint, file grant or account.
    const trace = (code?: ActivityFacts['code']) => {
      // Gateway maintains a bounded per-client audit and a single Activity
      // rollup. Refreshing a dashboard must never journal each chart read.
      if (
        !code &&
        /^gateway\.(query|history|inspect|discover|action|publish|emit|consume|resetPreview)$/.test(id)
      )
        return
      const i = r.input
      const requestedScope = opaque(
        c.workflow,
        requested,
        i.device,
        i.action,
        i.connection,
        i.source,
        i.route,
        i.handle,
        i.folder,
        i.path,
        i.url,
        i.drive,
        i.session,
        i.capability,
        i.dataset,
        i.provider,
        i.collection,
        i.repository,
        i.resource,
        i.id,
        i.key,
        d.effect !== 'read' ? i.input?.action : undefined,
      )
      const operation = opaque(requestedScope, r.action || r.connection?.id, r.endpoint)
      const facts: ActivityFacts = {
        source: 'capability',
        capability: id,
        code,
        preview: scope === 'preview',
        nested: !!(
          c.workflow ||
          c.chain?.length ||
          c.appId === playgroundId ||
          id === 'app.attention' ||
          (id === 'notifications.show' && code === 'DENIED' && !this.db.settings().notifications)
        ),
        quiet: c.ifGranted,
        flow: c.job,
        scope: audited ? operation : requestedScope,
        task: r.task,
        dispatched:
          audited &&
          (d.effect === 'external' ||
            d.effect === 'transfer' ||
            d.effect === 'destructive' ||
            d.billing === 'metered'),
      }
      if (!code) facts.selection = requestedScope
      this.db.log(
        !code ? 'done' : code === 'CANCELLED' ? 'info' : 'error',
        d.name,
        d.id + (code ? ' · ' + code : ''),
        c.appId,
        { facts },
      )
      this.hooks.changed()
    }
    try {
      let value: unknown
      const external =
        d.access !== 'private' || d.restricted || d.simulation || id === 'ai.usage.sources'
      const live =
        c.target === 'preview' &&
        (c.appId === playgroundId ||
          ((d.access !== 'private' || d.simulation || id === 'ai.usage.sources') &&
            this.reviewing?.signal === c.signal &&
            canReviewInPreview(id)))
      if (
        c.target === 'check' &&
        ![
          'app.info',
          'capabilities.list',
          'capabilities.describe',
          'connections.list',
          'testing.scenario',
        ].includes(id)
      ) {
        value = external ? exampleResult(id, 'Connected') : exampleValue(d.output)
      } else if (scope === 'preview' && external && !live) {
        value = await simulate(r, this.scenario(c.appId), adapter.simulate)
        if (c.target === 'preview' && d.effect !== 'read') this.hooks.simulated?.(d.name)
      } else {
        if (live && c.appId !== playgroundId) {
          this.reviewing = undefined
          this.hooks.changed()
        }
        if (adapter.connections && !id.endsWith('.sources')) {
          requested =
            id === 'devices.command' || id === 'devices.read'
              ? r.input.device
              : id === 'services.invoke'
                ? r.input.action
                : r.input.connection || r.input.source || r.input.route || adapter.defaultConnection?.(r)
          r.connection = await this.select(caller, d, this.offers(d, c.appId), requested)
        }
        if (adapter.prepare) {
          await adapter.prepare(r)
          this.check(caller, d)
        }
        const plan = this.resolve(r, adapter),
          approval = this.permission(r, plan)
        r.action = approval.action
        const { action, connection, capability, binding, resource, appId, workflow, metered } = approval
        const dependency: Dependency = {
          scope: { action, connection, capability, binding, resource, appId, workflow, metered },
          current: () => {
            const linked = { ...r, caller: { ...r.caller, signal: c.signal } }
            this.check(linked.caller, d)
            if (this.permission(linked, this.resolve(linked, adapter)).action !== action) stop('CHANGED')
          },
        }
        f.dependencies.push(dependency)
        if (d.effect === 'transfer' || d.effect === 'external') serviceData(input)
        await this.authorize(r, approval, plan, dependency.current)
        this.check(caller, d)
        if (this.permission(r, this.resolve(r, adapter)).action !== approval.action) stop('CHANGED')
        c.retain?.(dependency)
        caller.onDispatch?.(!!approval.metered)
        if (r.pc) {
          pcOutcome = 'Interrupted'
          f.visible = {
            id: randomUUID(),
            appId: c.appId,
            at: Date.now(),
            title: 'PC · ' + r.pc.operation.id + ' · ' + r.pc.review.runtime,
          }
          this.hooks.changed()
        }
        audited = external && id !== 'app.attention' && !id.startsWith('gateway.')
        if (
          external &&
          !c.workflow &&
          !c.chain?.length &&
          scope === 'installed' &&
          d.effect === 'read' &&
          !approval.metered
        ) {
          const at = Date.now()
          visibleTimer = setTimeout(() => {
            if (!signal.aborted) {
              f.visible = { id: randomUUID(), appId: c.appId, at, title: d.name }
              this.hooks.changed()
            }
          }, 1500)
        }
        value = await adapter.execute(r)
        this.check(caller, d)
      }
      signal.throwIfAborted()
      try {
        const output = JSON.parse(JSON.stringify(value === undefined ? null : value))
        safeJSON(output, 4500000)
        validate(d.output, output, 'Response')
        pcOutcome = r.pcExit ? 'Exit ' + r.pcExit : 'Completed'
        if (audited) trace(r.pcExit ? 'FAILED' : cancelledPicker(id, output) ? 'CANCELLED' : undefined)
        return output
      } catch (e) {
        stop('BAD_RESPONSE', redact(e))
      }
    } catch (error) {
      const e = signal.aborted ? signal.reason : error
      const fault = errorOf(e, redact(e))
      pcOutcome = fault.code
      if (
        !r.declined &&
        (audited || (scope === 'installed' && d.access !== 'private' && !id.startsWith('gateway.'))) &&
        (c.appId === playgroundId || this.db.get('project', c.appId))
      )
        trace(fault.code)
      throw fault
    } finally {
      clearTimeout(visibleTimer)
      this.running.delete(tag)
      if (r.pc && this.db.get('project', c.appId) && !this.db.get('project', c.appId)?.archived) {
        this.db.recordPc({
          app: c.appId,
          at: pcStart,
          duration: Date.now() - pcStart,
          operation: r.pc.operation.id,
          runtime: r.pc.review.runtime,
          outcome: pcOutcome,
          context: c.externalPc ? 'Gateway' : c.target,
          elevated: r.pc.review.elevated,
        })
        this.hooks.changed()
      }
      if (f.visible) this.hooks.changed()
    }
  }
  async call(c: Caller, method: string, args: unknown[]): Promise<any> {
    c.signal.throwIfAborted()
    if (method === 'cancel' && Number.isSafeInteger(args[0])) {
      const f = this.running.get(c.windowId + '::' + args[0])
      if (f?.app === c.appId) f.abort.abort()
      return null
    }
    const [id, input, key, timeout, ifGranted = false] = args
    if (
      method !== 'invoke' ||
      typeof ifGranted !== 'boolean' ||
      typeof id !== 'string' ||
      typeof key !== 'number' ||
      !Number.isSafeInteger(key) ||
      key < 1 ||
      typeof timeout !== 'number' ||
      !Number.isSafeInteger(timeout) ||
      timeout < 1 ||
      timeout > (isExecution(id) ? 1800000 : 300000)
    )
      stop('INVALID')
    return this.invoke({ ...c, ifGranted }, id, input, key, timeout)
  }
  manage(id: string, action: 'cancel' | 'toggle' | 'run' | 'remove') {
    if (action !== 'remove') stop('VERSION', 'Review and recreate this legacy schedule.')
    const job = this.db.require('job', id)
    if (job.busy || job.enabled) stop('DENIED', 'Only a paused previous schedule can be removed.')
    this.db.delete('job', id)
    this.hooks.changed()
  }
  tick(trigger: Job['trigger'] = 'interval') {
    this.flows.tick(trigger)
  }
  async run(_id: string) {
    stop('VERSION', 'Review this legacy schedule.')
  }
}
