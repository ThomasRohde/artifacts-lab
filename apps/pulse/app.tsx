// Developer Pulse uses only the public SDK. Practice records never enter the Gateway.
type Observation = {
  agent: string
  phase: string
  session?: string
  turn?: string
  parent?: string
  operation?: string
  tool?: string
  category?: string
  durationMs?: number
  files?: number
  references?: string[]
  outcome?: string
  tests?: number
  failedTests?: number
  exitCode?: number
  evidence?: string
  tokens?: number
}
type Entry = {
  id: string
  sequence: number
  at: number
  receivedAt: number
  session: string | null
  repository: string | null
  correlation: string
  data: Observation
}
type Page = { items: Entry[]; next: number | null }
type LinkInfo = {
  id: string
  name: string
  agent: string
  status: string
  installed: boolean
  enabled: boolean
  last: number | null
  created: number
  files: boolean
  excluded: string[]
  queued: number
  dead: number
  full: boolean
}
type Info = {
  enabled: boolean
  simulated: boolean
  paused: boolean
  days: number
  maximum: number
  rows: number
  bytes: number
  profile: string
  integrations: LinkInfo[]
  repositoryNames?: Record<string, string>
}
type Metric = {
  count: number
  tools: number
  first: number | null
  last: number | null
  sessions: number
  repositories: number
  failure: number
  success: number
  measured: number
  averageMs: number | null
  maxMs: number | null
  files: number | null
  tests: number | null
  failedTests: number | null
  tokens: number | null
  commands: number
  patches: number
  mcp: number
  repository: string | null
  agent: string | null
  opened: number | null
  ended: number | null
  stopped: number | null
}
type Group = Metric & { key: string }
type Percentiles = { measured: number; p50: number | null; p95: number | null; p99: number | null }
type Mark = { sequence: number; at: number; data: { label: string; session?: string } }
type WindowRange = { from: number; to: number }
type Params = Record<string, string | number>
type Filters = {
  repository: string
  agent: string
  tool: string
  outcome: string
  category: string
  minDuration: string
  search: string
  session: string
}
type Period = '15 min' | '1 hour' | 'Today' | 'Yesterday' | '7 days' | '30 days' | 'Custom'
const periods: Period[] = ['15 min', '1 hour', 'Today', 'Yesterday', '7 days', '30 days', 'Custom']
const views = [
  'Overview',
  'Live activity',
  'Sessions',
  'Repositories',
  'Tools',
  'Calendar',
  'Integrations',
  'Data controls',
] as const
type Section = (typeof views)[number]
const minute = 60000,
  hour = 60 * minute,
  day = 24 * hour,
  number = (n?: number | null) => (n == null ? '—' : n.toLocaleString())
const short = (v?: string | null) => (v ? v.slice(0, 8) : 'Unassigned')
const ms = (n?: number | null) =>
  n == null
    ? '—'
    : n < 1000
      ? Math.round(n) + ' ms'
      : n < 60000
        ? (n / 1000).toFixed(n < 10000 ? 2 : 1) + ' s'
        : n < 3600000
          ? Math.floor(n / minute) + 'm ' + Math.floor((n % minute) / 1000) + 's'
          : Math.floor(n / hour) + 'h ' + Math.floor((n % hour) / minute) + 'm'
const time = (at?: number | null, seconds = true) =>
  at
    ? new Date(at).toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        ...(seconds ? { second: '2-digit' } : {}),
      })
    : '—'
const stamp = (at?: number | null) =>
  at
    ? new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + time(at)
    : 'No observation'
const dayLabel = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
function dateKey(at: number) {
  const d = new Date(at)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
function midnight(at: number, offset = 0) {
  const d = new Date(at)
  d.setDate(d.getDate() + offset)
  return d.setHours(0, 0, 0, 0)
}
const parseDay = (s: string) => new Date(s + 'T00:00:00').getTime()
const span = (t: WindowRange) => t.to - t.from
function range(period: Period, start: string, end: string, now = Date.now()): WindowRange {
  const to = now + 1
  if (period === 'Custom' && start && end)
    return { from: parseDay(start), to: midnight(parseDay(end), 1) }
  if (period === 'Yesterday') return { from: midnight(now, -1), to: midnight(now) }
  if (period === 'Today') return { from: midnight(now), to }
  return {
    from:
      to -
      { '1 hour': hour, '15 min': 15 * minute, '7 days': 7 * day, '30 days': 30 * day, Custom: day }[
        period
      ],
    to,
  }
}
const interval = (r: WindowRange) =>
  [
    1000,
    2000,
    5000,
    10000,
    15000,
    30000,
    minute,
    2 * minute,
    5 * minute,
    10 * minute,
    15 * minute,
    30 * minute,
    hour,
    2 * hour,
    4 * hour,
    6 * hour,
    12 * hour,
    day,
    7 * day,
    14 * day,
  ].find((w) => span(r) / w <= 60) || 30 * day
const clean: Filters = {
  agent: '',
  repository: '',
  tool: '',
  outcome: '',
  minDuration: '',
  search: '',
  session: '',
  category: '',
}
const activeFilters = (f: Filters): Params =>
  Object.fromEntries(
    Object.entries(f)
      .filter(([, v]) => v)
      .map(([k, v]) => [k, k === 'minDuration' ? Number(v) : v]),
  )
const titleOf = (e: Entry) =>
  e.data.category || e.data.tool || e.data.phase.replace(/([a-z])([A-Z])/g, '$1 $2')
function occupied(m: Metric, now: number) {
  if (m.ended) return 'Ended'
  if (m.stopped && m.stopped === m.last) return 'Turn ended'
  if (!m.last || now - m.last > 5 * minute) return 'Quiet'
  return 'Recent'
}
const icons: Record<string, string> = {
  Overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  'Live activity': 'M2 12h5l3-9 4 18 3-9h5',
  Sessions: 'M8 3h13v13M3 8h13v13H3z M6 13l2 2-2 2m4 0h3',
  Repositories: 'M5 5a2 2 0 1 0 0 .1M5 7v9m0 1a2 2 0 1 0 0 .1M18 5a2 2 0 1 0 0 .1M18 7c0 11-13 1-13 10',
  Tools: 'M13 5l-9 14M3 8l-3 4 3 4m15-8 4 4-4 4',
  Calendar: 'M3 5h18v16H3z M7 3v4m10-4v4M3 11h18M8 15h1m5 0h1m-7 3h1',
  Integrations: 'M8 3v6m8-6v6M4 9h16m-14 0v3a6 6 0 0 0 12 0V9m-6 9v4',
  'Data controls': 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  down: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14M19 5L5 19',
  plus: 'M4 12h16M12 4v16',
  search: 'M18 10a8 8 0 1 0-16 0 8 8 0 1 0 16 0m-2 6 6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  check: 'M4 12l5 5 11-11',
  pause: 'M8 5v14m8-14v14',
  play: 'M6 4v16l13-8z',
  shield: 'M12 2 4 5v6c0 6 5 9 8 11 3-2 8-5 8-11V5z M8 12l3 3 5-6',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  export: 'M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6',
  filter: 'M3 6h6m4 0h8M3 17h12m4 0h2M9 4h4v4H9zM15 15h4v4h-4z',
  Shell: 'M4 5l6 6-6 6m8 0h8',
  Patch: 'M4 16 17 3l4 4-13 13H4zM14 6l4 4',
  clock: 'M12 3a9 9 0 1 0 .1 0M12 7v6l4 2',
  Tests: 'M8 3h8m-6 0v7l-6 9v2h16v-2l-6-9V3M7 15h10',
  warning: 'M12 3l10 17H2zM12 9v4m0 3v1',
  replay: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  addRepo: 'M2 6h7l3 3h10v11H2zM12 12v5m-2.5-2.5h5',
}
function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name] || icons['Live activity']} />
    </svg>
  )
}
function Emblem() {
  return (
    <svg className="emblem" width="32" height="32" viewBox="0 0 100 100" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M5 54h23l14-35 15 62 14-37 6 10h17"
      />
      <circle fill="white" cx="94" cy="54" r="5" />
    </svg>
  )
}

type Snapshot = {
  info: Info
  range: WindowRange
  bucketMs: number
  summary: Metric
  previous: Metric
  durations: Percentiles
  series: Group[]
  categories: Group[]
  tools: Group[]
  repos: Group[]
  agents: Group[]
  sessions: Group[]
  days: Group[]
  page: Page
  marks: Mark[]
  loaded: number
  allRepos: Group[]
  completeRepositoryList: boolean
}
type Practice = { rows: Entry[]; info: Info }
function practiceData(): Practice {
  const now = Date.now(),
    rows: Entry[] = []
  const integrations = ['signal-router', 'marina-web', 'release-tools'].map((name, i) => ({
    name,
    id: 'practice-' + i,
    agent: 'Codex',
    status: 'Practice',
    installed: false,
    enabled: false,
    last: now,
    created: now - 80 * day,
    files: false,
    excluded: [],
    queued: 0,
    dead: 0,
    full: false,
  }))
  // Deterministic, in-memory examples only. A second data source cannot be merged here.
  for (let i = 0; i < 94; i++) {
    const date = midnight(now, -i)
    if (i > 0 && i % 7 === 2) continue
    const sessions = i === 0 ? 9 : 2 + (i % 8)
    for (let j = 0; j < sessions; j++) {
      const start =
        i === 0
          ? date + Math.round((now - date) * (0.07 + (0.9 * j) / (sessions - 1)))
          : date + 7 * hour + j * 77 * minute
      const count = 3 + ((j * 13 + i * 11) % 18)
      const session = 'example' + String(i * 12 + j).padStart(4, '0'),
        repository = integrations[(i + j * j + (j % 2)) % 3].id
      const agent = j % 5 === 3 ? 'Build' : 'Codex'
      const add = (at: number, d: Partial<Observation>) => {
        if (at <= now)
          rows.push({
            at,
            receivedAt: at + 13,
            id: 'sample' + rows.length,
            repository,
            sequence: 0,
            session,
            correlation: session + '-' + rows.length,
            data: { agent, session, phase: 'PostToolUse', ...d },
          })
      }
      add(start, { phase: 'SessionStart' })
      for (let k = 0; k < count; k++) {
        const category = ['Inspect', 'Read', 'Edit', 'Tests', 'Build', 'MCP', 'Tests', 'Read'][
            (j + k) % 8
          ],
          tool = category === 'Edit' ? 'Patch' : category === 'MCP' ? 'MCP' : 'Shell'
        const failure = category === 'Tests' && k % 3 === 0
        add(start + (k + 1) * 14000, {
          category,
          tool,
          durationMs: Math.round(
            (category === 'Tests' ? 4 : 1) * (122 + ((j * 7 + k * 511 + i * 773) % 945)),
          ),
          outcome: failure ? 'failure' : 'success',
          ...(category === 'Tests' ? { tests: 9, failedTests: failure ? 1 : 0 } : {}),
          ...(tool === 'Patch' ? { files: 2 } : {}),
        })
      }
      add(start + (count + 2) * 14000, { phase: 'SessionEnd' })
    }
  }
  rows.sort((a, b) => a.at - b.at).forEach((row, i) => (row.sequence = i + 1))
  return {
    rows: rows.reverse(),
    info: {
      profile: 'Practice',
      enabled: false,
      simulated: true,
      paused: false,
      days: 90,
      maximum: 180,
      rows: rows.length,
      bytes: 0,
      integrations,
    },
  }
}
function exampleRead<T>(model: Practice, key: string, f: Params): T {
  const rows = model.rows.filter(
    (e) =>
      (!f.repository || e.repository === f.repository) &&
      (!f.session || e.session === f.session) &&
      (!f.from || e.at >= +f.from) &&
      (!f.to || e.at < +f.to) &&
      (!f.before || e.sequence < +f.before) &&
      (!f.tool || e.data.tool === f.tool) &&
      (!f.agent || e.data.agent === f.agent) &&
      (!f.category || e.data.category === f.category) &&
      (!f.phase || e.data.phase === f.phase) &&
      (!f.outcome || e.data.outcome === f.outcome) &&
      (!f.minDuration || Number(e.data.durationMs) >= +f.minDuration) &&
      (!f.search || JSON.stringify(e.data).toLowerCase().includes(String(f.search).toLowerCase())),
  )
  if (key === 'activity' || key === 'failures') {
    const page = (key === 'failures' ? rows.filter((e) => e.data.outcome === 'failure') : rows).slice(
      0,
      +f.limit || 100,
    )
    return { items: page, next: rows.length > page.length ? page.at(-1)?.sequence : null } as T
  }
  const durations = rows
    .map((e) => e.data.durationMs)
    .filter((n): n is number => n != null)
    .sort((a, b) => a - b)
  const pct = (n: number) => durations[Math.ceil(n * durations.length) - 1] ?? null
  if (key === 'durations')
    return { measured: durations.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) } as T
  function summarize(items: Entry[]): Metric {
    const events = items.map((e) => e.data)
    const n = (field: 'tests' | 'failedTests' | 'files' | 'durationMs') =>
      events.reduce((a, e) => a + (e[field] || 0), 0)
    const measured = events.filter((e) => e.durationMs != null).length
    const when = (phase: string) => items.find((e) => e.data.phase === phase)?.at ?? null
    return {
      count: items.length,
      tools: events.filter((e) => e.tool).length,
      first: items.at(-1)?.at ?? null,
      last: items[0]?.at ?? null,
      sessions: new Set(items.map((e) => e.session)).size,
      repositories: new Set(items.map((e) => e.repository)).size,
      success: events.filter((e) => e.outcome === 'success').length,
      failure: events.filter((e) => e.outcome === 'failure').length,
      measured,
      averageMs: measured ? n('durationMs') / measured : null,
      maxMs: measured ? Math.max(...events.map((e) => e.durationMs || 0)) : null,
      files: n('files'),
      tests: n('tests'),
      failedTests: n('failedTests'),
      tokens: null,
      commands: events.filter((e) => e.tool === 'Shell').length,
      patches: events.filter((e) => e.tool === 'Patch').length,
      mcp: events.filter((e) => e.tool === 'MCP').length,
      repository: items[0]?.repository || null,
      agent: events[0]?.agent || null,
      opened: when('SessionStart'),
      ended: when('SessionEnd'),
      stopped: when('Stop'),
    }
  }
  if (key === 'summary') return summarize(rows) as T
  const groups = new Map<string, Entry[]>()
  for (const e of rows) {
    const group = (
      {
        sessions: e.session,
        repositories: e.repository,
        agents: e.data.agent,
        toolStatistics: e.data.tool,
        categories: e.data.category,
        calendar: dateKey(e.at),
        hours: dateKey(e.at) + ' ' + time(e.at).slice(0, 2),
        buckets: String(Math.floor((e.at - Number(f.from)) / Number(f.bucketMs))),
      } as Record<string, string | null | undefined>
    )[key]
    if (!group) continue
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group)!.push(e)
  }
  return {
    groups: [...groups.entries()]
      .map(([key, v]) => ({ key, ...summarize(v) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, +f.limit || 100),
  } as T
}
function read<T>(practice: Practice | null, key: string, input: Params): Promise<T> {
  if (practice) return Promise.resolve(exampleRead<T>(practice, key, input))
  return lab.gateway.query<T>({ name: 'development.' + key, input })
}
async function loadView(
  practice: Practice | null,
  r: WindowRange,
  f: Filters,
  view: Section,
): Promise<Snapshot> {
  const selected = activeFilters(f),
    bucketMs = interval(r),
    input = { ...selected, ...r, bucketMs }
  const group = async (key: string, p: Params = input) =>
    (await read<{ groups: Group[] }>(practice, key, { limit: 500, ...p })).groups || []
  const includeHistory = view === 'Repositories' || view === 'Integrations' || view === 'Data controls'
  const [
    info,
    summary,
    previous,
    durations,
    series,
    categories,
    tools,
    repos,
    agents,
    sessions,
    days,
    page,
    marks,
    allRepos,
  ] = await Promise.all([
    practice?.info || lab.gateway.inspect<Info>(),
    read<Metric>(practice, 'summary', input),
    read<Metric>(practice, 'summary', { ...input, from: Math.max(0, r.from - span(r)), to: r.from }),
    read<Percentiles>(practice, 'durations', input),
    group('buckets', { ...input, bucketMs }),
    group('categories'),
    group('toolStatistics'),
    group('repositories'),
    group('agents'),
    group('sessions'),
    view === 'Calendar'
      ? group('calendar', { ...selected, from: midnight(Date.now(), -181), to: Date.now() + 1 })
      : [],
    read<Page>(practice, 'activity', { ...input, limit: view === 'Tools' ? 500 : 100 }),
    practice
      ? { items: [] }
      : lab.gateway.history<{ items: Mark[] }>({ name: 'bookmarks.create', input: { limit: 30 } }),
    includeHistory ? group('repositories', {}) : [],
  ])
  if (!Array.isArray(info.integrations) || !Array.isArray(page.items))
    throw Error('The local service is still preparing its records.')
  return {
    info,
    range: r,
    bucketMs,
    summary,
    previous,
    durations,
    series,
    categories,
    tools,
    repos,
    agents,
    sessions,
    days,
    page,
    marks: marks.items || [],
    loaded: Date.now(),
    allRepos,
    completeRepositoryList: includeHistory && allRepos.length < 500,
  }
}
function repositoryLabels(
  info: Info,
  aliases: Record<string, string>,
  remembered: Record<string, string>,
) {
  const names = new Map(Object.entries({ ...remembered, ...info.repositoryNames }))
  for (const r of info.integrations) names.set(r.id, r.name)
  for (const [id, name] of Object.entries(aliases)) if (name) names.set(id, name)
  const grouped = new Map<string, string[]>()
  for (const [id, name] of names) {
    const ids = grouped.get(name) || []
    ids.push(id)
    grouped.set(name, ids)
  }
  for (const [name, ids] of grouped) {
    if (ids.length < 2) continue
    let length = 5
    while (new Set(ids.map((id) => id.slice(0, length))).size < ids.length) length++
    for (const id of ids) names.set(id, name + ' · ' + id.slice(0, length))
  }
  return (key: string | null) => {
    if (!key) return 'Local producer'
    return names.get(key) || 'Checkout ' + short(key)
  }
}
function stateOf(e: Entry) {
  const d = e.data
  if (d.phase === 'PreToolUse') return 'Started'
  if (d.phase === 'PostToolUse')
    return d.outcome === 'success'
      ? 'Success'
      : d.outcome === 'failure'
        ? 'Failed'
        : d.outcome === 'cancelled'
          ? 'Cancelled'
          : 'Unreported'
  return d.outcome || d.phase.replace(/([a-z])([A-Z])/g, '$1 $2')
}

type SelectRow = (e: Entry) => void
type Go = (page: Section, filter?: Partial<Filters>, bounds?: WindowRange) => void
type Context = {
  s: Snapshot
  go: Go
  repo: (key: string | null) => string
  select: SelectRow
  practice: Practice | null
}
function Empty({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <Icon name="Live activity" size={24} />
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {children}
    </div>
  )
}
function SectionTitle({
  title,
  aside,
  hint,
}: {
  title: string
  aside?: React.ReactNode
  hint?: string
}) {
  return (
    <div className="section-title">
      <h2>{title}</h2>
      {hint && <small>{hint}</small>}
      {aside && <div className="end">{aside}</div>}
    </div>
  )
}
function Meter({ value, max, danger = false }: { value: number; max: number; danger?: boolean }) {
  return (
    <span className={'meter' + (danger ? ' hot' : '')}>
      <i style={{ width: (100 * value) / Math.max(1, max) + '%' }} />
    </span>
  )
}
function Topline({ s, go }: Context) {
  const m = s.summary,
    p = s.previous,
    measured = m.success + m.failure
  const delta = (v: number, previous: number) =>
    previous ? (
      <span className="change" title="Compared with the preceding interval of equal length">
        {v > previous ? '+' : ''}
        {Math.round(((v - previous) * 100) / previous)}%
      </span>
    ) : null
  return (
    <div className="headline">
      <button onClick={() => go('Live activity')}>
        <small>Tool calls {delta(m.tools, p.tools)}</small>
        <b>{number(m.tools)}</b>
        <span>
          {number(m.commands)} shell · {number(m.mcp)} MCP
        </span>
      </button>
      <button onClick={() => go('Sessions')}>
        <small>Sessions {delta(m.sessions, p.sessions)}</small>
        <b>{number(m.sessions)}</b>
        <span>
          {number(m.repositories)} {m.repositories === 1 ? 'repository' : 'repositories'} ·{' '}
          {s.sessions.filter((e) => occupied(e, s.loaded) === 'Recent').length} recent
        </span>
      </button>
      <button onClick={() => go('Live activity', { outcome: 'failure' })}>
        <small>
          Failures {measured > 0 && <em>{((m.failure * 100) / measured).toFixed(1)}% of known</em>}
        </small>
        <b className={m.failure ? 'bad' : ''}>{number(m.failure)}</b>
        <span>
          {number(m.success)} succeeded · {number(Math.max(0, m.tools - measured))} unknown
        </span>
      </button>
      <button onClick={() => go('Tools')}>
        <small>Median duration</small>
        <b>{ms(s.durations.p50)}</b>
        <span>
          p95 {ms(s.durations.p95)} · {number(m.measured)} timed
        </span>
      </button>
    </div>
  )
}
function Histogram({ s, go }: Context) {
  const [active, focus] = useState<number | null>(null),
    [full, expand] = useState(false)
  const calls = s.page.items.filter((e) => e.data.phase === 'PostToolUse' && e.data.tool)
  const a = Math.min(...calls.map((e) => e.at)),
    b = Math.max(...calls.map((e) => e.at))
  const pad = Math.max(2000, Math.ceil((b - a) * 0.07))
  const condensed =
    calls.length > 0 &&
    calls.length === s.summary.tools &&
    s.summary.count <= s.page.items.length &&
    b - a + 2 * pad < span(s.range) / 2
  const zoom = condensed && !full
  const r = zoom ? { from: Math.max(a - pad, s.range.from), to: Math.min(b + pad, s.range.to) } : s.range
  const width = zoom ? interval({ from: r.from, to: r.from + span(r) * 1.6 }) : s.bucketMs
  const series = Array.from(
    { length: Math.min(90, Math.max(1, Math.ceil(span(r) / width))) },
    (_, i) => {
      if (!zoom) return s.series.find((g) => Number(g.key) === i)
      const group = s.page.items.filter((e) => Math.floor((e.at - r.from) / width) === i)
      const tools = group.filter((e) => e.data.phase === 'PostToolUse' && e.data.tool)
      return {
        count: group.length,
        tools: tools.length,
        success: tools.filter((e) => e.data.outcome === 'success').length,
        failure: tools.filter((e) => e.data.outcome === 'failure').length,
      }
    },
  )
  const unknown = (v?: { tools: number; success: number; failure: number }) =>
    v ? Math.max(0, v.tools - v.success - v.failure) : 0
  const from = (i: number) => r.from + i * width
  const label = (n: number) =>
    width >= day
      ? dayLabel(n)
      : span(r) > day
        ? new Date(n).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) +
          ' ' +
          time(n, false)
        : time(n, width < minute)
  const peak = Math.max(1, ...series.map((v) => v?.tools || 0))
  const height = peak <= 4 ? Math.max(2, peak) : Math.ceil(peak / 4) * 4
  const key = active != null ? series[active] : undefined
  const rangeText = (i: number) => label(from(i)) + ' – ' + label(Math.min(r.to, from(i + 1)))
  return (
    <div className="chart-section">
      <SectionTitle
        title="Tool calls"
        hint={zoom ? 'Active interval' : ''}
        aside={
          <span className="legend">
            {condensed && (
              <button
                className="text"
                onClick={() => {
                  focus(null)
                  expand(!full)
                }}
              >
                {full ? 'Focus on activity' : 'Full range'}
              </button>
            )}
            <i />
            Succeeded
            <i className="hot" />
            Failed
            <i className="unknown" />
            Unreported
          </span>
        }
      />
      <div className="hist" onMouseLeave={() => focus(null)}>
        <div className="ticks">
          {[height, Math.floor(height / 2), 0].map((n, i) => (
            <div key={i}>
              <span>{number(n)}</span>
              <i />
            </div>
          ))}
        </div>
        <div className="bars">
          {series.map((v, i) => (
            <button
              key={i}
              className={active === i ? 'hot-bar' : ''}
              aria-label={
                rangeText(i) +
                ' · ' +
                number(v?.tools || 0) +
                ' tool calls · ' +
                number(v?.success || 0) +
                ' succeeded · ' +
                number(v?.failure || 0) +
                ' failed · ' +
                number(unknown(v)) +
                ' unreported'
              }
              onMouseEnter={() => focus(i)}
              onFocus={() => focus(i)}
              onBlur={() => focus(null)}
              onClick={() => go('Live activity', {}, { from: from(i), to: Math.min(from(i + 1), r.to) })}
            >
              {v?.tools ? (
                <span style={{ height: Math.max(2, (100 * v.tools) / height) + '%' }}>
                  <i style={{ height: Math.min(100, (v.failure * 100) / v.tools) + '%' }} />
                  <i className="unknown" style={{ height: (100 * unknown(v)) / v.tools + '%' }} />
                </span>
              ) : (
                <s />
              )}
            </button>
          ))}
          {active != null && (
            <div
              className={'chart-tip ' + (active > series.length * 0.55 ? 'align-right' : '')}
              style={{ left: ((active + 0.5) * 100) / series.length + '%' }}
            >
              <span>{rangeText(active)}</span>
              <b>
                {number(key?.tools || 0)} calls · {number(key?.failure || 0)} failed
              </b>
              <span>
                {number(key?.success || 0)} succeeded · {number(unknown(key))} unreported
              </span>
            </div>
          )}
        </div>
        <div className="xaxis">
          {[r.from, (r.from + r.to) / 2, r.to].map((t, i) => (
            <span key={i}>{label(t)}</span>
          ))}
        </div>
      </div>
    </div>
  )
}
function Mix({ s, go }: Context) {
  const values = s.categories.slice(0, 6),
    sum = s.summary.tools
  return (
    <div className="mix">
      <SectionTitle
        title="Operations"
        aside={
          <button className="text" onClick={() => go('Tools')}>
            All tools <Icon name="right" size={13} />
          </button>
        }
      />
      {values.length ? (
        values.map((v, i) => (
          <button
            className="ranking"
            key={v.key}
            onClick={() => go('Live activity', { category: v.key })}
          >
            <span>
              <i className={'dot d' + i} />
              {v.key}
            </span>
            <Meter value={v.tools} max={sum} />
            <b>{number(v.tools)}</b>
          </button>
        ))
      ) : (
        <small>Waiting for a tool to finish</small>
      )}
    </div>
  )
}
function EventRows({ rows, ctx, grouped = false }: { rows: Entry[]; ctx: Context; grouped?: boolean }) {
  const { repo, select, go } = ctx
  const complete = new Set(rows.filter((e) => e.data.phase === 'PostToolUse').map((e) => e.correlation))
  const display = rows.filter((e) => e.data.phase !== 'PreToolUse' || !complete.has(e.correlation))
  const blocks = grouped
    ? Array.from(new Set(display.map((e) => e.session)), (key) => ({
        key,
        items: display.filter((e) => e.session === key),
      }))
    : [{ key: null, items: display }]
  return (
    <div className="event-rows">
      {blocks.map((block) => (
        <div key={block.key || '_'}>
          {grouped && (
            <button className="group-label" onClick={() => go('Sessions', { session: block.key || '' })}>
              <Icon name="Sessions" />
              {short(block.key)} <small>{block.items.length} visible</small>
              <Icon name="right" size={13} />
            </button>
          )}
          {block.items.map((e) => {
            const d = e.data,
              action = titleOf(e),
              tool = !!d.tool,
              start = d.phase === 'PreToolUse'
            return (
              <button
                key={e.sequence}
                className={'event-row ' + (d.outcome || '')}
                onClick={() => select(e)}
              >
                <time title={stamp(e.at)}>{time(e.at)}</time>
                <span className="op">
                  <i className={tool ? 'op-symbol' : 'op-symbol simple'}>
                    <Icon name={icons[action] ? action : d.tool || 'Live activity'} size={14} />
                  </i>
                  <strong>{action}</strong>
                  {tool && d.tool !== action && <small>{d.tool}</small>}
                </span>
                <span className="agent">{d.agent}</span>
                <span className="label" title={repo(e.repository)}>
                  {repo(e.repository)}
                </span>
                <span className={'state ' + (d.outcome || '')}>
                  {tool
                    ? start && Date.now() - e.at > 30000
                      ? 'Open >30s'
                      : stateOf(e)
                    : d.phase === 'SessionEnd'
                      ? 'Ended'
                      : d.phase === 'SessionStart'
                        ? 'Started'
                        : 'Observed'}
                </span>
                <span className="latency">{start ? '…' : ms(d.durationMs)}</span>
                <Icon name="right" size={12} />
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
function Measure({ title, value, note }: { title: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="measure" title={note}>
      <span>{title}</span>
      <b>{value}</b>
    </div>
  )
}
function Overview({ ctx }: { ctx: Context }) {
  const { s, go, repo } = ctx,
    m = s.summary
  const top = s.repos
    .slice()
    .sort((a, b) => (b.last || 0) - (a.last || 0))
    .slice(0, 4)
  const events = s.page.items.filter(
    (e) =>
      e.data.phase === 'PostToolUse' ||
      (!m.tools && !['PreToolUse', 'PreModelRequest', 'PostModelRequest'].includes(e.data.phase)),
  )
  return (
    <>
      <Topline {...ctx} />
      <div className="split graph">
        <Histogram {...ctx} />
        <Mix {...ctx} />
      </div>
      <div className="details-line">
        <Measure
          title="Tests"
          value={number(m.tests)}
          note="Tests counted in recognized summaries, including reruns"
        />
        {m.patches ? (
          <Measure title="Patches" value={number(m.patches)} note="Confirmed successful patches" />
        ) : (
          <Measure
            title="Patch calls"
            value={number(s.tools.find((v) => v.key === 'Patch')?.tools || 0)}
            note="Completed calls, including those with no reported outcome"
          />
        )}
        {m.files != null ? (
          <Measure
            title="File changes"
            value={number(m.files)}
            note="Files in confirmed changes, including repeated edits"
          />
        ) : (
          <Measure
            title="Tools used"
            value={number(s.tools.length)}
            note="Distinct tool types with a completion. File counts unavailable."
          />
        )}
        <Measure title="Average" value={ms(m.averageMs)} />
        {m.tokens != null ? (
          <Measure title="Tokens" value={number(m.tokens)} note="Only when supplied by the producer" />
        ) : (
          <Measure
            title="Slowest"
            value={ms(m.maxMs)}
            note="Longest measured call. Token and cost data unavailable."
          />
        )}
      </div>
      <div className="split lower">
        <section>
          <SectionTitle
            title="Recent activity"
            hint={number(m.count) + ' observations'}
            aside={
              <button className="text" onClick={() => go('Live activity')}>
                View all <Icon name="arrow" size={14} />
              </button>
            }
          />
          <EventRows rows={events.slice(0, 8)} ctx={ctx} />
          {!events.length && <small>No completed activity in this interval.</small>}
        </section>
        <section className="recent">
          <SectionTitle
            title="Repositories"
            aside={
              <button className="text" onClick={() => go('Repositories')}>
                All <Icon name="right" size={13} />
              </button>
            }
          />
          {top.map((g) => (
            <button key={g.key} onClick={() => go('Live activity', { repository: g.key })}>
              <Icon name="Repositories" />
              <span>
                <b title={repo(g.key)}>{repo(g.key)}</b>
                <small>{stamp(g.last)}</small>
              </span>
              <i>{number(g.tools)}</i>
            </button>
          ))}
          {!top.length && <small>No linked repository in these records.</small>}
          <SectionTitle title="Session bookmarks" />
          {s.marks.slice(0, 5).map((b) => (
            <button key={b.sequence} onClick={() => go('Sessions', { session: b.data.session || '' })}>
              <Icon name="bookmark" />
              <span>
                <b>{b.data.label}</b>
                <small>{stamp(b.at)}</small>
              </span>
            </button>
          ))}
          {!s.marks.length && <small>Open a session to bookmark it here.</small>}
        </section>
      </div>
    </>
  )
}

function Live({
  ctx,
  filters,
  change,
  freeze,
}: {
  ctx: Context
  filters: Filters
  change: (v: Partial<Filters>) => void
  freeze: () => void
}) {
  const { s, practice } = ctx
  const [grouped, group] = useState(false),
    [search, draft] = useState(filters.search),
    [page, set] = useState<Page | null>(null),
    [busy, wait] = useState(false)
  const [back, remember] = useState<Page[]>([]),
    [message, tell] = useState('')
  const current = page || s.page
  useEffect(() => {
    set(null)
    remember([])
    draft(filters.search)
  }, [filters])
  async function older() {
    if (current.next == null) return
    freeze()
    wait(true)
    try {
      const next = await read<Page>(practice, 'activity', {
        ...activeFilters(filters),
        ...s.range,
        limit: 100,
        before: current.next,
      })
      remember((prev) => prev.slice(-15).concat(current))
      set(next)
    } catch (e) {
      tell(String(e))
    } finally {
      wait(false)
    }
  }
  return (
    <section>
      <div className="activity-filters">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            change({ search: search.trim() })
          }}
        >
          <Icon name="search" />
          <input
            type="search"
            value={search}
            placeholder="Find events, tools or IDs"
            aria-label="Search observed metadata"
            onChange={(e) => draft(e.target.value)}
            maxLength={90}
          />
          <button>Search</button>
        </form>
        <select
          aria-label="Tool"
          value={filters.tool}
          onChange={(e) => change({ tool: e.target.value })}
        >
          <option value="">All tools</option>
          {Array.from(
            new Set([
              'Shell',
              'Patch',
              'MCP',
              'Read',
              'Search',
              ...s.tools.map((t) => t.key),
              filters.tool,
            ]),
          )
            .filter(Boolean)
            .map((t) => (
              <option key={t}>{t}</option>
            ))}
        </select>
        <select
          aria-label="Result"
          value={filters.outcome}
          onChange={(e) => change({ outcome: e.target.value })}
        >
          <option value="">All results</option>
          <option value="success">Succeeded</option>
          <option value="failure">Failed</option>
          <option value="unknown">Unreported</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          aria-label="Minimum duration"
          value={filters.minDuration}
          onChange={(e) => change({ minDuration: e.target.value })}
        >
          <option value="">Any duration</option>
          {[100, 500, 1000, 5000, 30000].map((v) => (
            <option key={v} value={v}>
              ≥ {ms(v)}
            </option>
          ))}
        </select>
        <button aria-pressed={grouped} onClick={() => group((v) => !v)}>
          <Icon name="Sessions" />
          Group sessions
        </button>
      </div>
      <SectionTitle
        title={grouped ? 'By session' : 'Timeline'}
        hint={number(s.summary.count) + ' observations · newest first'}
        aside={<span className="minor">Paired starts collapse into completions</span>}
      />
      {message && <p role="alert">{message}</p>}
      <EventRows rows={current.items} ctx={ctx} />
      {!current.items.length && (
        <Empty title="No events matched" body="Try a different tool, interval or search term." />
      )}
      {(back.length > 0 || current.next != null) && (
        <div className="pager">
          <button
            disabled={!back.length}
            onClick={() => {
              set(back.at(-1) || null)
              remember(back.slice(0, -1))
            }}
          >
            Newer events
          </button>
          <button disabled={busy || current.next == null} onClick={() => void older()}>
            Older events <Icon name="right" />
          </button>
        </div>
      )}
    </section>
  )
}
function Sessions({ ctx, save }: { ctx: Context; save: (id: string, label: string) => void }) {
  const { s, repo, go, practice } = ctx
  const sorted = s.sessions.slice().sort((a, b) => (b.last || 0) - (a.last || 0))
  const [chosen, pick] = useState(''),
    [page, set] = useState<Page | null>(null),
    [message, tell] = useState(''),
    [label, rename] = useState('')
  const g =
    sorted.find((v) => v.key === chosen) ||
    sorted.find((v) => v.tools > 0 || occupied(v, s.loaded) === 'Recent') ||
    sorted[0]
  useEffect(() => {
    let alive = true
    tell('')
    if (g)
      read<Page>(practice, 'activity', {
        session: g.key,
        ...(g.repository ? { repository: g.repository } : {}),
        limit: 500,
      }).then(
        (p) => {
          if (alive) set(p)
        },
        (e) => {
          if (alive) tell(String(e))
        },
      )
    return () => {
      alive = false
    }
  }, [g?.key, g?.last, g?.count, practice])
  if (!g)
    return (
      <Empty
        title="No sessions in this interval"
        body="Only observations with a session identifier appear here."
      />
    )
  const detail = (page?.items || []).filter((e) => e.session === g.key),
    entries = detail.slice().sort((a, b) => a.at - b.at || a.sequence - b.sequence)
  const operations = entries.filter(
    (e) => e.data.phase === 'PostToolUse' && e.at >= (g.first || 0) && e.at <= (g.last || 0),
  )
  const parent = entries.find((e) => e.data.parent)?.data.parent
  const ended = !!g.ended
  const total = Math.max(1, (g.last || 0) - (g.first || 0))
  const largest = entries.reduce((a, e, i) => Math.max(a, i ? e.at - entries[i - 1].at : 0), 0)
  const key = g.key
  return (
    <div className="explorer">
      <div className="picker">
        <SectionTitle title="Sessions" hint={number(s.summary.sessions)} />
        {sorted.map((v) => (
          <button
            key={v.key}
            aria-current={key === v.key}
            onClick={() => {
              pick(v.key)
              rename('')
            }}
          >
            <span>
              <b>{repo(v.repository)}</b>
              <small>{stamp(v.last)}</small>
            </span>
            <i className={v.failure ? 'bad' : ''}>
              {v.failure
                ? number(v.failure) + ' failed'
                : v.tools === 1
                  ? '1 call'
                  : number(v.tools) + ' calls'}
            </i>
          </button>
        ))}
      </div>
      <section className="inspector">
        <SectionTitle
          title={repo(g.repository)}
          aside={
            <button className="text" onClick={() => go('Live activity', { session: key })}>
              Timeline <Icon name="arrow" />
            </button>
          }
        />
        <p className="mono">
          {g.agent || 'Mixed agents'} / {short(key)} · {occupied(g, s.loaded)}
        </p>
        <div className="facts">
          <Measure title={g.opened ? 'Started' : 'First observed'} value={stamp(g.opened || g.first)} />
          <Measure title={ended ? 'Ended' : 'Last observed'} value={stamp(g.ended || g.last)} />
          <Measure title="Observed span" value={ms(total)} />
          <Measure title="Tool calls" value={number(g.tools)} />
          <Measure title="Reported failures" value={number(g.failure)} />
          <Measure title="Largest gap" value={largest ? ms(largest) : '—'} />
          <Measure title="Agent tokens" value={number(g.tokens)} />
          <Measure title="Parent session" value={parent ? short(parent) : '—'} />
        </div>
        {operations.length ? (
          <div className="timeline" aria-label="Tool timings across the selected interval">
            {operations.map((e) => {
              const end = Math.min(100, (100 * (e.at - (g.first || 0))) / total),
                begin = Math.max(0, end - (100 * (e.data.durationMs || 0)) / total)
              const caption = [
                time(e.at),
                titleOf(e),
                e.data.durationMs != null ? ms(e.data.durationMs) : 'Untimed',
                e.data.outcome || 'Unreported',
              ].join(' · ')
              return (
                <button
                  key={e.sequence}
                  onClick={() => ctx.select(e)}
                  title={caption}
                  aria-label={caption}
                  className={e.data.outcome || 'unknown'}
                  style={{ left: Math.min(99, begin) + '%', width: Math.max(0.4, end - begin) + '%' }}
                />
              )
            })}
          </div>
        ) : (
          <p className="minor">
            {g.tools
              ? 'Tool timings unavailable in this part of the session.'
              : 'This session has lifecycle events only. No tool calls were observed.'}
          </p>
        )}
        <small>
          Gaps mean no observations. Recent means an event arrived within five minutes. Totals use the
          selected period. The trail below shows up to 500 records from the session.
        </small>
        {!practice && (
          <form
            className="mark"
            onSubmit={(e) => {
              e.preventDefault()
              save(key, label.trim() || 'Session ' + short(key))
              rename('')
            }}
          >
            <input
              placeholder="Bookmark this session"
              maxLength={72}
              aria-label="Bookmark title"
              value={label}
              onChange={(e) => rename(e.target.value)}
            />
            <button>
              <Icon name="bookmark" />
              Bookmark
            </button>
          </form>
        )}
        {message && <p role="alert">{message}</p>}
        {entries.map((e, i) => (
          <div className="trail" key={e.sequence}>
            {!!i && e.at - entries[i - 1].at > 60000 && (
              <small>Gap · {ms(e.at - entries[i - 1].at)}</small>
            )}
            <button type="button" onClick={() => ctx.select(e)}>
              <time>{time(e.at)}</time>
              <i className={'pin ' + (e.data.outcome || '')} />
              <b>{titleOf(e)}</b>
              <span>{e.data.tool || e.data.agent}</span>
              <em className={e.data.outcome === 'failure' ? 'bad' : ''}>
                {e.data.tool ? stateOf(e) : ''}
              </em>
              <code>{ms(e.data.durationMs)}</code>
            </button>
          </div>
        ))}
      </section>
    </div>
  )
}
function Tools({ ctx }: { ctx: Context }) {
  const { s, go, select } = ctx
  const [by, set] = useState<'tools' | 'categories' | 'agents'>('categories')
  const rows = s[by]
  const complete = s.page.items.filter((e) => e.data.phase === 'PostToolUse'),
    slow = complete
      .filter((e) => e.data.durationMs != null)
      .sort((a, b) => b.data.durationMs! - a.data.durationMs!)
      .slice(0, 6)
  const failed = new Map<string, Entry>(),
    pairs = new Map<string, number>(),
    retried: { prev: Entry; next: Entry }[] = [],
    preceding = new Map<string, Entry>()
  for (const e of complete.slice().sort((x, y) => x.at - y.at || x.sequence - y.sequence)) {
    if (!e.session) continue
    const id = e.session + ':' + e.repository,
      prev = preceding.get(id)
    if (prev) {
      const key = titleOf(prev) + ' → ' + titleOf(e)
      pairs.set(key, (pairs.get(key) || 0) + 1)
    }
    const slot = id + ':' + (e.data.category || e.data.tool || '')
    const failure = failed.get(slot)
    if (failure) {
      retried.push({ prev: failure, next: e })
      failed.delete(slot)
    }
    if (e.data.outcome === 'failure') failed.set(slot, e)
    preceding.set(id, e)
  }
  const direct = s.series.filter((x) => x.measured).length <= 3 && s.summary.count <= s.page.items.length
  const trend = direct
    ? complete
        .filter((e) => e.data.durationMs != null)
        .sort((a, b) => a.at - b.at)
        .map((e) => ({
          key: String(e.sequence),
          averageMs: e.data.durationMs!,
          first: e.at,
          last: e.at,
        }))
    : s.series
        .slice()
        .sort((a, b) => +a.key - +b.key)
        .filter((v) => v.measured)
  const repeated = [...pairs.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  return (
    <>
      <SectionTitle
        title="Tool performance"
        aside={
          <div className="seg">
            {(['categories', 'tools', 'agents'] as const).map((v, i) => (
              <button key={v} aria-pressed={by === v} onClick={() => set(v)}>
                {['Operation', 'Tool', 'Agent'][i]}
              </button>
            ))}
          </div>
        }
      />
      <div className="matrix">
        <div className="matrix-row">
          <small>Name</small>
          <small>Calls</small>
          <small>Failed</small>
          <small>Timed</small>
          <small>Mean</small>
          <small>Slowest</small>
        </div>
        {rows.map((v) => (
          <button
            key={v.key}
            className="matrix-row"
            onClick={() =>
              go('Live activity', {
                [by === 'tools' ? 'tool' : by === 'agents' ? 'agent' : 'category']: v.key,
              })
            }
          >
            <b>{v.key}</b>
            <span>{number(v.tools)}</span>
            <span className={v.failure ? 'bad' : ''}>{number(v.failure)}</span>
            <span>{number(v.measured)}</span>
            <span>{ms(v.averageMs)}</span>
            <span>{ms(v.maxMs)}</span>
          </button>
        ))}
      </div>
      <div className="details-line">
        <Measure title="Median" value={ms(s.durations.p50)} />
        <Measure title="p95" value={ms(s.durations.p95)} />
        <Measure title="p99" value={ms(s.durations.p99)} />
        <Measure title="MCP calls" value={number(s.summary.mcp)} />
      </div>
      <div className="split lower">
        <section>
          <SectionTitle
            title="Slowest observed"
            hint={'latest ' + number(s.page.items.length) + ' events'}
          />
          <EventRows ctx={ctx} rows={slow} />
          {!slow.length && <small>No measured operations.</small>}
          <SectionTitle title="Possible retries" hint="Next attempt in the same session and category" />
          {retried.length ? (
            retried
              .slice(-8)
              .reverse()
              .map(({ prev, next }) => (
                <button key={prev.sequence} className="retry" onClick={() => select(next)}>
                  <time>{time(prev.at)}</time>
                  <b>{titleOf(next)}</b>
                  <span className="bad">Failed</span>
                  <Icon name="arrow" />
                  <span>{stateOf(next)}</span>
                </button>
              ))
          ) : (
            <small>No same-category attempts after a failed operation in this sample.</small>
          )}
        </section>
        <section className="sequences">
          <SectionTitle title="Repeated sequences" />
          {!repeated.length && <p>No repeated pairs in this sample.</p>}
          {repeated.map(([key, n]) => (
            <Measure key={key} title={key} value={number(n)} />
          ))}
          <small>
            Adjacent categories in the same session, from the latest {s.page.items.length} records.
            Command text is never collected.
          </small>
          <SectionTitle title="Duration trend" />
          <div className="trend">
            {trend.map((v) => (
              <button
                key={v.key}
                title={stamp(v.first) + ' · ' + ms(v.averageMs) + (direct ? '' : ' mean')}
                style={{
                  height:
                    Math.max(
                      4,
                      (100 * (v.averageMs || 0)) / Math.max(1, ...trend.map((e) => e.averageMs || 0)),
                    ) + '%',
                }}
                onClick={() => go('Live activity', {}, { from: v.first!, to: v.last! + 1 })}
              />
            ))}
          </div>
          <small>
            {trend.length
              ? direct
                ? 'Duration per timed call, oldest first.'
                : 'Mean time per observed interval, oldest first.'
              : 'Waiting for measured calls.'}
          </small>
        </section>
      </div>
    </>
  )
}

function Calendar({ ctx, filters }: { ctx: Context; filters: Filters }) {
  const { s, practice, go } = ctx
  const [chosen, set] = useState(midnight(Date.now())),
    [hours, select] = useState<Group[]>([]),
    [error, tell] = useState('')
  const now = Date.now(),
    first = midnight(now, -181),
    offset = (new Date(first).getDay() + 6) % 7
  const days = Array.from({ length: 182 + offset }, (_, i) => midnight(first, i - offset))
  const peak = Math.max(1, ...s.days.map((v) => v.count)),
    level = (n: number) => (n ? Math.min(4, Math.ceil(Math.sqrt(n / peak) * 4)) : 0)
  const cell = (at: number) => s.days.find((g) => g.key === dateKey(at))
  useEffect(() => {
    let alive = true
    read<{ groups: Group[] }>(practice, 'hours', {
      ...activeFilters(filters),
      from: chosen,
      to: midnight(chosen, 1),
    }).then(
      (v) => {
        if (alive) select(v.groups)
      },
      (e) => {
        if (alive) tell(String(e))
      },
    )
    return () => {
      alive = false
    }
  }, [chosen, s.loaded])
  const hourly = Math.max(1, ...hours.map((v) => v.count))
  return (
    <>
      <SectionTitle title="Activity calendar" hint="26 weeks · local time" />
      <div className="calendar-wrap">
        <div className="calendar">
          <div className="weekdays">
            {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
          <div className="heat">
            {days.map((at, i) => {
              if (i < offset) return <div key={i} />
              const count = cell(at)?.count || 0,
                label = dayLabel(at) + ' · ' + number(count) + ' events'
              return (
                <button
                  key={i}
                  title={label}
                  aria-label={label}
                  data-level={level(count)}
                  aria-pressed={chosen === at}
                  onClick={() => set(at)}
                >
                  {i % 7 === 0 && new Date(at).getDate() <= 7 && (
                    <small>{new Date(at).toLocaleDateString(undefined, { month: 'short' })}</small>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="heat-key">
        <small>Fewer</small>
        {[0, 1, 2, 3, 4].map((v) => (
          <i key={v} data-level={v} />
        ))}
        <small>More</small>
      </div>
      <p className="minor">
        Each square counts retained agent observations, including session boundaries, tool starts and
        completions. Activity measures agent traffic. It says nothing about a person’s productivity. Days
        outside retention may be blank.
      </p>
      <SectionTitle
        title={dayLabel(chosen)}
        hint={number(cell(chosen)?.count || 0) + ' observations'}
        aside={
          <button
            className="text"
            onClick={() => go('Live activity', {}, { from: chosen, to: midnight(chosen, 1) })}
          >
            Inspect day <Icon name="right" />
          </button>
        }
      />
      {error && <p>{error}</p>}
      <div className="hours">
        {Array.from({ length: 24 }, (_, i) => {
          const h = String(i).padStart(2, '0'),
            v = hours.find((g) => g.key.endsWith(' ' + h)),
            from = new Date(chosen).setHours(i)
          return (
            <button
              key={i}
              aria-label={h + ' o’clock · ' + (v?.count || 0) + ' events'}
              title={h + ':00 · ' + number(v?.count || 0) + ' events'}
              onClick={() => go('Live activity', {}, { from, to: from + hour })}
            >
              <i style={{ height: Math.max(1, (100 * (v?.count || 0)) / hourly) + '%' }} />
              <small>{h}</small>
            </button>
          )
        })}
      </div>
    </>
  )
}
type Command = Parameters<typeof lab.gateway.configure>[0]
type Configure = (request: Command) => void
function Repository({
  ctx,
  alias,
  manage,
}: {
  ctx: Context
  alias: (key: string, name: string) => void
  manage: Configure
}) {
  const { s, repo, go, practice } = ctx
  const keys = Array.from(
    new Set([
      ...s.repos.map((r) => r.key),
      ...s.info.integrations.map((r) => r.id),
      ...s.allRepos.map((v) => v.key),
    ]),
  )
  const [pick, choose] = useState(''),
    [label, rename] = useState(''),
    [stats, set] = useState<Group[]>([]),
    [trend, graph] = useState<Group[]>([]),
    [issue, tell] = useState('')
  const key = keys.includes(pick) ? pick : keys[0]
  const g = s.repos.find((v) => v.key === key),
    link = s.info.integrations.find((r) => r.id === key)
  useEffect(() => {
    if (!key) return
    let alive = true
    const input = { ...s.range, repository: key }
    void Promise.all([
      read<{ groups: Group[] }>(practice, 'categories', input),
      read<{ groups: Group[] }>(practice, 'buckets', { ...input, bucketMs: s.bucketMs }),
    ]).then(
      ([a, b]) => {
        if (!alive) return
        set(a.groups)
        graph(b.groups)
      },
      (e) => {
        if (alive) tell(String(e))
      },
    )
    return () => {
      alive = false
    }
  }, [s.loaded, key])
  if (!key)
    return (
      <Empty title="No repositories yet">
        <button onClick={() => go('Integrations')}>Connect a repository</button>
      </Empty>
    )
  const known = (g?.failure || 0) + (g?.success || 0)
  return (
    <div className="explorer">
      <div className="picker">
        <SectionTitle title="Checkouts" hint={number(keys.length)} />
        {keys.map((k) => (
          <button
            key={k}
            aria-current={k === key}
            onClick={() => {
              choose(k)
              rename('')
            }}
          >
            <span>
              <b>{repo(k)}</b>
              <small>{stamp(s.allRepos.find((v) => v.key === k)?.last)}</small>
            </span>
            <i>{number(s.repos.find((v) => v.key === k)?.tools || 0)} calls</i>
          </button>
        ))}
      </div>
      <section className="inspector">
        <SectionTitle
          title={repo(key)}
          aside={
            <button onClick={() => go('Live activity', { repository: key })}>
              Inspect <Icon name="arrow" />
            </button>
          }
        />
        <p className="mono">
          {key} · {link?.status || 'History only'}
        </p>
        {!practice && (
          <form
            className="mark"
            onSubmit={(e) => {
              e.preventDefault()
              alias(key, label.trim())
              rename('')
            }}
          >
            <input
              placeholder="Local display name"
              aria-label="Local display name"
              value={label}
              maxLength={54}
              onChange={(e) => rename(e.target.value)}
            />
            <button>Save name</button>
          </form>
        )}
        <div className="facts">
          <Measure title="Sessions" value={number(g?.sessions || 0)} />
          <Measure
            title="Recent sessions"
            value={
              s.sessions.filter((e) => e.repository === key && occupied(e, s.loaded) === 'Recent').length
            }
          />
          <Measure
            title="Failures / known"
            value={known ? ((100 * (g?.failure || 0)) / known).toFixed(1) + '%' : '—'}
          />
          <Measure title="Confirmed file changes" value={number(g?.files)} />
          <Measure
            title="Last event"
            value={stamp(s.allRepos.find((r) => r.key === key)?.last ?? g?.last)}
          />
          <Measure title="Slowest observed" value={ms(g?.maxMs)} />
        </div>
        {issue && <p>{issue}</p>}
        {g && (
          <Histogram
            {...ctx}
            s={{
              ...s,
              summary: g,
              page: { ...s.page, items: s.page.items.filter((e) => e.repository === key) },
              series: trend,
            }}
            go={(v, f, t) => go(v, { ...f, repository: key }, t)}
          />
        )}
        <SectionTitle title="Operation mix" />
        {stats.map((v) => (
          <button
            key={v.key}
            className="ranking"
            onClick={() => go('Live activity', { repository: key, category: v.key })}
          >
            <span>{v.key}</span>
            <Meter value={v.tools} max={g?.tools || 1} />
            <b>{number(v.tools)}</b>
          </button>
        ))}
        {link && !practice && (
          <div className="actions">
            <button
              onClick={() => manage({ command: link.enabled ? 'pause' : 'resume', repository: key })}
            >
              {link.enabled ? 'Pause' : 'Resume'}
            </button>
            <button onClick={() => go('Integrations')}>Manage integration</button>
            <button className="danger" onClick={() => manage({ command: 'remove', repository: key })}>
              Remove
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
function Connections({ ctx, manage, open }: { ctx: Context; manage: Configure; open: () => void }) {
  const { s, practice } = ctx
  const info = s.info
  return (
    <>
      <SectionTitle
        title="Repository hooks"
        hint={(info.profile === 'Work' ? 'Browser' : info.profile) + ' · ' + info.integrations.length + ' configured'}
        aside={
          !practice && (
            <button className="primary" onClick={open}>
              <Icon name="plus" />
              Connect repository
            </button>
          )
        }
      />
      <p className="minor">
        Each Git checkout has a separate connection. Lab stores an encrypted backup before changing the
        project’s hooks. Other repositories and your global settings stay untouched.
      </p>
      {!info.integrations.length && (
        <Empty
          title="Choose one checkout to start"
          body="You can review exactly what leaves the hook before installing it."
        />
      )}
      {info.integrations.map((r) => (
        <article className="connection" key={r.id}>
          <div className="line">
            <Icon name="Repositories" size={19} />
            <strong>{ctx.repo(r.id)}</strong>
            <small>
              {r.agent} · {short(r.id)}
            </small>
            <span className="end">{r.status === 'Receiving' ? 'Connected' : r.status}</span>
          </div>
          <div className="facts">
            <Measure
              title="Project hooks"
              value={practice ? 'Examples' : r.installed ? 'Installed' : 'Check required'}
            />
            <Measure title="Last event" value={stamp(r.last)} />
            <Measure title="Collection" value={r.files ? 'Metadata + file names' : 'Metadata only'} />
            <Measure title="Pending / rejected" value={number(r.queued) + ' / ' + number(r.dead)} />
          </div>
          {!practice && (
            <>
              <div className="actions">
                {(['test', r.enabled ? 'pause' : 'resume', 'repair', 'remove'] as const).map(
                  (command) => (
                    <button
                      key={command}
                      className={command === 'remove' ? 'danger' : ''}
                      onClick={() => manage({ command, repository: r.id })}
                    >
                      {command.slice(0, 1).toUpperCase() + command.slice(1)}
                    </button>
                  ),
                )}
              </div>
              <details>
                <summary>Exclude tools</summary>
                <p className="minor">
                  Excluded tool calls leave no record in new observations. Other session events can still
                  arrive.
                </p>
                <div className="actions">
                  {[
                    'Shell',
                    'Patch',
                    'MCP',
                    'Read',
                    'Search',
                    'Web search',
                    'Plan',
                    'Terminal input',
                    'Agent',
                    'Other tool',
                  ].map((t) => (
                    <button
                      key={t}
                      aria-pressed={r.excluded.includes(t)}
                      onClick={() =>
                        manage({
                          command: 'exclude',
                          repository: r.id,
                          tools: r.excluded.includes(t)
                            ? r.excluded.filter((x) => x !== t)
                            : [...r.excluded, t],
                        })
                      }
                    >
                      {r.excluded.includes(t) ? 'Excluded · ' : ''}
                      {t}
                    </button>
                  ))}
                </div>
              </details>
            </>
          )}
        </article>
      ))}
      {!practice && (
        <aside className="note">
          <Icon name="shield" />
          <div>
            <b>Approve the local hooks in Codex</b>
            <p>
              Review LabGateway in Codex Desktop under Settings → Coding → Hooks, or use{' '}
              <code>/hooks</code> in the CLI. Test checks the helper and files. Check Live activity for a
              new event from your session to confirm delivery.
            </p>
          </div>
        </aside>
      )}
    </>
  )
}

function Controls({ ctx, manage, demo }: { ctx: Context; manage: Configure; demo: () => void }) {
  const { s, practice } = ctx,
    info = s.info
  const [days, set] = useState(info.days),
    [repository, pick] = useState('')
  const choices = Array.from(
    new Set([...s.allRepos.map((r) => r.key), ...info.integrations.map((r) => r.id)]),
  )
  return (
    <section className="controls">
      <SectionTitle title="Local activity store" hint={info.profile==='Work' ? 'Browser' : info.profile} />
      <div className="facts">
        <Measure title="Records including changes" value={number(info.rows)} />
        <Measure
          title="Logical size"
          value={practice ? 'In memory' : (info.bytes / 1048576).toFixed(2) + ' MB'}
        />
        <Measure title="Retention" value={info.days + ' days'} />
        <Measure
          title="Service"
          value={
            practice ? 'Practice' : info.paused ? 'Suspended' : info.enabled ? 'Enabled' : 'Disabled'
          }
        />
      </div>
      <div className="preference">
        <div>
          <h3>Practice workspace</h3>
          <p>
            Explore fictional sessions in memory. Practice data is never saved or combined with observed
            activity.
          </p>
        </div>
        <button onClick={demo}>{practice ? 'Clear practice data' : 'Explore practice data'}</button>
      </div>
      {!practice && (
        <>
          <div className="preference">
            <div>
              <h3>Collection</h3>
              <p>
                Suspending stops incoming events and external requests. Saved activity stays available
                here.
              </p>
            </div>
            <button
              disabled={!info.enabled}
              onClick={() => manage({ command: info.paused ? 'resume' : 'pause' })}
            >
              {info.paused ? 'Resume service' : 'Suspend service'}
            </button>
          </div>
          <div className="preference">
            <div>
              <h3>Retention</h3>
              <p>
                Older records expire automatically. Lab also limits total storage. Reducing this period
                erases records outside it.
              </p>
            </div>
            <div className="line">
              <input
                aria-label="Days to keep records"
                type="number"
                value={days}
                min={1}
                max={info.maximum}
                onChange={(e) => set(+e.target.value)}
              />
              days
              <button
                disabled={
                  days === info.days || !Number.isInteger(days) || days < 1 || days > info.maximum
                }
                onClick={() => manage({ command: 'retention', days })}
              >
                Apply
              </button>
            </div>
          </div>
          <div className="preference">
            <div>
              <h3>Sanitized report</h3>
              <p>
                Export aggregate activity and daily counts. Session IDs, tool inputs and repository paths
                stay out of the report.
              </p>
            </div>
            <button onClick={() => manage({ command: 'export' })}>
              <Icon name="export" />
              Save report
            </button>
          </div>
          <div className="preference">
            <div>
              <h3>Delete activity</h3>
              <p>
                Clear selected history or open a single event to delete it. Use Integrations to stop
                future collection.
              </p>
            </div>
            <div className="line">
              <select
                value={repository}
                onChange={(e) => pick(e.target.value)}
                aria-label="History to delete"
              >
                <option value="" disabled>
                  Choose history
                </option>
                <option value="*">All history</option>
                {choices.map((id) => (
                  <option key={id} value={id}>
                    {ctx.repo(id)}
                  </option>
                ))}
              </select>
              <button
                className="danger"
                disabled={repository !== '*' && !choices.includes(repository)}
                onClick={() =>
                  manage({ command: 'clear', ...(repository === '*' ? {} : { repository }) })
                }
              >
                Review deletion
              </button>
            </div>
          </div>
          <div className="preference">
            <div>
              <h3>What is collected</h3>
              <p>
                Time, agent, event type, private session and operation identifiers, category, duration
                where measurable and explicit results. File names require a separate choice. No
                credentials, source, prompts or raw tool responses.
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const node = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = node.current
    el?.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={node}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="sheet-head">
        <h2>{title}</h2>
        <button aria-label="Close dialog" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
function EventDetail({
  ctx,
  e,
  close,
  manage,
}: {
  ctx: Context
  e: Entry
  close: () => void
  manage: Configure
}) {
  const d = e.data
  const prior = ctx.s.page.items.find(
    (v) => v.data.phase === 'PreToolUse' && v.correlation === e.correlation && v.session === e.session,
  )
  return (
    <Sheet title={titleOf(e)} close={close}>
      <div className="facts">
        <Measure title="Agent" value={d.agent} />
        <Measure title="Event type" value={d.phase} />
        <Measure title="Repository" value={ctx.repo(e.repository)} />
        <Measure title="Session" value={short(e.session)} />
        <Measure title="Observed" value={stamp(e.at)} />
        <Measure title="Received" value={stamp(e.receivedAt)} />
        {d.tool && (
          <>
            <Measure title="Outcome" value={stateOf(e)} />
            <Measure title="Duration" value={ms(d.durationMs)} />
            <Measure title="Evidence" value={d.evidence || 'Not reported'} />
            <Measure title="Exit status" value={number(d.exitCode)} />
          </>
        )}
        {d.tests != null && (
          <>
            <Measure title="Tests reported" value={number(d.tests)} />
            <Measure title="Failed tests" value={number(d.failedTests)} />
          </>
        )}
        {d.files != null && <Measure title="Files referenced" value={number(d.files)} />}
        {d.references && <Measure title="Approved names" value={d.references.join(', ')} />}
      </div>
      {prior && d.phase === 'PostToolUse' && (
        <p className="minor">
          Matched start at {time(prior.at)}. Observed duration can include hook scheduling.
        </p>
      )}
      <details>
        <summary>Inspect collected fields</summary>
        <pre>{JSON.stringify({ sequence: e.sequence, correlation: e.correlation, ...d }, null, 2)}</pre>
      </details>
      <div className="actions">
        {e.session && (
          <button
            className="primary"
            onClick={() => {
              close()
              ctx.go('Sessions', { session: e.session! })
            }}
          >
            View session <Icon name="right" />
          </button>
        )}
        {!ctx.practice && (
          <button
            className="danger"
            onClick={() => {
              close()
              manage({ command: 'clear', sequence: e.sequence })
            }}
          >
            Delete record
          </button>
        )}
      </div>
    </Sheet>
  )
}
function Setup({ close, manage, work }: { close: () => void; manage: Configure; work: boolean }) {
  const [files, include] = useState(false)
  const [agent, pick] = useState<'Codex' | 'Claude Code' | 'Antigravity' | 'Copilot'>('Codex')
  return (
    <Sheet title="Connect a Git repository" close={close}>
      {!work && (
        <label className="line">
          Development tool{' '}
          <select
            aria-label="Development tool"
            value={agent}
            onChange={(e) => {
              include(false)
              pick(e.target.value as typeof agent)
            }}
          >
            <option>Codex</option>
            <option value="Claude Code">Claude Code · preview</option>
            <option value="Copilot">GitHub Copilot CLI · preview</option>
            <option value="Antigravity">Antigravity · preview</option>
          </select>
        </label>
      )}
      <aside className="note">
        <Icon name="shield" />
        <div>
          <b>
            {agent} · {work ? 'Browser' : 'Desktop'}
          </b>
          <p>
            Lab adds local hooks only to the checkout you choose. It saves the existing configuration
            first. No additional model requests.
          </p>
        </div>
      </aside>
      <h3>What Pulse will see</h3>
      <div className="example">
        <time>14:32:18</time>
        <Icon name="Tests" />
        <b>Tests</b>
        <span>3 passed</span>
        <code>481 ms</code>
      </div>
      <small>
        Example only. Timing, outcome and test counts depend on the hook response. Session IDs are
        pseudonymous. No raw commands, prompts, code, environment or output.
      </small>
      {!work && agent === 'Codex' && (
        <label className="opt">
          <input type="checkbox" checked={files} onChange={(e) => include(e.target.checked)} />
          Include selected patch file names. Names may reveal project details.
        </label>
      )}
      <p>
        Observation continues when this window is closed. Review the final path in Lab and keep this
        project file local.{' '}
        {agent === 'Codex' ? (
          <>
            Approve this checkout’s helper in Codex with <code>/hooks</code>.
          </>
        ) : (
          'Preview adapter tested with sample payloads. Review the project hooks in your agent, start a new session and check for the first observation.'
        )}
      </p>
      <div className="actions">
        <button onClick={close}>Cancel</button>
        <button
          className="primary"
          onClick={() => {
            close()
            manage({ command: 'connect', name: 'development.event', files, agent })
          }}
        >
          Choose repository <Icon name="arrow" />
        </button>
      </div>
    </Sheet>
  )
}
function Welcome({ open, demo, preview }: { open: () => void; demo: () => void; preview: boolean }) {
  return (
    <div className="welcome">
      <div className="hero">
        <div className="hero-illustration" aria-hidden="true">
          <div>
            <Icon name="Repositories" size={35} />
          </div>
          <i />
          <span>
            <Emblem />
          </span>
          <i />
          <div>
            <Icon name="Sessions" size={35} />
          </div>
        </div>
        <h2>{preview ? 'Try a development event' : 'Follow a coding session'}</h2>
        <p>
          {preview
            ? 'Send a development.event fixture from Studio’s Gateway panel. Preview records are isolated from your checkouts.'
            : 'Connect one Git checkout to watch Codex work, see tests fail and recover, and pick up the trail after a break.'}
        </p>
        <div className="actions">
          {!preview && (
            <button className="primary" onClick={open}>
              <Icon name="addRepo" />
              Connect repository
            </button>
          )}
          <button onClick={demo}>
            Explore practice data <Icon name="right" />
          </button>
        </div>
        <small>
          <Icon name="shield" size={14} /> Local by default · No prompts, commands or source
        </small>
      </div>
    </div>
  )
}

function App() {
  const [view, viewAs] = useState<Section>('Overview'),
    [period, choose] = useState<Period>('Today'),
    [filters, filter] = useState<Filters>(clean)
  const [start, a] = useState(dateKey(Date.now() - day)),
    [end, b] = useState(dateKey(Date.now())),
    [zoom, setZoom] = useState<WindowRange | null>(null)
  const [practice, practiceAs] = useState<Practice | null>(null),
    [s, show] = useState<Snapshot | null>(null),
    [frozen, freeze] = useState(false),
    [waiting, notify] = useState(false)
  const [issue, warn] = useState(''),
    [notice, tell] = useState(''),
    [working, busy] = useState(false),
    [setup, open] = useState(false),
    [entry, select] = useState<Entry | null>(null),
    [revision, refresh] = useState(0)
  const [aliases, label] = useState<Record<string, string>>({})
  const [remembered, remember] = useState<Record<string, string> | null>(null)
  const main = useRef<HTMLElement>(null),
    held = useRef(false),
    atTop = useRef(true)
  const isSetup = view === 'Integrations' || view === 'Data controls'
  const go: Go = (next, extra, bounds) => {
    viewAs(next)
    filter(
      extra
        ? { ...filters, ...extra }
        : { ...clean, repository: filters.repository, agent: filters.agent },
    )
    if (bounds) setZoom(bounds)
    if (next === 'Repositories' || next === 'Integrations' || next === 'Data controls') filter(clean)
    if (next === 'Overview' || isSetup) setZoom(null)
    main.current?.scrollTo(0, 0)
    atTop.current = true
    freeze(false)
    select(null)
  }
  const release = () => {
    main.current?.scrollTo(0, 0)
    atTop.current = true
    freeze(false)
    notify(false)
    refresh((v) => v + 1)
  }
  const demo = () => {
    practiceAs(practice ? null : practiceData())
    show(null)
    choose('Today')
    go('Overview')
    filter(clean)
    tell(practice ? 'Practice cleared. Your observations are unchanged.' : '')
  }
  const repo = s
    ? repositoryLabels(s.info, practice ? {} : aliases, practice ? {} : remembered || {})
    : short
  useEffect(() => {
    let alive = true
    void Promise.all([
      lab.settings.get<Record<string, string>>('checkoutNames'),
      lab.settings.get<Record<string, string>>('repositoryNames'),
    ]).then(
      ([saved, names]) => {
        if (!alive) return
        label(saved || {})
        remember(names || {})
      },
      () => tell('Could not load local checkout names.'),
    )
    return () => {
      alive = false
    }
  }, [])
  // On older hosts the live integration is the only source of the checkout label.
  // Keep the label separate from a user's alias. Never cache a path or a practice name.
  useEffect(() => {
    if (!s || practice || !remembered || s.info.simulated) return
    const next = { ...remembered }
    const present = new Set(s.allRepos.map((r) => r.key))
    for (const r of s.info.integrations) {
      present.add(r.id)
      next[r.id] = r.name
    }
    if (s.info.rows === 0 || s.completeRepositoryList) {
      for (const id of Object.keys(next)) if (!present.has(id)) delete next[id]
    }
    if (JSON.stringify(remembered) === JSON.stringify(next)) return
    remember(next)
    void lab.settings
      .set('repositoryNames', next)
      .catch(() => tell('Could not save local checkout names.'))
  }, [s, practice, remembered])
  useEffect(() => {
    const move = (e: KeyboardEvent) => {
      if (
        (e.target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        if (frozen) release()
        else freeze(true)
      }
      if (e.key === '/' && !isSetup) {
        e.preventDefault()
        go('Live activity')
        setTimeout(
          () => main.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus(),
          90,
        )
      }
      if (/^[1-8]$/.test(e.key)) go(views[Number(e.key) - 1])
    }
    window.addEventListener('keydown', move)
    return () => window.removeEventListener('keydown', move)
  }, [filters, frozen, view])
  held.current = frozen || !!entry || setup
  useEffect(() => {
    let alive = true,
      reading = false,
      again = false,
      timer: ReturnType<typeof setTimeout> | undefined
    const readNow = async () => {
      if (!alive) return
      if (reading) {
        again = true
        return
      }
      reading = true
      try {
        const selected = zoom || range(period, start, end)
        if (span(selected) < 1 || span(selected) > 367 * day)
          throw Error('Choose a start before the end and at most one year.')
        const result = await loadView(practice, selected, filters, view)
        if (alive) {
          show(result)
          warn('')
          notify(false)
        }
      } catch (e) {
        if (alive) warn(e instanceof Error ? e.message : 'Could not read the local activity service.')
      } finally {
        reading = false
        if (again && alive) {
          again = false
          request()
        }
      }
    }
    const request = () => {
      if (!alive || practice) return
      if (held.current || !atTop.current) {
        notify(true)
        return
      }
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined
          if (held.current || !atTop.current) notify(true)
          else void readNow()
        }, 450)
    }
    void readNow()
    const off = lab.events.subscribe((event) => {
      if (event === 'gateway') request()
    })
    const focus = lab.app.on('focus', request)
    const intervalId = setInterval(() => {
      if (
        !document.hidden &&
        !held.current &&
        atTop.current &&
        !practice &&
        ['1 hour', '15 min', 'Today'].includes(period)
      )
        request()
    }, 60000)
    return () => {
      alive = false
      off()
      focus()
      clearTimeout(timer)
      clearInterval(intervalId)
    }
  }, [view, period, start, end, zoom, filters, practice, revision])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => tell(''), 8000)
    return () => clearTimeout(id)
  }, [notice])
  const manage: Configure = async (request) => {
    if (working || practice) return
    if (lab.env.preview) {
      tell('Install this app to configure real integrations.')
      return
    }
    busy(true)
    try {
      const v = await lab.gateway.configure<{
        message: string
        cancelled?: boolean
        repository?: string
      }>(request)
      tell(v.message)
      if (request.command === 'connect' && v.repository) go('Integrations')
      release()
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Review the connection in Lab.')
    } finally {
      busy(false)
    }
  }
  const save = async (session: string, name: string) => {
    try {
      await lab.gateway.action({ name: 'bookmarks.create', input: { label: name, session } })
      tell('Saved to Overview')
      refresh((v) => v + 1)
    } catch (e) {
      tell(String(e))
    }
  }
  const alias = async (key: string, value: string) => {
    const updated = { ...aliases, [key]: value }
    try {
      await lab.settings.set('checkoutNames', updated)
      label(updated)
      tell('Local display name saved')
    } catch (e) {
      tell(String(e))
    }
  }
  const empty = s && !s.info.rows && !s.info.integrations.length
  const scope = (extra: Partial<Filters>) => {
    filter({ ...filters, ...extra })
    release()
  }
  const ctx = s ? { s, repo, go, practice, select } : null
  const repos = Array.from(
    new Set([
      ...(s?.info.integrations || []).map((r) => r.id),
      ...(s?.allRepos || []).map((v) => v.key),
      ...(s?.repos || []).map((v) => v.key),
      filters.repository,
    ]),
  ).filter(Boolean)
  const flags = Object.entries(filters).filter(([k, v]) => v && !['repository', 'agent'].includes(k))
  const paused = frozen || waiting || s?.info.paused
  return (
    <div className="pulse">
      <nav aria-label="Developer Pulse">
        <div className="brand">
          <Emblem />
          <div>
            Developer <b>Pulse</b>
          </div>
        </div>
        {views.map((v, i) => (
          <Fragment key={v}>
            {i === 0 && <small>Observe</small>}
            {i === 3 && <small>Explore</small>}
            {i === 6 && <small>Manage</small>}
            <button
              key={v}
              title={v + ' · ' + (i + 1)}
              aria-label={v}
              aria-current={view === v ? 'page' : undefined}
              onClick={() => go(v)}
            >
              <Icon name={v} size={17} />
              <span>{v}</span>
              {i === 1 && !practice && s?.info.enabled && !paused && <i className="dot" />}
            </button>
          </Fragment>
        ))}
        <div className="profile">
          <Icon name="shield" />
          <div>
            <b>
              {practice ? 'Practice' : s?.info.profile==='Work' ? 'Browser' : s?.info.profile || 'Local'}
              {!practice && lab.env.preview ? ' preview' : ''}
            </b>
            <span>
              {practice
                ? 'In memory'
                : s?.info.paused
                  ? 'Suspended'
                  : s?.info.enabled
                    ? 'On this PC'
                    : 'Gateway off'}
            </span>
          </div>
        </div>
      </nav>
      <main
        ref={main}
        onScroll={(e) => {
          atTop.current = e.currentTarget.scrollTop < 35
        }}
      >
        <header>
          <h1>{view}</h1>
          <div className="end actions">
            {practice && (
              <button className="practice" onClick={demo}>
                Practice · Exit <Icon name="close" size={13} />
              </button>
            )}
            {!isSetup && !empty && (
              <>
                {view !== 'Repositories' && (
                  <select
                    value={filters.repository}
                    onChange={(e) => scope({ repository: e.target.value })}
                    aria-label="Repository"
                  >
                    <option value="">All repositories</option>
                    {repos.map((k) => (
                      <option key={k} value={k}>
                        {repo(k)}
                      </option>
                    ))}
                  </select>
                )}
                {view !== 'Repositories' && (
                  <select
                    aria-label="Agent"
                    value={filters.agent}
                    onChange={(e) => scope({ agent: e.target.value })}
                  >
                    <option value="">All agents</option>
                    {Array.from(
                      new Set(['Codex', ...(s?.agents || []).map((e) => e.key), filters.agent]),
                    )
                      .filter(Boolean)
                      .map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                  </select>
                )}
                {view !== 'Calendar' && (
                  <select
                    aria-label="Time range"
                    value={period}
                    onChange={(e) => {
                      choose(e.target.value as Period)
                      setZoom(null)
                      release()
                    }}
                  >
                    {periods.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                )}
                {!practice && (
                  <button
                    title="Pause the view or return to live activity · Space"
                    className={'live ' + (paused ? 'paused' : '')}
                    onClick={() => (frozen || waiting ? release() : freeze(true))}
                    disabled={s?.info.paused}
                  >
                    <i className="dot" />
                    {s?.info.paused
                      ? 'Suspended'
                      : frozen
                        ? 'Resume'
                        : waiting
                          ? 'New events'
                          : lab.env.preview
                            ? 'Preview'
                            : s?.info.enabled
                              ? 'Live'
                              : 'Saved'}
                    <Icon size={12} name={paused ? 'play' : 'pause'} />
                  </button>
                )}
              </>
            )}
          </div>
        </header>
        {period === 'Custom' && !isSetup && view !== 'Calendar' && (
          <div className="actions custom">
            <input
              type="date"
              aria-label="First day"
              value={start}
              onChange={(e) => {
                a(e.target.value)
                setZoom(null)
              }}
            />
            to
            <input
              type="date"
              aria-label="Last day"
              value={end}
              onChange={(e) => {
                b(e.target.value)
                setZoom(null)
              }}
            />
          </div>
        )}
        {!!(zoom || flags.length) && !isSetup && (
          <div className="actions tags">
            {zoom && (
              <button onClick={() => setZoom(null)}>
                {stamp(zoom.from)} – {time(zoom.to)}
                <Icon name="close" size={12} />
              </button>
            )}
            {flags.map(([k, v]) => (
              <button key={k} onClick={() => scope({ [k]: '' })}>
                {k} · {k === 'session' ? short(v) : v}
                <Icon name="close" size={12} />
              </button>
            ))}
            <button
              className="text"
              onClick={() => {
                filter(clean)
                setZoom(null)
                release()
              }}
            >
              Reset filters
            </button>
          </div>
        )}
        {issue && (
          <aside className="note alert" role="alert">
            <Icon name="warning" />
            <div>
              <b>Couldn’t load the selection</b>
              <p>{issue}</p>
            </div>
            <button className="end" onClick={release}>
              Retry
            </button>
          </aside>
        )}
        {!ctx && !issue && (
          <div className="loading" role="status">
            <Emblem />
            Reading local observations…
          </div>
        )}
        {ctx && s && (
          <div className="body">
            {!practice && s.info.simulated && (
              <div className="preview">Studio preview · isolated data</div>
            )}
            {view === 'Integrations' ? (
              <Connections ctx={ctx} manage={manage} open={() => open(true)} />
            ) : view === 'Data controls' ? (
              <Controls ctx={ctx} manage={manage} demo={demo} />
            ) : empty ? (
              <Welcome open={() => open(true)} demo={demo} preview={lab.env.preview} />
            ) : view === 'Live activity' ? (
              <Live ctx={ctx} filters={filters} change={scope} freeze={() => freeze(true)} />
            ) : view === 'Calendar' ? (
              <Calendar ctx={ctx} filters={filters} />
            ) : view === 'Repositories' ? (
              <Repository ctx={ctx} alias={alias} manage={manage} />
            ) : !s.summary.count ? (
              <Empty
                title={
                  s.info.rows ? 'No observations in this selection' : 'Waiting for the first session'
                }
                body={
                  s.info.rows
                    ? 'Choose a different interval or reset your filters.'
                    : 'Review project hooks in your agent (in Codex, use /hooks). Start a new session to see events here.'
                }
              >
                <div className="actions">
                  <button
                    onClick={() =>
                      s.info.rows
                        ? (choose('30 days'), filter(clean), setZoom(null), release())
                        : go('Integrations')
                    }
                  >
                    {s.info.rows ? 'Show 30 days' : 'Check integration'}
                  </button>
                  {!practice && <button onClick={demo}>Explore practice data</button>}
                </div>
              </Empty>
            ) : view === 'Sessions' ? (
              <Sessions ctx={ctx} save={save} />
            ) : view === 'Tools' ? (
              <Tools ctx={ctx} />
            ) : (
              <Overview ctx={ctx} />
            )}
            {!empty && !isSetup && (
              <footer>
                <span>
                  {practice
                    ? 'Fictional practice records'
                    : lab.env.preview
                      ? 'Isolated Studio data'
                      : 'Local observations'}{' '}
                  · {time(s.loaded)}
                </span>
                <span>Durations include hook overhead. — means unavailable.</span>
              </footer>
            )}
          </div>
        )}
        {ctx && entry && <EventDetail ctx={ctx} e={entry} close={() => select(null)} manage={manage} />}
        {setup && <Setup close={() => open(false)} manage={manage} work={s?.info.profile === 'Work'} />}
        {(working || notice) && (
          <div className="toast" role="status">
            {working ? 'Waiting for Lab…' : notice}
            {!working && (
              <button aria-label="Dismiss message" onClick={() => tell('')}>
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
