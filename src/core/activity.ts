import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { z } from 'zod'
import { opaque } from './meter'
import { reportReasons } from '../shared/activity'
import type { Activity, Approval } from '../shared/types'
import {
  activityTypes,
  outcomes,
  type ActivityItem,
  type ActivityQuery,
  type ActivityPage,
  type Issue,
  type ActivityFacts,
} from '../shared/activity'
import { approvalIssue, classify, operationKey } from './classify'

const minute = 60_000
const day = 1440 * minute
const querySchema = z
  .object({
    view: z.enum(['recent', 'background', 'diagnostics']),
    search: z.string().max(120).optional(),
    appId: z.string().max(100).optional(),
    type: z.enum(activityTypes).optional(),
    outcome: z.enum(outcomes).optional(),
    since: z.number().int().optional(),
    until: z.number().int().optional(),
    group: z
      .string()
      .regex(/^ref_[a-f0-9]{32}$/)
      .optional(),
    page: z.number().int().min(0).max(5000).optional(),
  })
  .strict()

// One instance per profile database. The small durable incident table is
// independent of the bounded history. A busy app cannot evict an active error.
// History contains host labels and opaque grouping keys, never request bodies.
export class ActivityLog {
  revision = 0
  private count = 0
  constructor(private sql: DatabaseSync) {
    sql.exec(`
      CREATE TABLE IF NOT EXISTS timeline(
        id TEXT PRIMARY KEY, app TEXT, at INTEGER NOT NULL, op TEXT NOT NULL, cluster TEXT,
        stream TEXT NOT NULL, type TEXT NOT NULL, outcome TEXT NOT NULL, audit INTEGER NOT NULL,
        search TEXT NOT NULL, item TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS history_time ON timeline(at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS history_stream ON timeline(stream, at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS history_group ON timeline(cluster, at DESC, id DESC);
      CREATE INDEX IF NOT EXISTS history_app ON timeline(app, at DESC, id DESC);
      CREATE TRIGGER IF NOT EXISTS remove_history AFTER DELETE ON records WHEN OLD.kind='activity'
        BEGIN DELETE FROM timeline WHERE id=OLD.id; END;
      CREATE TABLE IF NOT EXISTS attention(op TEXT PRIMARY KEY, id TEXT UNIQUE, app TEXT, source TEXT,
        flow TEXT, state TEXT NOT NULL, at INTEGER NOT NULL, item TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS attention_state ON attention(state,at DESC);
      CREATE INDEX IF NOT EXISTS attention_app ON attention(app,source,state);
    `)
  }
  // Run once inside a transaction. The old visibility rule used the latest
  // install as a cut-off. Never resurrect failures from a superseded build.
  migrate() {
    if (this.sql.prepare("SELECT 1 FROM settings WHERE id='history-format'").get()) return false
    const projects = new Map(
      this.sql
        .prepare(
          "SELECT id,json_extract(value,'$.installed.at') installed,json_extract(value,'$.archived') archived FROM records WHERE kind='project'",
        )
        .all()
        .map((r) => [r.id, r]),
    )
    let cursor = 0
    const turn = this.sql.prepare(
      "SELECT json_extract(value,'$.sessionId') session FROM records WHERE kind='message' AND id=? AND json_extract(value,'$.appId')=?",
    )
    const batch = this.sql.prepare(
      "SELECT rowid, value FROM records WHERE kind='activity' AND rowid>? ORDER BY rowid LIMIT 500",
    )
    for (;;) {
      const rows = batch.all(cursor)
      if (!rows.length) break
      for (const row of rows) {
        cursor = Number(row.rowid)
        const x = JSON.parse(String(row.value)) as Activity,
          p = projects.get(x.appId || '')
        // Recover a known Studio session without treating arbitrary log text
        // as a correlation key. The original conversation remains untouched.
        if (x.turn && x.appId && !x.facts) {
          const message = turn.get(x.turn, x.appId)
          if (message)
            x.facts = {
              source: 'studio',
              scope: opaque(message.session || x.appId),
              stopped: x.detail === 'Cancelled',
            }
        }
        this.record(x, !x.appId || (!!p && !p.archived && x.at >= Number(p.installed || 0)), true)
      }
    }
    this.sql.exec("INSERT INTO settings VALUES('history-format','1')")
    return true
  }
  record(event: Activity, current = true, migrating = false) {
    const { item, op, source, stream, group, security, passive, problem } = classify(event)
    const { id, appId, at, title, type, outcome, capability, code, preview, flow, run } = item
    this.sql
      .prepare('INSERT OR REPLACE INTO timeline VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(
        id,
        appId || null,
        at,
        op,
        group || null,
        stream,
        type,
        outcome,
        +security,
        [title, type, outcome, capability, code, preview ? 'Preview' : ''].join(' ').toLowerCase(),
        JSON.stringify(item),
      )
    this.revision++
    if (!migrating && ++this.count >= 128) this.prune()
    if (current) {
      if (outcome === 'Successful') {
        this.sql
          .prepare(
            "UPDATE attention SET state='resolved',at=? WHERE op=? AND at<=? AND state!='resolved'",
          )
          .run(at, op, at)
        if (event.facts?.selection) {
          const selected = operationKey(appId, {
            source,
            capability,
            preview,
            flow,
            scope: event.facts.selection,
          })
          this.sql
            .prepare(
              "UPDATE attention SET state='resolved',at=? WHERE op=? AND at<=? AND state!='resolved'",
            )
            .run(at, selected, at)
        }
        if (source === 'install' && appId) this.resolve(appId, ['build', 'app', 'launch', 'report'])
      } else if (problem) {
        const previous = this.sql
          .prepare("SELECT state,item FROM attention WHERE op=? AND state!='resolved'")
          .get(op)
        let old = previous ? (JSON.parse(String(previous.item)) as Issue) : undefined
        if (old && old.at > at) return
        // A periodic reader supplies its own safe next attempt. An isolated
        // miss never pages the user. Consecutive misses can span a restart.
        if (old && previous?.state === 'watching' && (at - old.at > 10 * minute || !passive))
          old = undefined
        if (
          old &&
          previous?.state === 'dismissed' &&
          (old.code !== code || (security && at - old.at > minute))
        )
          old = undefined
        const count = (old?.count || 0) + 1
        const state =
          old && (previous?.state === 'seen' || previous?.state === 'dismissed')
            ? previous.state
            : passive && count < 3 && (!old || previous?.state === 'watching')
              ? 'watching'
              : 'open'
        // A guest can rotate resource IDs. Keep every failure in the journal
        // but collapse excess notices instead of growing the shell payload.
        if (
          state === 'open' &&
          (!old || previous?.state === 'watching') &&
          (source === 'capability' ||
            source === 'studio' ||
            source === 'queue' ||
            source === 'runtime') &&
          this.sql
            .prepare(
              "SELECT 1 FROM attention WHERE app IS ? AND source=? AND state IN ('open','seen') LIMIT 1 OFFSET 47",
            )
            .get(appId ?? null, source)
        ) {
          this.overflow(id, appId, at)
          if (previous?.state === 'watching')
            this.sql.prepare("DELETE FROM attention WHERE op=? AND state='watching'").run(op)
          return
        }
        const issue: Issue = {
          ...problem,
          id: old?.id || id,
          appId,
          at,
          first: old?.first ?? at,
          count,
          seen: state === 'seen',
          type,
          capability,
          code,
          turn: event.turn,
          session: event.facts?.session,
          flow,
          run,
          preview,
        }
        this.sql
          .prepare('INSERT OR REPLACE INTO attention VALUES(?,?,?,?,?,?,?,?)')
          .run(op, issue.id, appId || null, source, flow || null, state, at, JSON.stringify(issue))
      }
    }
  }
  private overflow(id: string, appId: string | undefined, at: number) {
    const summary = classify({
      id,
      appId,
      at,
      kind: 'error',
      title: '',
      detail: '',
      facts: { source: 'overflow' },
    })
    const previous = this.sql
      .prepare("SELECT item FROM attention WHERE op=? AND state IN ('open','seen')")
      .get(summary.op)
    const existing: Issue | undefined = previous ? JSON.parse(String(previous.item)) : undefined
    const issue: Issue = {
      ...summary.problem!,
      id: existing?.id || id,
      appId,
      type: 'Applications',
      seen: false,
      first: existing?.first ?? at,
      at,
      count: (existing?.count || 0) + 1,
    }
    this.sql
      .prepare("INSERT OR REPLACE INTO attention VALUES(?,?,?,'overflow',NULL,'open',?,?)")
      .run(summary.op, issue.id, appId || null, at, JSON.stringify(issue))
  }
  clearReport(appId: string, resource?: string) {
    for (const report of reportReasons)
      if (opaque(report) === resource)
        this.recover(appId, { source: 'report', report, capability: 'app.attention' })
  }
  recover(appId: string | undefined, facts: ActivityFacts, title?: string, before = Date.now()) {
    const key = operationKey(appId, facts, title)
    const result = this.sql
      .prepare("UPDATE attention SET state='resolved',at=? WHERE op=? AND state!='resolved' AND at<=?")
      .run(Date.now(), key, before)
    if (result.changes) this.revision++
    return !!result.changes
  }
  reportActive(appId: string, report: ActivityFacts['report']) {
    const op = operationKey(appId, { source: 'report', report, capability: 'app.attention' })
    return !!this.sql.prepare("SELECT 1 FROM attention WHERE op=? AND state!='resolved'").get(op)
  }
  resolve(appId: string, sources: ActivityFacts['source'][], flow?: string) {
    for (const source of sources)
      this.sql
        .prepare(
          "UPDATE attention SET state='resolved',at=? WHERE app=? AND source=? AND (? IS NULL OR flow=?) AND state!='resolved'",
        )
        .run(Date.now(), appId, source, flow || null, flow || null)
    this.revision++
  }
  forget(appId: string) {
    this.sql.prepare('DELETE FROM attention WHERE app=?').run(appId)
    this.revision++
  }
  change(id: string, state: 'seen' | 'dismissed' | 'open') {
    // Approvals never enter this table. Only their original, validated
    // response path can make them disappear.
    const from = state === 'open' ? "state='dismissed'" : "state IN ('open','seen')"
    if (
      !this.sql
        .prepare('UPDATE attention SET state=? WHERE id=? AND ' + from)
        .run(state, z.string().max(100).parse(id)).changes
    )
      throw Error('This item has already changed. Refresh Activity.')
    this.revision++
  }
  current(approvals: Approval[] = []) {
    const rows = this.sql
      .prepare(
        "SELECT state,item FROM attention WHERE state IN ('open','seen') ORDER BY at DESC,id DESC",
      )
      .all()
    const issues = rows.map((r) => ({
      ...(JSON.parse(String(r.item)) as Issue),
      seen: r.state === 'seen',
    }))
    return [...approvals.map(approvalIssue), ...issues].sort((a, b) => {
      const rank = (x: Issue) =>
        x.severity === 'approval' ? 0 : x.seen ? 3 : x.severity === 'error' ? 1 : 2
      return rank(a) - rank(b) || b.at - a.at
    })
  }
  latest(): Activity[] {
    const rows = this.sql.prepare('SELECT item FROM timeline ORDER BY at DESC,id DESC LIMIT 40').all()
    return rows.map(({ item }) => {
      const x = JSON.parse(String(item)) as ActivityItem
      return {
        id: x.id,
        appId: x.appId,
        at: x.at,
        title: x.title,
        detail: [x.capability, x.code].filter(Boolean).join(' · ') || x.outcome,
        kind:
          x.outcome === 'Running'
            ? 'running'
            : x.outcome === 'Failed'
              ? 'error'
              : x.outcome === 'Successful'
                ? 'done'
                : 'info',
      }
    })
  }
  page(request: ActivityQuery): ActivityPage {
    const q = querySchema.parse(request),
      grouped = q.view === 'background',
      size = q.view === 'diagnostics' ? 20 : q.view === 'recent' ? 10 : 5
    const where: string[] = [],
      params: SQLInputValue[] = []
    function filter(sql: string, ...values: SQLInputValue[]) {
      where.push(sql)
      params.push(...values)
    }
    if (q.view !== 'diagnostics') filter('t.stream=?', q.view)
    if (q.appId) filter('t.app=?', q.appId)
    if (q.since !== undefined) filter('t.at>=?', q.since)
    if (q.until !== undefined) filter('t.at<?', q.until)
    if (q.type) filter('t.type=?', q.type)
    if (q.outcome) filter('t.outcome=?', q.outcome)
    if (q.group) filter('t.cluster=?', q.group)
    const term = q.search?.trim().toLowerCase()
    if (term) {
      const projects = this.sql
        .prepare(
          "SELECT id,coalesce(json_extract(value,'$.installed.manifest.name'),json_extract(value,'$.manifest.name')) name FROM records WHERE kind='project'",
        )
        .all()
      const apps = projects.filter((p) => String(p.name).toLowerCase().includes(term)).map((p) => p.id)
      filter(
        '(instr(t.search,?)>0 OR t.app IN (SELECT value FROM json_each(?))' +
          ('artifacts lab'.includes(term) ? ' OR t.app IS NULL' : '') +
          ')',
        term,
        JSON.stringify(apps),
      )
    }
    // SQLite takes bare columns from the max row. Group members share
    // operation, outcome and code. A success never hides a failed reading.
    const select = grouped ? 't.*,max(t.at) stamp,count(*) n' : 't.*,t.at stamp,1 n'
    const rows = this.sql
      .prepare(
        `WITH page AS (
      SELECT ${select} FROM timeline t ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ${grouped ? 'GROUP BY t.cluster' : ''} ORDER BY stamp DESC,t.id DESC LIMIT ? OFFSET ?
    ) SELECT p.item,p.n,p.cluster,i.id incident,i.state,i.item live FROM page p LEFT JOIN attention i ON p.op=i.op
      ORDER BY p.stamp DESC,p.id DESC`,
      )
      .all(...params, size + 1, (q.page || 0) * size)
    const items = rows.slice(0, size).map((r) => {
      const x = JSON.parse(String(r.item)) as ActivityItem
      x.count = Number(r.n)
      if (grouped) x.group = String(r.cluster)
      if (x.outcome === 'Failed' || x.outcome === 'Warning') {
        if (r.live && x.at >= (JSON.parse(String(r.live)) as Issue).first) {
          x.state = r.state as ActivityItem['state']
          x.issueId = String(r.incident)
        }
      }
      return x
    })
    return { items, more: rows.length > size }
  }
  prune(now = Date.now()) {
    // Reserve separate space for access decisions and foreground events.
    // Always retain running work and unresolved issues independently.
    for (const [condition, limit] of [
      ['audit=1', 4000],
      ["audit=0 AND stream='background'", 12000],
      ["audit=0 AND stream!='background'", 6000],
    ] as const) {
      this.sql
        .prepare(
          `DELETE FROM records WHERE kind='activity' AND id IN (
        SELECT id FROM timeline WHERE ${condition} AND outcome!='Running' ORDER BY at DESC,id DESC LIMIT -1 OFFSET ?)`,
        )
        .run(limit)
    }
    this.sql
      .prepare(
        "DELETE FROM records WHERE kind='activity' AND id IN (SELECT id FROM timeline WHERE at<? AND outcome!='Running')",
      )
      .run(now - 90 * day)
    this.sql
      .prepare(
        "DELETE FROM attention WHERE (state='watching' AND at<?) OR (state IN ('resolved','dismissed') AND at<?)",
      )
      .run(now - 10 * minute, now - 90 * day)
    this.sql.exec(
      "DELETE FROM attention WHERE op IN (SELECT op FROM attention WHERE state IN ('resolved','dismissed','watching') ORDER BY at DESC LIMIT -1 OFFSET 4096)",
    )
    this.count = 0
  }
}
