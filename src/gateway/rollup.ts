// Fuse the common development charts into a single bounded window scan.
// Operates on an already scoped, parameterized projection in a read-only worker.
// Unknown groupings and very high cardinalities fall back to the SQL path.
import type { StatementSync, SQLInputValue } from 'node:sqlite'
import type { Capability } from '../contracts/surface'
type Row = [
  number,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
]
const columns = [
  'at',
  'repo AS repository',
  'session',
  'agent',
  'phase',
  'tool',
  'category',
  'outcome',
  'duration',
  ...['files', 'tests', 'failedTests', 'tokens'].map((k) => "json_extract(payload,'$." + k + "')"),
]
export const projection = 'SELECT ' + columns.join(',')
const axes = [
  'repository',
  'session',
  'agent',
  'tool',
  'category',
  'post-tool',
  'post-category',
  'interval',
]
const earliest = (v: number | null, n: number) => (v === null ? n : Math.min(v, n))
const latest = (v: number | null, n: number) => (v === null ? n : Math.max(v, n))
class Bucket {
  repos = new Set<string>()
  sessions = new Set<string>()
  sum = 0
  count = 0
  first: number | null = null
  last: number | null = null
  success = 0
  failure = 0
  measured = 0
  maxMs: number | null = null
  tools = 0
  commands = 0
  patches = 0
  mcp = 0
  files: number | null = null
  tests: number | null = null
  failedTests: number | null = null
  tokens: number | null = null
  opened: number | null = null
  ended: number | null = null
  stopped: number | null = null
  agent: string | null | undefined
  add(r: Row) {
    const [at, repo, session, agent, phase, tool, , outcome, ms, files, tests, failed, tokens] = r
    this.count++
    this.first = earliest(this.first, at)
    this.last = latest(this.last, at)
    if (repo) this.repos.add(repo)
    if (session) this.sessions.add(session)
    if (agent && this.agent !== agent) this.agent = this.agent === undefined ? agent : null
    if (outcome === 'success') this.success++
    if (outcome === 'failure') this.failure++
    if (ms !== null) {
      this.measured++
      this.sum += ms
      this.maxMs = latest(this.maxMs, ms)
    }
    if (phase === 'PostToolUse') {
      if (tool) this.tools++
      if (tool === 'Shell') this.commands++
      if (tool === 'Patch' && outcome === 'success') this.patches++
      if (tool === 'MCP') this.mcp++
      if (files !== null && outcome === 'success') this.files = (this.files || 0) + files
    }
    if (tests !== null) this.tests = (this.tests || 0) + tests
    if (failed !== null) this.failedTests = (this.failedTests || 0) + failed
    if (tokens !== null) this.tokens = (this.tokens || 0) + tokens
    if (phase === 'SessionStart') this.opened = earliest(this.opened, at)
    if (phase === 'SessionEnd') this.ended = latest(this.ended, at)
    if (phase === 'Stop' || phase === 'Interrupt') this.stopped = latest(this.stopped, at)
  }
  result() {
    const {
      count,
      first,
      last,
      success,
      failure,
      measured,
      maxMs,
      tools,
      commands,
      patches,
      mcp,
      files,
      tests,
      failedTests,
      tokens,
      opened,
      ended,
      stopped,
    } = this
    return {
      count,
      first,
      last,
      repositories: this.repos.size,
      sessions: this.sessions.size,
      success,
      failure,
      measured,
      averageMs: measured ? Math.round((this.sum * 100) / measured) / 100 : null,
      maxMs,
      tools,
      commands,
      patches,
      mcp,
      files,
      tests,
      failedTests,
      tokens,
      opened,
      ended,
      stopped,
      repository: this.repos.size === 1 ? [...this.repos][0] : null,
      agent: this.agent ?? null,
    }
  }
}
function calculate(stmt: StatementSync, args: SQLInputValue[], base: number, width: number) {
  const all = new Bucket(),
    durations: number[] = []
  const groups = axes.map(() => new Map<string, Bucket>()),
    overflow = new Set<number>()
  const indexes = [1, 2, 3, 5, 6, 5, 6] as const
  stmt.setReturnArrays(true)
  for (const r of stmt.iterate(...args) as unknown as Iterable<Row>) {
    all.add(r)
    if (r[8] !== null) durations.push(r[8])
    for (let i = 0; i < groups.length; i++) {
      if ((i >= 5 && i <= 6 && r[4] !== 'PostToolUse') || overflow.has(i)) continue
      const key = i === 7 ? String(Math.trunc((r[0] - base) / width)) : r[indexes[i]]
      if (key === null) continue
      const m = groups[i]
      let item = m.get(key)
      if (!item) {
        if (m.size >= 3000) {
          m.clear()
          overflow.add(i)
          continue
        }
        item = new Bucket()
        m.set(key, item)
      }
      item.add(r)
    }
    // Avoid retaining unbounded sets of arbitrary distinct identifiers.
    if (all.sessions.size > 16000 || all.repos.size > 3000) return
  }
  if (!all.count) return
  durations.sort((a, b) => a - b)
  const p = (n: number) => durations[Math.ceil((n * durations.length) / 100) - 1] ?? null
  const stats = all.result()
  const dist = { measured: durations.length, p50: p(50), p95: p(95), p99: p(99) }
  const out = new Map<string, unknown[]>()
  for (let i = 0; i < groups.length; i++)
    if (!overflow.has(i)) {
      const list = [...groups[i]].map(([key, b]) => ({ key, ...b.result() }))
      list.sort((a, b) => b.count - a.count || (b.last || 0) - (a.last || 0) || (a.key < b.key ? 1 : -1))
      out.set(axes[i], list.slice(0, 500))
    }
  return { stats, dist, out }
}
export class ChartCache {
  private cache = new Map<string, ReturnType<typeof calculate>>()
  lookup(
    key: string,
    c: Capability,
    limit: number,
    sql: StatementSync,
    args: SQLInputValue[],
    base: number,
    width: number,
  ) {
    const axis = (c.where ? 'post-' : '') + (c.groupBy || '')
    if (
      (c.handler === 'groups' && !axes.includes(axis)) ||
      !['groups', 'distribution', 'summary'].includes(c.handler)
    )
      return
    if (!this.cache.has(key)) {
      if (this.cache.size >= 3) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, calculate(sql, args, base, width))
    }
    const model = this.cache.get(key)
    if (!model) return
    if (c.handler === 'summary') return model.stats
    if (c.handler === 'distribution') return model.dist
    if (model.out.has(axis)) return { groups: model.out.get(axis)!.slice(0, limit) }
  }
}
