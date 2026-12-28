import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { safeJSON, checkSchema, safeKey, validate, type Schema } from '../contracts/schema'
import { dataContracts } from '../contracts/data'
import { stop } from '../contracts/errors'
import type { Adapter, Environment, Request } from './adapter'
import type { Scope } from './registry'

type Owner = [app: string, scope: Scope]
type Space = [...Owner, name: string]
type Definition = { version: number; schema: Schema; indexes?: string[] }
type AnyObject = Record<string, any>
const table = 'lab_rows'
export function initCollections(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS lab_models(app TEXT,scope TEXT,name TEXT,spec TEXT NOT NULL, PRIMARY KEY(app,scope,name));
 CREATE TABLE IF NOT EXISTS lab_rows(seq INTEGER PRIMARY KEY,app TEXT,scope TEXT,name TEXT,id TEXT,rev INTEGER NOT NULL,doc TEXT NOT NULL,vec TEXT,space TEXT,UNIQUE(app,scope,name,id));
 CREATE TABLE IF NOT EXISTS lab_keys(seq INTEGER,field TEXT,val BLOB,PRIMARY KEY(seq,field));
 CREATE INDEX IF NOT EXISTS lookup_value ON lab_keys(field,val,seq);
 CREATE VIRTUAL TABLE IF NOT EXISTS lab_terms USING fts5(body,tokenize='unicode61 remove_diacritics 2');
 CREATE TRIGGER IF NOT EXISTS drop_record AFTER DELETE ON lab_rows BEGIN DELETE FROM lab_terms WHERE rowid=old.seq;DELETE FROM lab_keys WHERE seq=old.seq;END;
 CREATE TABLE IF NOT EXISTS lab_cache(app TEXT,scope TEXT,key TEXT,expiry INTEGER,doc TEXT,PRIMARY KEY(app,scope,key));
 CREATE TABLE IF NOT EXISTS lab_public(app TEXT,scope TEXT,name TEXT,doc TEXT,PRIMARY KEY(app,scope,name));
 CREATE TABLE IF NOT EXISTS lab_exports(app TEXT,name TEXT,signature TEXT,PRIMARY KEY(app,name));`)
}
export function clearCollections(db: DatabaseSync, ...area: Owner) {
  for (const name of [table, 'lab_models', 'lab_cache', 'lab_public'])
    db.prepare('DELETE FROM ' + name + ' WHERE app=? AND scope=?').run(...area)
  if (area[1] === 'installed') db.prepare('DELETE FROM lab_exports WHERE app=?').run(area[0])
}
export function dumpData(db: DatabaseSync, app: string) {
  const rows = (cols: string, table: string) =>
    db
      .prepare('SELECT ' + cols + ' FROM ' + table + " WHERE app=? AND scope='installed' ORDER BY rowid")
      .all(app)
  return JSON.stringify({
    format: 2,
    keys: rows('key,value', 'storage'),
    models: rows('name,spec', 'lab_models'),
    rows: rows('name,id,rev,doc,vec,space', 'lab_rows'),
    shared: rows('name,doc', 'lab_public'),
  })
}
export function restoreData(db: DatabaseSync, app: string, raw: string) {
  const backup = JSON.parse(raw)
  if (!Array.isArray(backup) && backup.format !== 2) stop('VERSION')
  for (const row of Array.isArray(backup) ? backup : backup.keys)
    db.prepare("INSERT INTO storage VALUES(?,'installed',?,?)").run(app, row.key, row.value)
  for (const m of backup.models || [])
    db.prepare("INSERT INTO lab_models VALUES(?,'installed',?,?)").run(app, m.name, m.spec)
  for (const x of backup.rows || []) {
    const key: Space = [app, 'installed', x.name]
    writeRecord(db, key, x.id, x.rev, JSON.parse(x.doc), definition(db, key))
    if (x.vec)
      db.prepare(
        "UPDATE lab_rows SET vec=?,space=? WHERE app=? AND scope='installed' AND name=? AND id=?",
      ).run(x.vec, x.space, app, x.name, x.id)
  }
  for (const v of backup.shared || [])
    db.prepare("INSERT INTO lab_public VALUES(?,'installed',?,?)").run(app, v.name, v.doc)
}
function field(name: unknown): string {
  if (typeof name !== 'string' || !/^[a-zA-Z_][\w-]{0,87}$/.test(name) || !safeKey(name))
    stop('INVALID', 'Use a simple field or collection name.')
  return name
}
const scalar = (value: unknown): SQLInputValue => {
  if (typeof value === 'boolean') return +value
  if (value === null || typeof value === 'number' || typeof value === 'string') return value
  stop('INVALID', 'Choose text, a number, true, false or null for a filter.')
}
function definition(db: DatabaseSync, space: Space): Definition | undefined {
  const raw = db.prepare('SELECT spec FROM lab_models WHERE app=? AND scope=? AND name=?').get(...space)
  if (raw) return JSON.parse(String(raw.spec))
}
function configure(db: DatabaseSync, space: Space, model: Definition) {
  checkSchema(model.schema)
  if (
    model.schema.type !== 'object' ||
    model.indexes?.some((k) => !Object.hasOwn(model.schema.properties || {}, field(k)))
  )
    stop('INVALID', 'Choose a record schema and named index fields.')
  const count = Number(
    db.prepare('SELECT count(*) n FROM lab_models WHERE app=? AND scope=?').get(space[0], space[1])!.n,
  )
  if (count >= 32 && !definition(db, space)) stop('LIMIT', 'This app can have up to 32 collections.')
  const { version, schema, indexes = [] } = model
  db.prepare('INSERT OR REPLACE INTO lab_models VALUES(?,?,?,?)').run(
    ...space,
    JSON.stringify({ version, schema, indexes }),
  )
  return { version, schema, indexes }
}
function verify(model: Definition, parsed: Definition) {
  if (
    model.version !== parsed.version ||
    JSON.stringify(model.schema) !== JSON.stringify(parsed.schema) ||
    JSON.stringify(model.indexes || []) !== JSON.stringify(parsed.indexes || [])
  )
    stop('VERSION', 'Review the collection schema and run an explicit migration.')
}
function writeRecord(
  db: DatabaseSync,
  key: Space,
  id: string,
  rev: number,
  doc: AnyObject,
  model?: Definition,
) {
  const encoded = safeJSON(doc, 800000)
  if (model)
    try {
      validate(model.schema, doc, key[2])
    } catch (e) {
      stop('INVALID', (e as Error).message)
    }
  const row = db
    .prepare(
      'INSERT INTO lab_rows(app,scope,name,id,rev,doc) VALUES(?,?,?,?,?,?) ON CONFLICT(app,scope,name,id) DO UPDATE SET rev=excluded.rev,doc=excluded.doc,vec=NULL,space=NULL RETURNING seq',
    )
    .get(...key, id, rev, encoded)!
  const seq = row.seq
  db.prepare('DELETE FROM lab_keys WHERE seq=?').run(seq)
  db.prepare('DELETE FROM lab_terms WHERE rowid=?').run(seq)
  const content: string[] = []
  function collect(value: unknown) {
    if (typeof value === 'string') content.push(value)
    else if (value && typeof value === 'object') for (const v of Object.values(value)) collect(v)
  }
  collect(doc)
  db.prepare('INSERT INTO lab_terms(rowid,body) VALUES(?,?)').run(seq, content.join(' '))
  for (const k of new Set(model?.indexes || []))
    if (Object.hasOwn(doc, k))
      db.prepare('INSERT INTO lab_keys VALUES(?,?,?)').run(seq, k, scalar(doc[k]))
}
function checkSize(db: DatabaseSync, [app, scope]: Owner) {
  const usage = db
    .prepare(
      'SELECT count(*) AS n,sum(length(doc)+coalesce(length(vec),0)) AS size FROM lab_rows WHERE app=? AND scope=?',
    )
    .get(app, scope)!
  if (Number(usage.n) > 50000 || Number(usage.size) > 96000000)
    stop('LIMIT', 'Collection storage is full. Export and remove some records.')
}
function path(name: string) {
  return `json_extract(doc, '$."${field(name)}"')`
}
function filtered(space: Space, args: AnyObject, model?: Definition) {
  const clauses = ['app=?', 'scope=?', 'name=?'],
    values: SQLInputValue[] = [...space]
  for (const cond of args.where || []) {
    const k = field(cond.field),
      v = scalar(cond.value)
    if (cond.op === 'contains' || cond.op === 'prefix') {
      clauses.push('instr(lower(' + path(k) + '),lower(?))' + (cond.op === 'prefix' ? '=1' : '>0'))
      values.push(v)
    } else {
      const symbol: Record<string, string> = {
        '=': 'IS',
        '!=': 'IS NOT',
        '<': '<',
        '<=': '<=',
        '>': '>',
        '>=': '>=',
      }
      const op = symbol[cond.op]
      if (!op) stop('INVALID')
      if (model?.indexes?.includes(k) && v !== null && op !== 'IS NOT') {
        clauses.push('seq IN(SELECT seq FROM lab_keys WHERE field=? AND val ' + op + ' ?)')
        values.push(k, v)
      } else {
        clauses.push(path(k) + ' ' + op + ' ?')
        values.push(v)
      }
    }
  }
  return { where: clauses.join(' AND '), values }
}
function normalized(vector: number[]) {
  const len = Math.sqrt(vector.reduce((s, n) => s + n * n, 0))
  if (!len || !Number.isFinite(len)) stop('INVALID', 'Choose a non-zero finite vector.')
  return vector.map((n) => n / len)
}
export function dataAdapter({ db: registry, hooks }: Environment): Adapter {
  const db = registry.db
  function run(r: Request) {
    const { input, scope, manifest, contract, caller } = r,
      app = caller.appId,
      area: Owner = [app, scope],
      op = contract.id
    const change = (name: string) => hooks.storage(app, scope, 'collection:' + name)
    if (op.startsWith('cache.')) {
      db.prepare('DELETE FROM lab_cache WHERE expiry<=?').run(Date.now())
      const key = [...area, input.key]
      if (op === 'cache.get') {
        const found = db
          .prepare('SELECT doc FROM lab_cache WHERE app=? AND scope=? AND key=?')
          .get(...key)
        return found ? JSON.parse(String(found.doc)) : null
      }
      if (op === 'cache.remove')
        db.prepare('DELETE FROM lab_cache WHERE app=? AND scope=? AND key=?').run(...key)
      else
        registry.atomic(() => {
          db.prepare('INSERT OR REPLACE INTO lab_cache VALUES(?,?,?,?,?)').run(
            ...key,
            Date.now() + input.seconds * 1000,
            safeJSON(input.value, 500000),
          )
          const row = db
            .prepare('SELECT count(*) n,sum(length(doc)) bytes FROM lab_cache WHERE app=? AND scope=?')
            .get(...area)!
          if (Number(row.n) > 500 || Number(row.bytes) > 12000000)
            stop('LIMIT', 'This app’s cache is full.')
        })
      return null
    }
    if (['data.backup', 'data.backups', 'data.recover'].includes(op)) {
      if (scope !== 'installed') {
        if (op === 'data.backups') return []
        stop('UNAVAILABLE', 'Data recovery is available in installed apps.')
      }
      if (op === 'data.backups')
        return registry
          .all('version', app)
          .filter((v) => v.data)
          .map((v) => ({ id: v.id, name: v.label, at: v.at, version: v.schema }))
          .slice(0, 1000)
      if (op === 'data.backup') return registry.saveData(app, input.name)
      registry.recoverData(app, input.id)
      r.host.reconcileSharing(app)
      hooks.storage(app, scope, '*')
      hooks.accessChanged?.()
      hooks.changed()
      return null
    }
    const get = (name: string): Space => [...area, field(name)]
    function model(key: Space) {
      const proposed = manifest.collections?.[key[2]],
        existing = definition(db, key)
      if (existing && proposed) verify(proposed, existing)
      return (
        existing ||
        configure(
          db,
          key,
          proposed || { version: 1, schema: { type: 'object', additionalProperties: true } },
        )
      )
    }
    if (op === 'data.transaction' || op === 'data.import') {
      const changes: AnyObject[] =
        input.changes ||
        input.rows.map((v: AnyObject) => ({ ...v, op: 'insert', collection: input.collection }))
      const changed = new Set<string>()
      const result = registry.atomic(() => {
        const list = changes.map((c) => {
          const key = get(c.collection),
            def = model(key)
          const id = c.id || (c.op === 'insert' ? randomUUID() : undefined)
          if (!id) stop('INVALID', 'Specify a record ID.')
          const current = db
            .prepare('SELECT rev,doc FROM lab_rows WHERE app=? AND scope=? AND name=? AND id=?')
            .get(...key, id)
          const revision = Number(current?.rev || 0) + 1
          if (
            (c.revision !== undefined && c.revision !== revision - 1) ||
            (current && c.op === 'insert')
          )
            stop('CONFLICT')
          if (!current && ['patch', 'delete'].includes(c.op)) stop('NOT_FOUND')
          if (c.op === 'delete')
            db.prepare('DELETE FROM lab_rows WHERE app=? AND scope=? AND name=? AND id=?').run(
              ...key,
              id,
            )
          else {
            if (!c.value) stop('INVALID', 'Supply a record.')
            const doc = c.op === 'patch' ? { ...JSON.parse(String(current!.doc)), ...c.value } : c.value
            writeRecord(db, key, id, revision, doc, def)
          }
          changed.add(key[2])
          return { id, revision }
        })
        checkSize(db, area)
        return list
      })
      changed.forEach(change)
      return op === 'data.import' ? result.length : result
    }
    const key = get(input.collection)
    if (op === 'data.define') {
      const proposed = input as Definition,
        existing = definition(db, key)
      if (existing) verify(proposed, existing)
      if (manifest.collections?.[key[2]]) verify(proposed, manifest.collections[key[2]])
      if (!existing) configure(db, key, proposed)
      return null
    }
    if (op === 'data.migrate') {
      const original = definition(db, key)
      if (original?.version !== input.from || input.version <= input.from) stop('VERSION')
      if (manifest.collections?.[key[2]]) verify(input as Definition, manifest.collections[key[2]])
      const n = registry.atomic(() => {
        if (scope === 'installed') registry.saveData(app, 'Before ' + key[2] + ' migration')
        const next = configure(db, key, input as Definition)
        const all = db
          .prepare('SELECT id,rev,doc FROM lab_rows WHERE app=? AND scope=? AND name=?')
          .all(...key)
        for (const row of all) {
          const doc = JSON.parse(String(row.doc))
          for (const [old, to] of Object.entries(input.rename || {})) {
            const dest = field(to)
            if (!Object.hasOwn(doc, field(old))) continue
            if (Object.hasOwn(doc, dest)) stop('CONFLICT', 'A renamed field already exists.')
            doc[dest] = doc[old]
            delete doc[old]
          }
          for (const k of input.drop || []) delete doc[field(k)]
          writeRecord(db, key, String(row.id), Number(row.rev) + 1, { ...input.defaults, ...doc }, next)
        }
        checkSize(db, area)
        return all.length
      })
      change(key[2])
      return n
    }
    const def = model(key)
    if (op === 'search.text') {
      const words = String(input.query)
        .match(/[\p{L}\p{N}]+/gu)
        ?.slice(0, 16)
      if (!words) return []
      // Drive the join from matching rowids. A rows-first plan re-scans the entire
      // posting list for each record. Count hit markers in bytes so embedded NULs
      // are harmless and another app’s corpus cannot influence the rank or score.
      return db
        .prepare(
          `SELECT r.id, substr(snippet(lab_terms,0,'','',' … ',25),1,1000) AS snippet,
             length(CAST(highlight(lab_terms,0,'+','') AS BLOB)) - length(CAST(body AS BLOB)) AS score
           FROM lab_terms CROSS JOIN lab_rows r ON r.seq=lab_terms.rowid
           WHERE lab_terms MATCH ? AND r.app=? AND r.scope=? AND r.name=?
           ORDER BY score DESC, r.seq LIMIT ?`,
        )
        .all(words.map((w) => '"' + w + '"').join(' AND '), ...key, input.limit || 20)
    }
    if (op === 'search.index') {
      registry.atomic(() => {
        if (
          !db
            .prepare('UPDATE lab_rows SET vec=?,space=? WHERE app=? AND scope=? AND name=? AND id=?')
            .run(JSON.stringify(normalized(input.vector)), input.space, ...key, input.id).changes
        )
          stop('NOT_FOUND')
        checkSize(db, area)
      })
      return null
    }
    if (op === 'search.semantic') {
      const vector = normalized(input.vector)
      const results: Array<{ id: string; score: number }> = []
      for (const row of db
        .prepare('SELECT id,vec FROM lab_rows WHERE app=? AND scope=? AND name=? AND space=? LIMIT 5001')
        .iterate(...key, input.space)) {
        if (results.length >= 5000) stop('LIMIT', 'Split your index into smaller collections.')
        const v: number[] = JSON.parse(String(row.vec))
        if (v.length !== vector.length) stop('INVALID', 'Embedding dimensions do not match.')
        results.push({ id: String(row.id), score: v.reduce((s, x, i) => s + x * vector[i], 0) })
      }
      return results.sort((a, b) => b.score - a.score).slice(0, input.limit || 10)
    }
    const { where, values } = filtered(key, input, def)
    if (op === 'data.aggregate') {
      const group = input.groupBy ? path(input.groupBy) : 'NULL'
      const fn: Record<string, string> = {
        count: 'COUNT',
        sum: 'SUM',
        mean: 'AVG',
        max: 'MAX',
        min: 'MIN',
      }
      const expression = input.operation === 'count' ? '*' : path(input.field)
      const arg =
        expression === '*'
          ? '*'
          : `CASE WHEN typeof(${expression}) IN ('integer','real') THEN ${expression} END`
      const sql = `SELECT ${group} AS "group",${fn[input.operation]}(${arg}) AS value FROM lab_rows WHERE ${where} ${input.groupBy ? 'GROUP BY 1 ORDER BY 1' : ''} LIMIT 1001`
      const rows = db.prepare(sql).all(...values)
      if (rows.length > 1000) stop('LIMIT', 'Narrow the groups with a filter.')
      return rows
    }
    const total = Number(db.prepare('SELECT count(*) n FROM lab_rows WHERE ' + where).get(...values)!.n)
    const order = input.orderBy ? path(input.orderBy) + (input.descending ? ' DESC,' : ' ASC,') : ''
    const offset = input.offset || 0,
      limit = input.limit || 100
    const rows = []
    let size = 0
    for (const entry of db
      .prepare(
        'SELECT id,rev,doc FROM lab_rows WHERE ' + where + ' ORDER BY ' + order + 'seq LIMIT ? OFFSET ?',
      )
      .iterate(...values, limit, offset)) {
      size += String(entry.doc).length
      if (size > 3500000) break
      rows.push({ id: entry.id, value: JSON.parse(String(entry.doc)), revision: entry.rev })
    }
    const next = offset + rows.length
    return { rows, next: next < total ? next : undefined, total }
  }
  return {
    name: 'SQLite',
    ids: dataContracts.map((d) => d.id),
    execute: run,
    plan: ({ contract, input }) =>
      contract.id === 'data.recover'
        ? {
            once: true,
            noYolo: true,
            detail:
              'Replace saved data with this checkpoint? Lab keeps a backup and withdraws shared views. Review access before publishing again.',
            resource: input.id,
          }
        : contract.id === 'data.migrate'
          ? {
              once: true,
              noYolo: true,
              label: input.collection,
              detail:
                'Back up and migrate from version ' +
                input.from +
                ' to ' +
                input.version +
                '. Drop fields: ' +
                (input.drop || []).join(', '),
            }
          : {},
  }
}
