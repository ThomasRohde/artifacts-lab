import { googleInstalled, inspectGoogle, googleRead, googleArguments } from './google-service'
import type { GoogleAccount } from '../shared/services'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { serviceData } from '../agents/process'
import { checkSchema, validate, safeJSON, many, obj } from '../contracts/schema'
import { serviceIds, eventShape, messageShape, personShape, taskShape } from '../contracts/services'
import { stop } from '../contracts/errors'
import { serviceNames, type ServiceType } from '../shared/credentials'
import type {
  ImportedService,
  SnapshotData,
  MappingSpec,
  Mapping,
  ServiceState,
} from '../shared/services'
import type { Environment, Adapter, Request, Connection } from './adapter'
import { opaque } from './meter'
import { checkServiceFields, cloud, instant, issues } from './productivity'
import { githubInstalled, inspectGithub, githubIssues } from './gh-service'

const importShape = obj({
  'events?': many(eventShape, 2500),
  'messages?': many(messageShape, 2500),
  'contacts?': many(personShape, 2500),
  'tasks?': many(taskShape, 2500),
})
const kinds: Record<string, string> = {
  'calendar.events.read': 'events',
  'mail.messages.search': 'messages',
  'mail.messages.read': 'messages',
  'tasks.list': 'tasks',
  'contacts.search': 'contacts',
}
type Link = Connection & { kind: ServiceType | 'import' | 'cli' | 'gog'; origin: string }
function readLocal(data: SnapshotData, { contract: { id }, input: x }: Request) {
  const limit = x.limit || 20
  if (x.list || x.calendar) stop('NOT_FOUND', 'A snapshot only contains its default list or calendar.')
  const matches = (a: unknown[]) =>
    a
      .join(' ')
      .toLocaleLowerCase()
      .includes(String(x.query || '').toLocaleLowerCase())
  switch (id) {
    case 'calendar.events.read':
      return (data.events || [])
        .filter((e: any) => instant(e.start) < instant(x.to) && instant(e.end) >= instant(x.from))
        .sort((a: any, b: any) => instant(a.start) - instant(b.start))
        .slice(0, limit)
    case 'tasks.list':
      return (data.tasks || []).filter((e) => x.includeCompleted || !e.done).slice(0, limit)
    case 'contacts.search':
      return (data.contacts || []).filter((e) => matches([e.name, e.email, e.phone])).slice(0, limit)
    case 'mail.messages.search':
      return (data.messages || [])
        .filter((e) => matches([e.subject, e.from, e.preview]))
        .slice(0, limit)
        .map((e) => {
          const out = { ...e }
          delete out.body
          return out
        })
    case 'mail.messages.read':
      return data.messages?.find((e) => e.id === x.id) ?? stop('NOT_FOUND')
  }
  stop('UNSUPPORTED')
}
function compatible(k: ServiceType, id: string) {
  if (k === 'media') return false
  if (id.startsWith('repositories.')) return k === 'github'
  return k === 'graph' || (k === 'google' && !id.startsWith('messages.'))
}
const label = (v: string, n: number) =>
  typeof v === 'string' &&
  v.trim() &&
  v.length <= n &&
  !/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(v)
export class Services {
  private busy = new Set<string>()
  private get db() {
    return this.env.db.db
  }
  private get allowed() {
    const p = this.env.db.policy
    return p.profile === 'Personal' && p.serviceAccess
  }
  private get prior() {
    return String(this.db.prepare("SELECT value FROM settings WHERE id='gh-read'").get()?.value || '')
  }
  constructor(private env: Environment) {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS service_source(id TEXT PRIMARY KEY, summary TEXT NOT NULL, content TEXT NOT NULL); CREATE TABLE IF NOT EXISTS service_mapping(id TEXT PRIMARY KEY, spec TEXT NOT NULL)',
    )
  }
  private check() {
    if (!this.allowed) stop('POLICY')
  }
  private imports(): ImportedService[] {
    return this.db
      .prepare('SELECT summary FROM service_source')
      .all()
      .map((row) => JSON.parse(String(row.summary)))
  }
  private mappings(): Mapping[] {
    return this.db
      .prepare('SELECT spec FROM service_mapping')
      .all()
      .map((row) => JSON.parse(String(row.spec)))
  }
  state(): ServiceState {
    if (!this.allowed)
      return {
        imports: [],
        mappings: this.env.mcp.managed?.servers.length
          ? this.mappings()
              .filter((m) => m.type === 'service')
              .map((m) => ({ ...m, available: this.fingerprint(m) === m.fingerprint }))
          : [],
      }
    return {
      imports: this.imports(),
      mappings: this.mappings().map((m) => ({ ...m, available: this.fingerprint(m) === m.fingerprint })),
      github: this.prior ? this.prior.slice(-8) : undefined,
      cli: githubInstalled(),
      gog: googleInstalled(),
      google: this.googleAccounts,
    }
  }
  private get googleAccounts(): GoogleAccount[] {
    return JSON.parse(
      String(this.db.prepare("SELECT value FROM settings WHERE id='google-read'").get()?.value || '[]'),
    )
  }
  async google(use: boolean, signal: AbortSignal) {
    if (use) {
      this.check()
      const accounts = await inspectGoogle(signal)
      signal.throwIfAborted()
      if (!accounts.length)
        stop(
          'SIGN_IN',
          'No compatible Google sign-in found. Sign into Google Calendar or Gmail through the Google CLI, then try again.',
        )
      this.check()
      this.db
        .prepare("INSERT OR REPLACE INTO settings VALUES('google-read',?)")
        .run(JSON.stringify(accounts))
    } else this.db.prepare("DELETE FROM settings WHERE id='google-read'").run()
  }
  async github(use: boolean, signal: AbortSignal) {
    if (use) {
      this.check()
      const owner = await inspectGithub(signal)
      signal.throwIfAborted()
      this.check()
      this.db.prepare("INSERT OR REPLACE INTO settings VALUES('gh-read',?)").run(owner)
    } else this.db.prepare("DELETE FROM settings WHERE id='gh-read'").run()
  }
  import(name: string, raw: unknown) {
    this.check()
    if (!this.env.db.policy.nativeFiles) stop('POLICY')
    if (!label(name, 120)) stop('INVALID')
    if (this.imports().length >= 16) stop('LIMIT', 'Remove a snapshot first.')
    const json = safeJSON(raw, 1700000)
    serviceData([name, raw])
    validate(importShape, raw, 'Import')
    const data = raw as SnapshotData
    for (const event of data.events || [])
      if (instant(String(event.start)) > instant(String(event.end)))
        stop('INVALID', 'Check the event dates.')
    const counts: Record<string, number> = {}
    for (const [k, v] of Object.entries(data)) {
      if (new Set(v.map((item) => item.id)).size !== v.length)
        stop('INVALID', 'Entries must have unique identifiers.')
      if (v.length) counts[k] = v.length
    }
    if (!Object.keys(counts).length)
      stop('INVALID', 'There were no contacts, events, messages or tasks to import.')
    const id = randomUUID()
    this.db
      .prepare('INSERT INTO service_source VALUES(?,?,?)')
      .run(id, JSON.stringify({ id, name, at: Date.now(), counts }), json)
    return id
  }
  remove(id: string) {
    this.db.prepare('DELETE FROM service_source WHERE id=?').run(id)
    this.db.prepare('DELETE FROM service_mapping WHERE id=?').run(id)
  }
  private fingerprint(m: MappingSpec) {
    const managed = this.env.mcp.managed
    if (!this.allowed && (!managed || m.type !== 'service')) return
    const t = this.env.mcp.tools.find((t) => t.server === m.server && t.tool === m.operation)
    if (!t || t.source === 'built-in') return
    if (managed)
      return managed.servers.some((s) => s.id === m.server && s.enabled)
        ? opaque('work', m.server, t)
        : undefined
    if (t.source === 'codex') {
      const link = this.env.gateway.connections.find(
        (l) => l.public.server === m.server && l.public.tool === m.operation,
      )
      if (link?.owner && link.fingerprint) return opaque(t, link.owner, link.fingerprint)
      return
    }
    const s = this.env.db.get('server', m.server)
    if (!s?.enabled) return
    try {
      const f = statSync(s.command, { bigint: true })
      if (!f.isFile()) return
      return opaque(s.id, s.command, s.args, String(f.ino), String(f.mtimeNs), String(f.size), t)
    } catch {
      return
    }
  }
  map(spec: MappingSpec) {
    if (!this.env.mcp.managed || spec.type !== 'service' || spec.reading !== undefined) this.check()
    safeJSON(spec, 49000)
    serviceData(spec)
    if (
      !label(spec.title, 100) ||
      !label(spec.description, 400) ||
      !['service', 'device'].includes(spec.type) ||
      !label(spec.server, 200) ||
      !label(spec.operation, 150)
    )
      stop('INVALID', 'Name the action and describe its effects.')
    checkSchema(spec.input)
    checkSchema(spec.output)
    if (spec.input.type !== 'object' || spec.input.additionalProperties !== false || !spec.output.type)
      stop('INVALID', 'Define a closed input object and a typed response.')
    if (spec.reading !== undefined && typeof spec.reading !== 'boolean') stop('INVALID')
    if (spec.reading) {
      const t = this.env.mcp.tools.find((t) => t.server === spec.server && t.tool === spec.operation)
      const actual = t?.inputSchema as
        { type?: string; properties?: object; required?: string[] } | undefined
      if (
        spec.type !== 'device' ||
        t?.source !== 'local' ||
        !t.readOnly ||
        actual?.type !== 'object' ||
        Object.keys(actual.properties || {}).length ||
        actual.required?.length ||
        Object.keys(spec.input.properties || {}).length ||
        spec.input.required?.length
      )
        stop('INVALID', 'A trusted sensor must be a read-only local operation with no arguments.')
    }
    const fingerprint = this.fingerprint(spec)
    if (!fingerprint)
      stop('UNAVAILABLE', 'Check the connector and its identity before mapping this action.')
    const existing = this.mappings()
    if (existing.length >= 60) stop('LIMIT')
    if (existing.some((m) => m.title === spec.title && m.type === spec.type))
      stop('CONFLICT', 'Choose a different action name.')
    const id = randomUUID()
    this.db
      .prepare('INSERT INTO service_mapping VALUES(?,?)')
      .run(id, JSON.stringify({ ...spec, id, at: Date.now(), fingerprint }))
    return id
  }
  private linked(op: string, app: string): Link[] {
    if (!this.allowed) return []
    const offers: Link[] = []
    const add = (kind: Link['kind'], origin: string, name: string, account: string) =>
      offers.length < 32 &&
      offers.push({
        kind,
        origin,
        id: opaque('service', app, kind, origin),
        name,
        account,
        connected: true,
      })
    if (googleInstalled())
      for (const a of this.googleAccounts)
        if (a.permissions.includes(op)) add('gog', a.id, 'Google', a.label)
    if (kinds[op])
      for (const src of this.imports())
        if (src.counts[kinds[op]]) add('import', src.id, 'Local snapshot', src.name)
    if (op === 'repositories.issues.read' && this.prior && githubInstalled())
      add('cli', this.prior, 'GitHub CLI', 'Account ' + this.prior.slice(-8))
    for (const c of this.env.hooks.credentials?.list() || [])
      if (compatible(c.kind, op)) add(c.kind, c.id, serviceNames[c.kind], c.label)
    return offers
  }
  private getConnection(r: Request) {
    const found = this.linked(r.contract.id, r.caller.appId).find((x) => x.id === r.connection?.id)
    if (!found) stop('CHANGED')
    return found
  }
  private actionId(app: string, m: Mapping) {
    return opaque('mapped', app, m.id, m.fingerprint)
  }
  private nativeDevices(app: string) {
    if (this.env.db.policy.profile !== 'Personal' || !this.env.db.policy.device) return []
    return (this.env.hooks.devices || []).flatMap((driver) =>
      driver.operations.map((op) => ({
        driver,
        op,
        id: opaque('device', app, driver.feature, driver.revision, op),
      })),
    )
  }
  private nativeDevice(r: Request) {
    if (!r.contract.id.startsWith('devices.')) return
    const action = this.nativeDevices(r.caller.appId).find((x) => x.id === r.input.device)
    if (!action) return
    if (r.contract.id !== 'devices.' + action.op.access) stop('DENIED')
    validate(action.op.input, r.input.input, 'Device operation')
    return action
  }
  private selected(r: Request) {
    const spec = this.mappings().find(
      (m) =>
        this.actionId(r.caller.appId, m) ===
          (r.contract.id.startsWith('devices.') ? r.input.device : r.input.action) &&
        m.type === (r.contract.id.startsWith('devices.') ? 'device' : 'service') &&
        !!m.reading === (r.contract.id === 'devices.read'),
    )
    if (!spec || !this.fingerprint(spec) || this.fingerprint(spec) !== spec.fingerprint)
      stop('CHANGED', 'This action changed. Review it in Connections.')
    validate(spec.input, r.input.input, 'Action')
    return spec
  }
  adapters(): Adapter[] {
    return [
      {
        name: 'Productivity',
        ids: serviceIds,
        connections: (d, app) =>
          this.linked(d.id, app).map(({ id, name, account, connected }) => ({
            id,
            name,
            account,
            connected,
          })),
        plan: (r) => {
          const src = this.getConnection(r),
            x = r.input
          checkServiceFields(x)
          if (src.kind === 'gog') googleArguments(r.contract.id, x)
          serviceData(x)
          const write = r.contract.effect === 'external'
          const resource =
            x.repository ||
            x.calendar ||
            x.chat ||
            x.list ||
            x.id ||
            (Array.isArray(x.to) ? x.to.join(', ') : 'default')
          const scope =
            resource === 'default'
              ? r.contract.id.startsWith('calendar.')
                ? 'Default calendar'
                : r.contract.id.startsWith('tasks.')
                  ? 'Default task list'
                  : 'This account'
              : resource
          const fields = Object.entries(x)
            .filter(([k]) => k !== 'connection')
            .map(
              ([k, v]) =>
                k[0].toUpperCase() + k.slice(1) + '  ' + (Array.isArray(v) ? v.join(', ') : String(v)),
            )
            .join('\n')
          return {
            label: src.name + ' · ' + src.account + ' · ' + scope,
            resource,
            binding: opaque(
              src.origin,
              r.contract.version,
              x.calendar ?? null,
              x.list ?? null,
              write ? x : null,
            ),
            write,
            detail: [
              r.contract.description,
              src.kind === 'import'
                ? 'This is a private copy saved in Lab. It will not refresh automatically.'
                : '',
              fields,
              write ? 'A saved approval only applies to this exact change.' : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
          }
        },
        execute: async (r) => {
          const { kind, origin } = this.getConnection(r),
            op = r.contract.id,
            x = r.input,
            signal = r.caller.signal
          if (kind === 'import') {
            const data = this.db.prepare('SELECT content FROM service_source WHERE id=?').get(origin)
            if (!data) stop('CHANGED')
            return readLocal(JSON.parse(String(data.content)), r)
          }
          const vault = this.env.hooks.credentials
          let result
          if (kind === 'gog') {
            result = await googleRead(origin, op, x, signal)
            this.getConnection(r)
          } else if (kind === 'cli') {
            const limit = x.limit || 20
            result = issues(
              await githubIssues(origin, x.repository, x.state || 'open', limit, signal),
              limit,
            )
          } else {
            if (!vault) stop('UNAVAILABLE')
            const token = await vault.read(kind, origin)
            this.getConnection(r)
            signal.throwIfAborted()
            result = await cloud(kind, op, x, token, signal, this.env.hooks.transport)
            this.getConnection(r)
            vault.verified(origin)
          }
          serviceData(result)
          return result
        },
      },
      {
        name: 'Services',
        ids: ['secrets.references', 'services.list', 'devices.list'],
        execute: async (r) => {
          if (r.contract.id === 'secrets.references') {
            if (!serviceIds.includes(r.input.capability)) stop('UNSUPPORTED')
            const list = (await r.host.connection(r, false)) as Connection[]
            return list.map((x) => ({ id: x.id, name: x.name, account: x.account || '' }))
          }
          const device = r.contract.id === 'devices.list'
          const list = this.state()
            .mappings.filter((m) => m.available && m.type === (device ? 'device' : 'service'))
            .map((m) => ({
              id: this.actionId(r.caller.appId, m),
              name: m.title,
              description: m.description,
              ...(device ? { access: m.reading ? 'read' : 'command' } : {}),
              input: m.input,
              output: m.output,
            }))
          if (!device) return list
          if (!this.env.db.policy.device) return []
          return [
            ...this.nativeDevices(r.caller.appId).map(({ driver, op, id }) => ({
              id,
              name: op.name,
              description: op.description,
              input: op.input,
              output: op.output || {},
              feature: driver.feature,
              access: op.access,
            })),
            ...list,
          ]
        },
      },
      {
        name: 'Device and service actions',
        ids: ['devices.read', 'devices.command', 'services.invoke'],
        connections: (d, app) => [
          ...this.nativeDevices(app)
            .filter((x) => d.id === 'devices.' + x.op.access)
            .map((x) => ({ id: x.id, name: x.op.name, connected: true })),
          ...this.state()
            .mappings.filter(
              (m) =>
                m.type === (d.id.startsWith('devices.') ? 'device' : 'service') &&
                m.available &&
                !!m.reading === (d.id === 'devices.read'),
            )
            .map((m) => ({ id: this.actionId(app, m), name: m.title, connected: true })),
        ],
        prepare: async (r) => {
          const port = this.nativeDevice(r)
          if (!port) return
          if (r.caller.target !== 'installed')
            stop('DENIED', 'Use the installed app for personal hardware.')
          if (
            r.caller.ifGranted &&
            !this.env.db
              .all('grant', r.caller.appId)
              .some((g) => g.connection === port.id && g.capability === r.contract.id)
          )
            stop('DENIED')
          r.endpoint = await port.driver.identify(r.caller.signal)
        },
        plan: (r) => {
          const port = this.nativeDevice(r)
          if (port) {
            if (!r.endpoint) stop('CHANGED')
            const write = port.op.access === 'command'
            return {
              label: port.op.name,
              resource: port.id,
              binding: opaque(port.id, r.endpoint, write ? r.input.input : null),
              detail: port.op.review?.(r.input.input) || port.op.description,
              confirm: true,
              write,
            }
          }
          const m = this.selected(r)
          const args = serviceData(r.input.input)
          if (args.length > 16000) stop('LIMIT', 'Reduce the action arguments.')
          const target = this.env.mcp.tools.find((t) => t.server === m.server && t.tool === m.operation)
          if (m.reading) {
            if (!target?.readOnly || target.source !== 'local' || Object.keys(r.input.input).length)
              stop('CHANGED')
            return {
              label: m.title,
              resource: this.actionId(r.caller.appId, m),
              binding: opaque(m, args),
              confirm: true,
              noYolo: true,
              detail: [
                target.service,
                m.description,
                'Trust this local sensor for repeated readings only if you trust its software.',
              ].join('\n\n'),
            }
          }
          return {
            label: m.title,
            resource: this.actionId(r.caller.appId, m),
            binding: opaque(m, args),
            detail: [
              target?.service || 'Local connector',
              m.operation,
              m.description,
              'May make external changes. Verify this action and the destination before continuing.',
              JSON.stringify(r.input.input, null, 2),
            ].join('\n\n'),
            confirm: true,
            noYolo: true,
            once: true,
            write: true,
          }
        },
        execute: async (r) => {
          const port = this.nativeDevice(r)
          if (port) {
            if (!r.endpoint) stop('CHANGED')
            const result = await port.driver.run(r.endpoint, port.op, r.input.input, r.caller)
            if (port.op.output) {
              try {
                validate(port.op.output, result, 'Device response')
              } catch {
                stop('BAD_RESPONSE')
              }
            }
            return result
          }
          const m = this.selected(r)
          if (this.busy.has(m.id)) stop('LIMIT')
          this.busy.add(m.id)
          try {
            const value = await this.env.mcp.invoke(
              m.server,
              m.operation,
              r.input.input,
              r.caller.signal,
              (fp) => {
                const link = this.env.gateway.connections.find(
                  (l) => l.public.server === m.server && l.public.tool === m.operation,
                )
                if (!link || link.fingerprint !== fp) stop('CHANGED')
              },
            )
            this.selected(r)
            serviceData(value)
            safeJSON(value, 900000)
            try {
              validate(m.output, value, 'Action result')
            } catch {
              stop('BAD_RESPONSE', 'The action returned an unexpected result. Review the mapping.')
            }
            return value
          } finally {
            this.busy.delete(m.id)
          }
        },
      },
    ]
  }
}
