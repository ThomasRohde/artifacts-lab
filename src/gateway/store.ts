import type { DatabaseSync, StatementSync, SQLInputValue } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { safeJSON, validate } from '../contracts/schema'
import { inputOf, outputOf, type Capability, type Surface } from '../contracts/surface'
import { z } from 'zod'
import { ChartCache, projection } from './rollup'

export class GatewayError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
export function fail(code: string, message: string): never {
  throw new GatewayError(code, message)
}
export function failure(e: unknown) {
  return e instanceof GatewayError
    ? { code: e.code, message: e.message }
    : { code: 'INVALID', message: 'Check the request and its declared schema.' }
}
const tag = z.string().regex(/^[A-Za-z0-9._:-]{1,100}$/)
export const meta = z
  .object({
    id: tag.optional(),
    correlation: tag.optional(),
    cause: tag.optional(),
    at: z.number().int().min(0).max(8640000000000000).optional(),
  })
  .strict()
export type Meta = z.infer<typeof meta>
export type Authority = { id: string; repository?: string; hook?: boolean }
// Stable request identity is independent of property order and enriched fields.
// Native hooks can be launched twice for the same tool. Their observation
// clocks need not agree, but operation, source, phase and payload must agree.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    )
  return value
}
export type Service = {
  id: string
  name: string
  spec: Surface
  fingerprint: string
  retainedAfter?: number
}
export const fingerprint = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
const select = `count(*) AS count,min(at) AS first,max(at) AS last,count(DISTINCT repo) AS repositories,count(DISTINCT session) AS sessions,
count(*) FILTER(WHERE outcome='success') AS success,count(*) FILTER(WHERE outcome='failure') AS failure,
count(duration) AS measured,round(avg(duration),2) AS averageMs,max(duration) AS maxMs,
count(*) FILTER(WHERE tool IS NOT NULL AND (phase='PostToolUse' OR phase IS NULL)) AS tools`
const measurements = `,count(*) FILTER(WHERE phase='PostToolUse' AND tool='Shell') AS commands,
count(*) FILTER(WHERE phase='PostToolUse' AND tool='Patch' AND outcome='success') AS patches,
count(*) FILTER(WHERE phase='PostToolUse' AND tool='MCP') AS mcp,
sum(json_extract(payload,'$.files')) FILTER(WHERE phase='PostToolUse' AND outcome='success') AS files,
sum(json_extract(payload,'$.tests')) AS tests,sum(json_extract(payload,'$.failedTests')) AS failedTests,
sum(json_extract(payload,'$.tokens')) AS tokens,
min(at) FILTER(WHERE phase='SessionStart') AS opened,max(at) FILTER(WHERE phase='SessionEnd') AS ended,
max(at) FILTER(WHERE phase IN ('Stop','Interrupt')) AS stopped,
CASE WHEN min(repo)=max(repo) THEN min(repo) END AS repository,
CASE WHEN min(agent)=max(agent) THEN min(agent) END AS agent`
const flat = (x: unknown, n = 100) => (typeof x === 'string' && x.length <= n ? x : null)
const matches = (data: Record<string, unknown>, rules?: Capability['where']) =>
  !rules || rules.every((x) => data[x.field] === x.equals)
export function row(r: any) {
  return {
    sequence: r.seq,
    id: r.id,
    at: r.at,
    receivedAt: r.received,
    source: r.client,
    app: r.app,
    name: r.name,
    version: r.version,
    repository: r.repo,
    session: r.session,
    correlation: r.correlation,
    cause: r.cause,
    data: JSON.parse(r.payload),
  }
}
// Statements are bounded, shared by a profile and use bound values. The only SQL
// fragments selected by an app are validated fields and fixed comparisons below.
export class EventStore {
  private cache = new ChartCache()
  private epochs = new Map<string, number>()
  epoch(app: string) {
    return this.epochs.get(app) || 0
  }
  private statements = new Map<string, StatementSync>()
  constructor(
    readonly db: DatabaseSync,
    private analytics = false,
  ) {
    if (analytics) return
    db.exec(`CREATE TABLE IF NOT EXISTS gw_events(
 seq INTEGER PRIMARY KEY AUTOINCREMENT,app TEXT NOT NULL,name TEXT NOT NULL,version INTEGER NOT NULL, contract TEXT NOT NULL,
 client TEXT NOT NULL,id TEXT NOT NULL,at INTEGER NOT NULL,received INTEGER NOT NULL,
 repo TEXT,session TEXT,correlation TEXT NOT NULL,cause TEXT,slot TEXT,
 tool TEXT,phase TEXT,category TEXT,agent TEXT,outcome TEXT,duration INTEGER,
 payload TEXT NOT NULL,bytes INTEGER NOT NULL,request TEXT,UNIQUE(app,name,version,client,id));
 CREATE INDEX IF NOT EXISTS gw_order ON gw_events(app,seq);
 CREATE INDEX IF NOT EXISTS gw_repository ON gw_events(app,repo) WHERE repo IS NOT NULL;
 CREATE TABLE IF NOT EXISTS gw_repository_names(app TEXT NOT NULL,repo TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(app,repo));
 CREATE TRIGGER IF NOT EXISTS gw_forget_repository AFTER DELETE ON gw_events
 WHEN OLD.repo IS NOT NULL AND EXISTS (SELECT 1 FROM gw_repository_names WHERE app=OLD.app AND repo=OLD.repo)
 BEGIN
 DELETE FROM gw_repository_names WHERE app=OLD.app AND repo=OLD.repo
 AND NOT EXISTS (SELECT 1 FROM gw_events WHERE app=OLD.app AND repo=OLD.repo);
 END;
 CREATE INDEX IF NOT EXISTS gw_stream ON gw_events(app,name,version,seq DESC);
 CREATE INDEX IF NOT EXISTS gw_retain ON gw_events(app,received);
 CREATE INDEX IF NOT EXISTS gw_operation ON gw_events(app,client,correlation,phase);
 CREATE INDEX IF NOT EXISTS gw_slot ON gw_events(app,name,slot) WHERE slot IS NOT NULL;
 CREATE TABLE IF NOT EXISTS gw_totals(app TEXT PRIMARY KEY,rows INTEGER NOT NULL,bytes INTEGER NOT NULL,floor INTEGER NOT NULL DEFAULT 0);
 CREATE TRIGGER IF NOT EXISTS gw_added AFTER INSERT ON gw_events BEGIN
 INSERT INTO gw_totals(app,rows,bytes) VALUES(NEW.app,1,NEW.bytes) ON CONFLICT(app) DO UPDATE SET rows=rows+1,bytes=bytes+NEW.bytes; END;
 CREATE TRIGGER IF NOT EXISTS gw_removed AFTER DELETE ON gw_events BEGIN
 UPDATE gw_totals SET rows=rows-1,bytes=bytes-OLD.bytes,floor=max(floor,OLD.seq) WHERE app=OLD.app; END;
 CREATE TABLE IF NOT EXISTS gw_state(id TEXT PRIMARY KEY,json TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS gw_receipts(app TEXT,name TEXT,client TEXT,id TEXT,received INTEGER,digest TEXT,seq INTEGER,PRIMARY KEY(app,name,client,id));
 CREATE TABLE IF NOT EXISTS gw_thresholds(app TEXT,rule TEXT,n INTEGER,PRIMARY KEY(app,rule));
 CREATE INDEX IF NOT EXISTS gw_time ON gw_events(app,name,at);
 CREATE INDEX IF NOT EXISTS gw_expiry ON gw_receipts(app,received);
 CREATE INDEX IF NOT EXISTS gw_receipt_seq ON gw_receipts(app,seq);`)
    if (
      !db
        .prepare('PRAGMA table_info(gw_events)')
        .all()
        .some((v) => v.name === 'request')
    )
      db.exec('ALTER TABLE gw_events ADD COLUMN request TEXT')
  }
  stmt(sql: string) {
    let s = this.statements.get(sql)
    if (!s) {
      if (this.statements.size >= 180) this.statements.delete(this.statements.keys().next().value!)
      s = this.db.prepare(sql)
      this.statements.set(sql, s)
    }
    return s
  }
  get<T>(key: string, fallback: T): T {
    const item = this.stmt('SELECT json FROM gw_state WHERE id=?').get(key)
    return item ? JSON.parse(String(item.json)) : fallback
  }
  set(key: string, value: unknown) {
    if (value === undefined) this.stmt('DELETE FROM gw_state WHERE id=?').run(key)
    else
      this.stmt('INSERT OR REPLACE INTO gw_state(id,json) VALUES(?,?)').run(key, JSON.stringify(value))
  }
  atomic<T>(fn: () => T) {
    if (this.db.isTransaction) return fn()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      this.db.exec('COMMIT')
      return r
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  size(app: string) {
    const t = this.stmt('SELECT * FROM gw_totals WHERE app=?').get(app)
    return { rows: Number(t?.rows || 0), bytes: Number(t?.bytes || 0), floor: Number(t?.floor || 0) }
  }
  active(s: Service, days: number) {
    const cutoff = Date.now() - days * 86400000
    const first = this.stmt('SELECT received FROM gw_events WHERE app=? ORDER BY received LIMIT 1').get(
      s.id,
    )
    return first && Number(first.received) < cutoff ? { ...s, retainedAfter: cutoff } : s
  }
  trim(
    app: string,
    limit: number,
    days: number,
    now = Date.now(),
    expiry = true,
    chunk = Number.MAX_SAFE_INTEGER,
  ): boolean {
    let more = false
    if (expiry) {
      const cutoff = now - days * 86400000
      const removed = this.stmt(
        'DELETE FROM gw_events WHERE seq IN (SELECT seq FROM gw_events WHERE app=? AND received<? ORDER BY received LIMIT ?)',
      ).run(app, cutoff, chunk)
      const receipts = this.stmt(
        'DELETE FROM gw_receipts WHERE rowid IN (SELECT rowid FROM gw_receipts WHERE app=? AND received<? ORDER BY received LIMIT ?)',
      ).run(app, cutoff, chunk)
      more = Number(removed.changes) === chunk || Number(receipts.changes) === chunk
    }
    const size = this.size(app)
    if (size.rows > limit || size.bytes > 128 * 1024 * 1024) {
      const n = Math.max(
        size.rows - limit,
        size.bytes > 128 * 1024 * 1024 ? Math.min(size.rows, Math.ceil(size.rows / 32)) : 0,
      )
      this.stmt(
        'DELETE FROM gw_events WHERE seq IN(SELECT seq FROM gw_events WHERE app=? ORDER BY seq LIMIT ?)',
      ).run(app, n)
      if (this.size(app).bytes > 128 * 1024 * 1024) this.trim(app, limit, days, now, false)
    }
    return more
  }
  rememberRepository(app: string, repository: string, name: string) {
    this.stmt(
      'INSERT OR REPLACE INTO gw_repository_names(app,repo,name) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM gw_events WHERE app=? AND repo=?)',
    ).run(app, repository, name, app, repository)
  }
  repositoryNames(app: string): Record<string, string> {
    return Object.fromEntries(
      this.stmt('SELECT repo,name FROM gw_repository_names WHERE app=?')
        .all(app)
        .map((row) => [String(row.repo), String(row.name)]),
    )
  }
  clear(
    app: string,
    filter: { repository?: string; session?: string; before?: number; sequence?: number } = {},
  ) {
    this.epochs.set(app, this.epoch(app) + 1)
    const args: SQLInputValue[] = [app],
      terms = ['app=?']
    for (const [k, v] of Object.entries(filter)) {
      const key = (
        { repository: 'repo=?', session: 'session=?', before: 'at<?', sequence: 'seq=?' } as Record<
          string,
          string
        >
      )[k]
      if (!key) fail('INVALID', 'Unknown deletion filter.')
      terms.push(key)
      args.push(v)
    }
    return this.atomic(() => {
      if (!Object.keys(filter).length) {
        this.stmt('DELETE FROM gw_receipts WHERE app=?').run(app)
        this.stmt('DELETE FROM gw_thresholds WHERE app=?').run(app)
      }
      return Number(this.stmt('DELETE FROM gw_events WHERE ' + terms.join(' AND ')).run(...args).changes)
    })
  }
  private add(
    s: Service,
    c: Capability,
    a: Authority,
    data: any,
    m: Meta,
    now: number,
    slot: string | null,
    digest?: string,
  ) {
    const payload = safeJSON(data, 32768)
    const result = this.stmt(
      `INSERT INTO gw_events(app,name,version,contract,client,id,at,received,repo,session,correlation,cause,slot,tool,phase,category,agent,outcome,duration,payload,bytes,request)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      s.id,
      c.name,
      c.version,
      fingerprint(inputOf(c)),
      a.id,
      m.id!,
      m.at ?? now,
      now,
      a.repository || null,
      flat(data.session, 64),
      m.correlation!,
      m.cause || null,
      slot,
      flat(data.tool),
      flat(data.phase),
      flat(data.category),
      flat(data.agent),
      flat(data.outcome),
      Number.isSafeInteger(data.durationMs) && data.durationMs >= 0 ? data.durationMs : null,
      payload,
      Buffer.byteLength(payload) + 320,
      digest ?? null,
    )
    return Number(result.lastInsertRowid)
  }
  write(s: Service, c: Capability, a: Authority, raw: unknown, metadata: Meta = {}) {
    const m = meta.parse(metadata),
      now = Date.now()
    const id = m.id || randomUUID()
    m.id = id
    if (m.at !== undefined && m.at > now + 300000)
      fail('INVALID', 'Use an event time no more than five minutes ahead.')
    const input = JSON.parse(safeJSON(raw, 32768))
    validate(inputOf(c), input)
    m.correlation = m.correlation || (c.preset && flat(input.operation)) || id
    const digest = fingerprint([
      c.version,
      canonical(input),
      a.hook ? null : m.at,
      m.correlation,
      m.cause,
      a.repository,
      fingerprint(inputOf(c)),
    ])
    const previous =
      c.handler === 'upsert'
        ? this.stmt(
            'SELECT seq,received,digest FROM gw_receipts WHERE app=? AND name=? AND client=? AND id=?',
          ).get(s.id, c.name, a.id, id)
        : this.stmt(
            'SELECT seq,received,request AS digest FROM gw_events WHERE app=? AND name=? AND version=? AND client=? AND id=?',
          ).get(s.id, c.name, c.version, a.id, id)
    if (previous) {
      if (previous.digest !== digest) fail('CONFLICT', 'Use a fresh event ID for different data.')
      return {
        id,
        sequence: Number(previous.seq),
        receivedAt: Number(previous.received),
        duplicate: true,
      }
    }
    if (
      c.preset &&
      input.phase === 'PostToolUse' &&
      input.operation &&
      !Object.hasOwn(input, 'durationMs')
    ) {
      const begin = this.stmt(
        "SELECT at FROM gw_events WHERE app=? AND client=? AND correlation=? AND phase='PreToolUse' AND session IS ? AND name=? AND version=? AND contract=? AND repo IS ? ORDER BY seq DESC LIMIT 1",
      ).get(
        s.id,
        a.id,
        m.correlation!,
        flat(input.session, 64),
        c.name,
        c.version,
        fingerprint(inputOf(c)),
        a.repository || null,
      )
      const diff = (m.at ?? now) - Number(begin?.at)
      if (diff >= 0 && diff <= 86400000) input.durationMs = diff
    }
    let slot = null
    if (c.handler === 'upsert') {
      slot = flat(input[c.key!], 200)
      if (!slot) fail('INVALID', 'This action needs a non-empty key of up to 200 characters.')
      this.stmt(
        'DELETE FROM gw_events WHERE app=? AND name=? AND slot=? AND version=? AND contract=? AND repo IS ?',
      ).run(s.id, c.name, slot, c.version, fingerprint(inputOf(c)), a.repository || null)
    }
    const sequence = this.add(s, c, a, input, m, now, slot, digest)
    // Asynchronous hooks may be delivered in reverse order. Only pair matching
    // observations in the same service, registration, session and contract.
    if (c.preset && input.phase === 'PreToolUse' && input.operation) {
      const late = this.stmt(
        "SELECT seq,at FROM gw_events WHERE app=? AND client=? AND correlation=? AND phase='PostToolUse' AND session IS ? AND name=? AND version=? AND contract=? AND repo IS ? AND duration IS NULL ORDER BY seq DESC LIMIT 1",
      ).get(
        s.id,
        a.id,
        m.correlation!,
        flat(input.session, 64),
        c.name,
        c.version,
        fingerprint(inputOf(c)),
        a.repository || null,
      )
      const ms = Number(late?.at) - (m.at ?? now)
      if (late && ms >= 0 && ms <= 86400000)
        this.stmt(
          "UPDATE gw_events SET duration=?, payload=json_set(payload,'$.durationMs',?) WHERE seq=?",
        ).run(ms, ms, late.seq)
    }
    if (slot) {
      this.stmt('INSERT INTO gw_receipts VALUES(?,?,?,?,?,?,?)').run(
        s.id,
        c.name,
        a.id,
        id,
        now,
        digest,
        sequence,
      )
      this.stmt(
        'DELETE FROM gw_receipts WHERE app=? AND seq<(SELECT seq FROM gw_receipts WHERE app=? ORDER BY seq DESC LIMIT 1 OFFSET 9999)',
      ).run(s.id, s.id)
    }
    for (const rule of c.notify || []) {
      if (!matches(input, rule.when)) continue
      if (rule.threshold) {
        const key = fingerprint([c.name, c.version, rule, a.repository || ''])
        const n = Number(
          this.stmt(
            'INSERT INTO gw_thresholds VALUES(?,?,1) ON CONFLICT(app,rule) DO UPDATE SET n=n+1 RETURNING n',
          ).get(s.id, key)?.n,
        )
        if (n === 1)
          this.stmt(
            'DELETE FROM gw_thresholds WHERE app=? AND rowid<(SELECT rowid FROM gw_thresholds WHERE app=? ORDER BY rowid DESC LIMIT 1 OFFSET 31999)',
          ).run(s.id, s.id)
        if (n % rule.threshold !== 0) continue
      }
      const target = s.spec.capabilities.find((x) => x.name === rule.topic)!
      this.add(
        s,
        target,
        { id: s.id, repository: a.repository },
        { source: c.name, sequence },
        { id: randomUUID(), at: m.at, correlation: m.correlation, cause: id },
        now,
        null,
      )
    }
    return { id, sequence, receivedAt: now, duplicate: false }
  }
  read(s: Service, c: Capability, input: Record<string, any>, scope?: string) {
    const source = s.spec.capabilities.find((k) => k.name === c.source)!
    const args: SQLInputValue[] = [s.id, source.name, source.version, fingerprint(inputOf(source))]
    const terms = ['app=?', 'name=?', 'version=?', 'contract=?']
    function where(test: string, v: SQLInputValue) {
      terms.push(test)
      args.push(v)
    }
    if (s.retainedAfter) where('received>=?', s.retainedAfter)
    if (scope) where('repo=?', scope)
    for (const [k, op] of Object.entries({
      repository: 'repo=?',
      from: 'at>=?',
      to: 'at<?',
      session: 'session=?',
      agent: 'agent=?',
      tool: 'tool=?',
      category: 'category=?',
      phase: 'phase=?',
      outcome: 'outcome=?',
      minDuration: 'duration>=?',
      before: 'seq<?',
      after: 'seq>?',
    }))
      if (input[k] !== undefined) where(op, input[k])
    for (const p of c.findBy || []) {
      const value = input[p.parameter]
      args.push('$.' + p.field)
      where('json_extract(payload,?)=?', typeof value === 'boolean' ? Number(value) : value)
    }
    if (input.search) where('instr(lower(payload),lower(?))>0', input.search)
    const postOnly =
      c.handler === 'groups' &&
      ['tool', 'category'].includes(c.groupBy || '') &&
      c.where?.length === 1 &&
      c.where[0].field === 'phase' &&
      c.where[0].equals === 'PostToolUse'
    // Only these two fixed groups have a projection for completed tools.
    // All scope predicates remain in the SQL and cache key. Any other WHERE
    // clause must run through the general filtered SQL path.
    if (this.analytics && source.preset && (!c.where || postOnly)) {
      const stamp = this.stmt(
        'SELECT rows,floor,(SELECT max(seq) FROM gw_events WHERE app=?) AS head FROM gw_totals WHERE app=?',
      ).get(s.id, s.id)
      const base = input.from || 0,
        width = input.bucketMs || 3600000
      const key = fingerprint([terms, args, stamp, s.fingerprint, base, width])
      const out = this.cache.lookup(
        key,
        c,
        input.limit || 100,
        this.stmt(projection + ' FROM gw_events WHERE ' + terms.join(' AND ')),
        args,
        base,
        width,
      )
      if (out) {
        validate(outputOf(c, s.spec), out)
        return out
      }
    }
    for (const item of c.where || []) {
      args.push('$.' + item.field)
      where(
        'json_extract(payload,?)=?',
        typeof item.equals === 'boolean' ? Number(item.equals) : item.equals,
      )
    }
    const clause = ' FROM gw_events WHERE ' + terms.join(' AND ')
    const metrics = select + (source.preset ? measurements : '')
    const limit = input.limit || 100
    let out: unknown

    if (c.handler === 'distribution') {
      out = this.stmt(
        'WITH ranked AS (SELECT duration,row_number() OVER (ORDER BY duration) AS i,count(*) OVER () AS n' +
          clause +
          ' AND duration IS NOT NULL) SELECT count(*) AS measured,max(duration) FILTER(WHERE i=(n+1)/2) AS p50,max(duration) FILTER(WHERE i=(95*n+99)/100) AS p95,max(duration) FILTER(WHERE i=(99*n+99)/100) AS p99 FROM ranked',
      ).get(...args)
    } else if (c.handler === 'groups') {
      const fields: Record<string, string> = {
        repository: 'repo',
        session: 'session',
        day: "strftime('%Y-%m-%d',at/1000,'unixepoch','localtime')",
        hour: "strftime('%Y-%m-%d %H',at/1000,'unixepoch','localtime')",
        tool: 'tool',
        agent: 'agent',
        outcome: 'outcome',
        phase: 'phase',
        category: 'category',
      }
      const group = c.groupBy!
      const expr =
        group === 'interval'
          ? 'CAST((at-?)/? AS INTEGER)'
          : Object.hasOwn(fields, group)
            ? fields[group]
            : 'json_extract(payload,?)'
      if (group === 'interval') args.unshift(input.from || 0, input.bucketMs || 3600000)
      else if (expr.includes('?')) args.unshift('$.' + group)
      const records = this.stmt(
        'SELECT substr(cast(' +
          expr +
          ' as text),1,512) AS segment,' +
          metrics +
          clause +
          ' GROUP BY segment HAVING segment IS NOT NULL ORDER BY count DESC,last DESC,segment DESC LIMIT ?',
      ).all(...args, limit)
      out = { groups: records.map(({ segment, ...rest }) => ({ key: segment, ...rest })) }
    } else if (c.handler === 'summary' || c.handler === 'report') {
      const stats = this.stmt('SELECT ' + metrics + clause).get(...args)
      out = c.handler === 'report' ? { ...stats, id: randomUUID(), generatedAt: Date.now() } : stats
    } else {
      const n = c.handler === 'latest' ? 1 : limit
      const rows = this.stmt('SELECT *' + clause + ' ORDER BY seq DESC LIMIT ?').iterate(...args, n + 1)
      const items: ReturnType<typeof row>[] = []
      let bytes = 0,
        next: number | null = null
      for (const item of rows) {
        bytes += Number(item.bytes)
        if (items.length === n || bytes > 640000) {
          next = items.at(-1)?.sequence ?? null
          break
        }
        items.push(row(item))
      }
      out = { items, next }
    }
    const result = JSON.parse(JSON.stringify(out))
    validate(outputOf(c, s.spec), result)
    return result
  }
  since(s: Service, c: Capability, cursor: number, repo?: string, limit = 100) {
    const rows = this.stmt(
      'SELECT * FROM gw_events WHERE app=? AND name=? AND version=? AND contract=? AND seq>? AND received>=?' +
        (repo ? ' AND repo=?' : '') +
        ' ORDER BY seq LIMIT ?',
    ).iterate(
      s.id,
      c.name,
      c.version,
      fingerprint(inputOf(c)),
      cursor,
      s.retainedAfter || 0,
      ...(repo ? [repo] : []),
      limit,
    )
    const items: ReturnType<typeof row>[] = []
    let bytes = 0
    for (const item of rows) {
      bytes += Number(item.bytes)
      if (bytes > 640000) break
      items.push(row(item))
    }
    return {
      items,
      cursor: items.at(-1)?.sequence || cursor,
      gap: cursor > 0 && cursor < this.size(s.id).floor,
    }
  }
}
