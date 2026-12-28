import { randomUUID } from 'node:crypto'
import { sharingContracts } from '../contracts/sharing'
import { stop } from '../contracts/errors'
import { obj, empty, many, json, num, maybe, safeJSON, validate, type Schema } from '../contracts/schema'
import type { Publication } from '../contracts/manifest'
import type { Grant } from '../shared/types'
import type { Adapter, Environment, Request } from './adapter'
import { opaque } from './meter'
import { serviceData } from '../agents/process'
type Row = Record<string, unknown>
type Content = { revision: number; rows: Row[]; updated: number; source: string }
type Available = { owner: string; app: string; pub: Publication; token: string; binding: string }
function visible(p: Publication) {
  const keys = p.fields || Object.keys(p.schema.properties!)
  const output: Schema = {
    type: 'object',
    properties: Object.fromEntries(keys.map((k) => [k, p.schema.properties![k]])),
    additionalProperties: false,
    required: p.schema.required?.filter((k) => keys.includes(k)) || [],
  }
  return output
}
function outputSchema(p: Publication) {
  return many(p.aggregate ? obj({ group: json, value: maybe(num()) }) : visible(p), 500)
}
function fingerprint(p: Publication) {
  // Cosmetic copy updates do not change a contract. Input, projection, query and access changes do.
  const { kind, id, version, schema, input, fields, filter, aggregate, writable, limit } = p
  return opaque(kind, id, version, schema, input, fields, filter, aggregate, writable, limit)
}
function projectRows(p: Publication, rows: Row[]) {
  const view = visible(p)
  serviceData(rows)
  return rows.map((row) => {
    try {
      validate(p.schema, row, p.id)
    } catch (e) {
      stop('INVALID', (e as Error).message)
    }
    const out = Object.fromEntries(
      Object.entries(row).filter(([k]) => Object.hasOwn(view.properties!, k)),
    )
    validate(view, out)
    return out
  })
}
const scalar = (value: unknown) =>
  typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean' || value == null
function match(v: any, op: string, cond: any) {
  if (!scalar(v) || !scalar(cond) || v === undefined) return false
  switch (op) {
    case '=':
      return v === cond
    case '!=':
      return v !== cond
    case 'contains':
    case 'prefix': {
      if (typeof cond !== 'string' || typeof v !== 'string') return false
      return op === 'contains'
        ? v.toLowerCase().includes(cond.toLowerCase())
        : v.toLowerCase().startsWith(cond.toLowerCase())
    }
    case '<':
      return v != null && cond != null && v < cond
    case '<=':
      return v != null && cond != null && v <= cond
    case '>':
      return v != null && cond != null && v > cond
    case '>=':
      return v != null && cond != null && v >= cond
    default:
      return false
  }
}
function query(p: Publication, items: Row[], args: any) {
  const schema = visible(p)
  const check = (field: string) => {
    if (!Object.hasOwn(schema.properties!, field))
      stop('DENIED', 'This field is outside the published view.')
  }
  let rows = items.slice()
  if (p.kind === 'action') {
    const input = args.input || {}
    try {
      validate(p.input || empty, input, 'Action input')
    } catch (e) {
      stop('INVALID', (e as Error).message)
    }
    if (p.filter) {
      const { field, op, parameter } = p.filter
      check(field)
      if (!Object.hasOwn(input, parameter))
        stop('INVALID', 'Missing action parameter ' + parameter + '.')
      rows = rows.filter((v) => match(v[field], op, input[parameter]))
    }
    if (p.aggregate) {
      const { groupBy, field, operation } = p.aggregate
      const groups = new Map<unknown, number[]>()
      if (!groupBy) groups.set(null, [])
      for (const v of rows) {
        const group = groupBy ? (v[groupBy] ?? null) : null
        if (!scalar(group)) stop('INVALID', 'Group by a scalar field.')
        if (!groups.has(group)) groups.set(group, [])
        const n = operation === 'count' ? 1 : v[field!]
        if (typeof n === 'number') groups.get(group)!.push(n)
      }
      rows = [...groups].map(([group, values]) => {
        const total = values.reduce((a, b) => a + b, 0)
        return {
          group,
          value:
            operation === 'count'
              ? values.length
              : !values.length
                ? null
                : operation === 'min'
                  ? Math.min(...values)
                  : operation === 'max'
                    ? Math.max(...values)
                    : operation === 'mean'
                      ? total / values.length
                      : total,
        }
      })
    }
  } else {
    for (const cond of args.where || []) {
      check(cond.field)
      rows = rows.filter((v) => match(v[cond.field], cond.op, cond.value))
    }
    if (args.orderBy) {
      check(args.orderBy)
      rows.sort((a, b) => {
        const x = a[args.orderBy],
          y = b[args.orderBy]
        if (!scalar(x) || !scalar(y)) stop('INVALID')
        return (
          (args.descending ? -1 : 1) *
          (typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x ?? '').localeCompare(String(y ?? '')))
        )
      })
    }
  }
  if (p.limit) rows = rows.slice(0, p.limit)
  const total = rows.length,
    offset = args.offset || 0,
    limit = args.limit || 500
  rows = rows.slice(offset, offset + limit)
  validate(outputSchema(p), rows)
  return { rows, total, next: offset + rows.length < total ? offset + rows.length : undefined }
}
export class Publications {
  constructor(
    private env: Environment,
    private invalidate: (owner: string, name: string, binding: string) => void,
  ) {}
  private get sql() {
    return this.env.db.db
  }
  private key(app: string, provider: string) {
    return opaque('provider', app, provider)
  }
  private saved(owner: string, name: string): Content | undefined {
    const row = this.sql
      .prepare("SELECT doc FROM lab_public WHERE app=? AND scope='installed' AND name=?")
      .get(owner, name)
    if (row) return JSON.parse(String(row.doc))
  }
  available() {
    const out: Available[] = []
    if (!this.env.db.policy.sharing) return out
    for (const row of this.sql.prepare('SELECT * FROM lab_exports').all()) {
      const owner = String(row.app),
        p = this.env.db.get('project', owner)
      if (p?.archived || !p?.installed || p.installed.manifest.sdkVersion !== 2) continue
      const pub = p.installed.manifest.publishes?.find((x) => x.id === row.name)
      const [stamp, token] = String(row.signature).split(':')
      if (!pub || !token || stamp !== fingerprint(pub)) continue
      out.push({
        owner,
        pub,
        token,
        app: p.installed.manifest.name,
        binding: opaque(owner, token, stamp),
      })
    }
    return out
  }
  info() {
    const grants = this.env.db.all('grant')
    return this.available().map(({ owner, app, pub, binding }) => {
      const uses = grants.filter((g) => g.binding === opaque(binding)).map((g) => g.appId)
      const content = this.saved(owner, pub.id)
      return {
        owner,
        app,
        id: pub.id,
        kind: pub.kind,
        title: pub.title,
        description: pub.description,
        version: pub.version,
        fields: Object.keys(visible(pub).properties!),
        writable: !!pub.writable,
        consumers: [...new Set(uses)],
        updated: content?.updated,
        revision: content?.revision,
      }
    })
  }
  private refreshed(app: string, name: string) {
    const found = this.available().find((x) => x.owner === app && x.pub.id === name)
    if (!found) return
    const allowed = new Set(
      this.env.db
        .all('grant')
        .filter(
          (g) =>
            g.binding === opaque(found.binding) &&
            ['datasets.read', 'actions.invoke'].includes(g.capability || ''),
        )
        .map((g) => g.appId),
    )
    allowed.add(app)
    for (const id of allowed) this.env.hooks.event?.(id, 'installed', 'dataset:' + name)
    this.env.hooks.changed()
  }
  withdraw(owner: string, name: string) {
    const change = this.sql
      .prepare('SELECT signature FROM lab_exports WHERE app=? AND name=?')
      .get(owner, name)
    if (!change) return
    const [stamp, token] = String(change.signature).split(':')
    const binding = opaque(opaque(owner, token, stamp))
    this.sql.prepare('DELETE FROM lab_exports WHERE app=? AND name=?').run(owner, name)
    this.invalidate(owner, name, binding)
    this.env.hooks.accessChanged?.()
    this.env.hooks.changed()
  }
  revoke(g: Grant) {
    if (g.capability?.endsWith('.publish')) {
      for (const x of this.available())
        if (x.owner === g.appId && g.resource === opaque(x.pub.id)) this.withdraw(g.appId, x.pub.id)
    }
  }
  reconcile(owner: string, remove = false) {
    const current = this.available()
    for (const r of this.sql.prepare('SELECT name FROM lab_exports WHERE app=?').all(owner))
      if (remove || !current.some((c) => c.owner === owner && c.pub.id === r.name))
        this.withdraw(owner, String(r.name))
  }
  private resolve(r: Request) {
    const { caller, contract: d, input: i, manifest } = r
    if (caller.target !== 'installed' && caller.target !== 'background')
      stop('DENIED', 'Use the installed app to access published data.')
    const action = d.id.startsWith('actions.')
    if (d.id.endsWith('.publish')) {
      const pub = manifest.publishes?.find(
        (p) => p.id === i.name && p.kind === (action ? 'action' : 'dataset'),
      )
      if (!pub) stop('DENIED', 'Declare this publication and its schema first.')
      projectRows(pub, i.rows)
      return { owner: caller.appId, app: manifest.name, pub, token: '', binding: fingerprint(pub) }
    }
    const offered = this.available().filter(
      (x) => x.owner !== caller.appId && (!i.provider || this.key(caller.appId, x.owner) === i.provider),
    )
    if (d.id === 'apps.open') {
      const app = offered.find((x) => !i.publication || x.pub.id === i.publication)
      if (!app) stop('NOT_FOUND')
      return app
    }
    const choices = offered.filter(
      (x) => x.pub.id === i.name && x.pub.kind === (action ? 'action' : 'dataset'),
    )
    if (!choices.length)
      stop('NOT_FOUND', 'No app is publishing this capability. Open the provider and review sharing.')
    const matches = choices.filter((x) => x.pub.version === i.version)
    if (!matches.length) stop('VERSION', 'Review the published version before connecting.')
    if (matches.length > 1)
      stop('NO_ACCOUNT', 'Choose which application should supply this information.')
    const source = matches[0]
    if (caller.chain?.includes(source.owner) || Number(caller.chain?.length) > 5)
      stop('CONFLICT', 'A circular request was stopped.')
    if (d.id === 'datasets.write') {
      if (!source.pub.writable || source.pub.fields) stop('DENIED', 'This published view is read only.')
      projectRows(source.pub, i.rows)
    }
    return source
  }
  private plan(r: Request) {
    const id = r.contract.id
    if (id.endsWith('.list') || id.endsWith('.withdraw')) return {}
    const { app, owner, pub, binding } = this.resolve(r)
    const publish = id.endsWith('.publish'),
      write = id.endsWith('.write')
    const label = app + ' · ' + owner.slice(0, 6) + ' / ' + pub.title + ' v' + pub.version
    const fields = Object.keys(visible(pub).properties!).join(', ')
    let detail =
      pub.description +
      '\nFields · ' +
      fields +
      '\nThe provider can be closed. Lab only reads the shared snapshot.'
    if (publish)
      detail =
        'Offer ' +
        r.input.rows.length +
        (r.input.rows.length === 1 ? ' row' : ' rows') +
        ' to apps you approve. This stays published until withdrawn in Lab.\nFields · ' +
        fields +
        '\nPreview · up to three rows\n' +
        JSON.stringify(projectRows(pub, r.input.rows).slice(0, 3), null, 2).slice(0, 2500)
    if (write)
      detail =
        (r.input.mode === 'replace' ? 'Replace' : 'Append') +
        ' shared rows in ' +
        app +
        '.\n' +
        JSON.stringify(r.input.rows, null, 2)
    if (id === 'apps.open') detail = 'Open ' + app + ' in this profile.'
    return {
      binding,
      resource: pub.id,
      label,
      detail,
      noYolo: true,
      confirm: id !== 'apps.open' || !r.caller.activated?.(),
      once: id === 'apps.open' && (!r.caller.focused() || !r.caller.activated?.()),
      write,
    }
  }
  private run(r: Request) {
    const { caller, input: i, contract: d } = r,
      id = d.id,
      app = caller.appId
    if (id === 'datasets.withdraw') {
      if (caller.target !== 'installed') stop('DENIED')
      this.withdraw(app, i.name)
      return null
    }
    if (id.endsWith('.list')) {
      const all = this.available().filter((x) => x.owner !== app)
      if (id === 'apps.list')
        return [...new Set(all.map((x) => x.owner))].map((owner) => {
          const offers = all.filter((x) => x.owner === owner)
          return { id: this.key(app, owner), name: offers[0].app, offers: offers.map((x) => x.pub.id) }
        })
      const read = id === 'actions.list' ? 'actions.invoke' : 'datasets.read'
      const grants = new Map(
        this.env.db
          .all('grant', app)
          .filter((g) => g.capability === read && !g.background && r.host.allowed(app, g.action))
          .map((g) => [g.binding, g.id]),
      )
      return all
        .filter((x) => x.pub.kind === (id.startsWith('actions.') ? 'action' : 'dataset'))
        .map((x) => {
          const data = this.saved(x.owner, x.pub.id)!
          return {
            name: x.pub.id,
            version: x.pub.version,
            title: x.pub.title,
            description: x.pub.description,
            app: x.app,
            provider: this.key(app, x.owner),
            input: x.pub.input || empty,
            output: outputSchema(x.pub),
            mode: 'snapshot',
            permitted: grants.has(opaque(x.binding)),
            grant: grants.get(opaque(x.binding)),
            writable: !!x.pub.writable && !x.pub.fields,
            revision: data.revision,
            updated: data.updated,
          }
        })
    }
    const x = this.resolve(r),
      p = x.pub
    if (id === 'apps.open') return this.env.hooks.native(caller, 'contributor', [x.owner, i.publication])
    const prior = this.saved(x.owner, p.id)
    if (id.endsWith('.publish') || id === 'datasets.write') {
      if (id === 'datasets.write' && (!prior || prior.revision !== i.revision)) stop('CONFLICT')
      const rows = projectRows(p, i.rows)
      const meta = { revision: (prior?.revision || 0) + 1, updated: Date.now() }
      const value = {
        ...meta,
        rows: i.mode === 'append' ? [...prior!.rows, ...rows] : rows,
        source: r.manifest.name,
      }
      if (value.rows.length > 500) stop('LIMIT')
      const encoded = safeJSON(value, 2000000)
      let added = false
      this.env.db.atomic(() => {
        if (id.endsWith('.publish')) {
          this.reconcile(app)
          added = !!this.sql
            .prepare('INSERT OR IGNORE INTO lab_exports VALUES(?,?,?)')
            .run(app, p.id, fingerprint(p) + ':' + randomUUID()).changes
        }
        this.sql
          .prepare("INSERT OR REPLACE INTO lab_public VALUES(?,'installed',?,?)")
          .run(x.owner, p.id, encoded)
      })
      if (added) this.env.hooks.accessChanged?.()
      this.refreshed(x.owner, p.id)
      return meta
    }
    if (!prior) stop('NOT_FOUND')
    return {
      ...query(p, prior.rows, i),
      revision: prior.revision,
      updated: prior.updated,
      provider: this.key(app, x.owner),
      app: x.app,
      source: prior.source,
    }
  }
  adapter(): Adapter {
    return {
      name: 'Published apps',
      ids: sharingContracts.map((c) => c.id),
      plan: (r) => this.plan(r),
      execute: (r) => this.run(r),
    }
  }
}
