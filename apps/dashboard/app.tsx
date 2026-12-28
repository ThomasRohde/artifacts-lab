type Row = Record<string, unknown>
type View = Awaited<ReturnType<typeof lab.actions.list>>[number] & { kind: 'action' | 'dataset' }
type Link = Pick<View, 'kind' | 'name' | 'title' | 'version' | 'app' | 'provider'>
type Data = LabPublished<Row>
type Widget = { key: string; title: string; source?: Link; hide?: boolean; wide?: boolean }
type Stats = Awaited<ReturnType<typeof lab.system.resources>>
type Info = Awaited<ReturnType<typeof lab.system.info>>
type Value = { busy?: boolean; issue?: string; data?: Data; temporary?: boolean }
type Period = {
  name: string
  unit: string
  percent?: number
  remaining?: number
  used?: number
  unlimited?: boolean
  resetsAt?: string
}
type Meeting = { title: string; start: string; end: string; allDay?: boolean }
type Task = { title: string; done: boolean; due?: string }
type Agenda = { day: string; events: Meeting[]; tasks: Task[] }
type Metric = { service: string; observed: string; threshold: number; windows: Period[] }
type Digest = { day: string; summary: string; at: string }
type Note = { title: string; words: number; kind: string; at: string; format: string }
const known: Record<string, string[]> = {
  'dataset:quota.overview': ['AI allowances'],
  'action:brief.today': ['Morning briefing'],
  'dataset:brief.agenda': ['Meetings', 'Tasks'],
  'dataset:documents.recent': ['Recent documents'],
}
const signature = (v: Link) => v.kind + ':' + v.name
const code = (v: Link) => signature(v) + '@' + v.version + '#' + v.provider
const stock = (v: Link) =>
  v.version === 1 && Object.hasOwn(known, signature(v)) ? known[signature(v)] : null
const device: Widget = { key: 'device', title: 'This PC' }
const ref = (v: Link): Link => ({
  name: v.name,
  kind: v.kind,
  version: v.version,
  provider: v.provider,
  title: v.title,
  app: v.app,
})
const initial = (v: View): Widget[] =>
  (stock(v) || [v.title]).map((title, i) => ({
    key: code(v) + ':' + i,
    title,
    source: ref(v),
    wide: stock(v)?.[0] === 'Recent documents' || hasParams(v),
  }))
const short = (s: string, n = 64) => (s.length > n ? s.slice(0, n).trim() + '…' : s)
const date = (v: Date) =>
  [v.getFullYear(), v.getMonth() + 1, v.getDate()].map((x) => String(x).padStart(2, '0')).join('-')
const time = (v: string | number) =>
  new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
const dayname = (v: string | number) =>
  new Date(v).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })
const stamp = (v: string | number, now: Date) => (date(new Date(v)) === date(now) ? time(v) : dayname(v))
const field = (v: unknown) => typeof v === 'string'
const record = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
const valid = (s: string) => field(s) && Number.isFinite(Date.parse(s))
const clip = (n: number) => Math.min(100, Math.max(0, Math.round(n)))
const count = (n: number, s: string) => n + ' ' + s + (n === 1 ? '' : 's')
function checked(v: Link, rows: Row[]) {
  if (!stock(v) || !rows.length) return
  if (v.name !== 'documents.recent' && rows.length !== 1) throw Error('Choose a single published view.')
  const x = rows[0]
  const matches =
    v.name === 'brief.today'
      ? valid(x.day as string) && valid(x.at as string) && field(x.summary)
      : v.name === 'brief.agenda'
        ? valid(x.day as string) &&
          Array.isArray(x.events) &&
          x.events.every((t) => record(t) && field(t.title) && valid(t.start) && valid(t.end)) &&
          Array.isArray(x.tasks) &&
          x.tasks.every(
            (t) =>
              record(t) && field(t.title) && typeof t.done === 'boolean' && (!t.due || valid(t.due)),
          )
        : v.name === 'documents.recent'
          ? rows.every(
              (t) =>
                field(t.title) &&
                field(t.format) &&
                field(t.kind) &&
                Number.isFinite(t.words) &&
                valid(t.at as string),
            )
          : field(x.service) &&
            valid(x.observed as string) &&
            Number.isFinite(x.threshold) &&
            Array.isArray(x.windows) &&
            x.windows.every(
              (t) =>
                record(t) &&
                field(t.name) &&
                field(t.unit) &&
                ['percent', 'remaining', 'used'].every(
                  (k) => t[k] === undefined || Number.isFinite(t[k]),
                ) &&
                (!t.resetsAt || valid(t.resetsAt)),
            )
  if (!matches) throw Error('This provider returned an incompatible view. Choose a different source.')
}
const hasParams = (v: View) =>
  v.kind === 'action' && Object.keys((v.input.properties || {}) as Row).length > 0
const icons: Record<string, string> = {
  edit: 'M3 7h3m4 0h11M3 17h11m4 0h3M8 4v6m8 4v6',
  add: 'M12 5v14M5 12h14',
  refresh: 'M20 10a8 8 0 1 0-1.6 7M20 4v6h-6',
  open: 'M6 18 18 6M7 6h11v11',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
  tasks: 'M9 6h12M9 12h12M9 18h12M2 5l2 2 2-3m-4 8 2 2 2-3m-4 7 2 2 2-3',
  docs: 'M4 3h10l6 6v12H4zM14 3v6h6M8 13h8m-8 4h6',
  quota: 'M3 19V9m6 10V4m6 15V7m6 12v-6',
  pc: 'M3 4h18v13H3zM8 21h8m-4-4v4M6 11h3l2-4 3 7 2-3h2',
  brief: 'M3 5q5-2 9 1 4-3 9-1v15q-5-2-9 0-4-2-9 0V5m9 1v14',
  generic: 'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
  alert: 'M10 19a2 2 0 0 0 4 0M6 10a6 6 0 1 1 12 0c0 3 1 5 2 6H4c1-1 2-3 2-6',
  up: 'm5 14 7-7 7 7',
  down: 'm5 9 7 7 7-7',
  close: 'M6 6l12 12M6 18 18 6',
  check: 'M4 12l5 5L20 6',
}
function I({ name }: { name: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      width="17"
      height="17"
    >
      <path d={icons[name]} />
    </svg>
  )
}
function Skyline({ night }: { night: boolean }) {
  return (
    <svg className="vista" viewBox="0 0 420 150" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="mist" x1="0" x2="1">
          <stop stopColor="#282353" />
          <stop offset="1" stopColor="#282353" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor={night ? '#c5c6fd' : '#ffd78a'} />
          <stop offset="1" stopColor={night ? '#8366cb' : '#ff9992'} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bay" x2="0.15" y2="1">
          <stop stopColor="#fa9a9a" />
          <stop offset=".33" stopColor="#935fbc" />
          <stop offset="1" stopColor="#493479" />
        </linearGradient>
      </defs>
      <rect width="420" height="150" fill={night ? '#373375' : '#774b9f'} />
      <circle cx="298" cy="72" r="152" fill="url(#glow)" />
      <g fill="#f3e7ff">
        {[
          [145, 30, 1],
          [202, 60, 0.75],
          [359, 31, 1.3],
          [340, 12, 0.9],
          [391, 44, 0.8],
          [262, 18, 0.8],
          [240, 43, 1.1],
          [381, 22, 1],
          [192, 19, 1],
          [221, 42, 1.1],
        ].map(([x, y, r], i) => (
          <circle cx={x} cy={y} r={r} key={i} />
        ))}
      </g>
      <circle cx="298" cy="71" r="33" fill={night ? '#e6e2fc' : '#ffedb5'} />
      <path fill="#8762ae" d="M75 100 195 53 239 70 269 64 299 83 331 65 344 71 382 53 420 62V130H75Z" />
      <path
        fill="#5d4595"
        d="M95 105 165 61 197 80 239 71 263 82 293 88 336 77 363 71 402 47 420 35V107H95Z"
      />
      <path
        fill="#393579"
        d="M0 94 118 46 145 58 200 65 232 84 268 88 282 95 324 90 354 82 382 73 420 52V150H0Z"
      />
      <path fill="url(#bay)" d="M192 94H420V150H86Z" />
      <g stroke={night ? '#c5c6fd' : '#ffd9a1'} strokeLinecap="round" opacity=".8">
        <path d="M278 95h42m-35 3h22m-10 3h21m-47 4h29m-14 3h27m-30 6h8m-40-14h14m55 2h25m-86 10h17m21 6h20m-53 4h21" />
      </g>
      <path
        fill="#282758"
        d="M45 150V52L144 70 198 88 241 100 266 106 207 111 252 126 316 120 361 103 420 85V150Z"
      />
      <path fill="#191c46" d="M111 150 243 135 298 140 350 124 389 109 420 96V150Z" />
      {[
        [374, 112, 16],
        [385, 112, 32],
        [400, 110, 43],
        [410, 110, 23],
        [152, 101, 39],
        [168, 105, 24],
        [187, 108, 36],
        [200, 106, 20],
        [213, 110, 23],
        [222, 108, 16],
        [333, 137, 19],
        [349, 133, 26],
        [361, 130, 38],
      ].map(([x, y, h], i) => (
        <g
          key={i}
          transform={'translate(' + x + ' ' + y + ') scale(' + h / 30 + ')'}
          fill={i > 9 ? '#191c46' : '#282758'}
        >
          <path d="M-1 1V-4H-7L-3-12H-6L-2-18H-4L0-30L4-18H2L6-12H3L7-4H1V1Z" />
        </g>
      ))}
      <rect width="246" height="150" fill="url(#mist)" />
    </svg>
  )
}
function Generic({ rows }: { rows: Row[] }) {
  const [full, expand] = useState(false)
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return !rows.length ? (
    <p>No matching entries.</p>
  ) : (
    <>
      <div className="table-box" role="region" aria-label="Published result" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {cols.map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, full ? 100 : 5).map((row, i) => (
              <tr key={i}>
                {cols.map((k) => (
                  <td key={k}>
                    {short(
                      typeof row[k] === 'string' ? String(row[k]) : JSON.stringify(row[k] ?? '') || '',
                      360,
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 5 && (
        <button className="faint" onClick={() => expand(!full)}>
          {full ? 'Collapse' : 'Show ' + Math.min(rows.length, 100) + ' rows'}
        </button>
      )}
    </>
  )
}
function ParametersForm({ v, send }: { v: View; send: (input: Row) => void }) {
  const [args, edit] = useState<Record<string, string>>({}),
    [err, warn] = useState('')
  const entries = Object.entries(
    (v.input.properties || {}) as Record<
      string,
      { type?: string; minLength?: number; maxLength?: number }
    >,
  )
  function submit(e: React.FormEvent) {
    e.preventDefault()
    try {
      const input = Object.fromEntries(
        entries
          .filter(([k]) => !!args[k])
          .map(([k, s]) => [k, s.type === 'string' ? args[k] : JSON.parse(args[k])]),
      )
      warn('')
      send(input)
    } catch {
      warn('Enter a JSON value for structured fields.')
    }
  }
  return (
    <form className="parameters" onSubmit={submit}>
      {entries.map(([key, s]) => (
        <label key={key}>
          {key}
          <input
            type={
              key === 'date' ? 'date' : s.type === 'number' || s.type === 'integer' ? 'number' : 'text'
            }
            placeholder={
              s.type === 'string'
                ? key === 'query'
                  ? 'Search published passages'
                  : key
                : s.type + ' · JSON'
            }
            value={args[key] || ''}
            required={Array.isArray(v.input.required) && v.input.required.includes(key)}
            minLength={s.minLength}
            maxLength={s.maxLength || 2048}
            onChange={(e) => edit({ ...args, [key]: e.target.value })}
          />
        </label>
      ))}
      {err && <p role="alert">{err}</p>}
      <button type="submit">Run</button>
    </form>
  )
}
function App() {
  const [widgets, arrange] = useState<Widget[]>([device]),
    [offers, found] = useState<View[]>([]),
    [values, change] = useState<Record<string, Value>>({})
  const [ready, setReady] = useState(false),
    [now, tick] = useState(new Date()),
    [message, tell] = useState(''),
    [sheet, dialog] = useState('')
  const [info, system] = useState<Info>(),
    [stats, report] = useState<Stats>(),
    [trend, samples] = useState<Stats[]>([]),
    [pcIssue, suspend] = useState('')
  const [deviceOn, enable] = useState(false),
    [alertsOn, alarm] = useState(true),
    [filter, search] = useState('')
  const layout = useRef(widgets),
    feeds = useRef(offers),
    cache = useRef(values),
    live = useRef(true),
    sequence = useRef(0),
    pc = useRef(false),
    pending = useRef(new Map<string, AbortController>())
  const update = (k: string, v: Value) => {
    if (!live.current) return
    cache.current = { ...cache.current, [k]: v }
    change(cache.current)
  }
  function save(w: Widget[]) {
    layout.current = w
    arrange(w)
    void lab.settings.set('widgets', w).catch((e) => tell('Could not save your layout. ' + e.message))
  }
  const match = (s: Link, list: View[] = offers) => list.find((x) => code(x) === code(s))
  const linked = (s: Link, list: Widget[] = widgets) =>
    list.some((w) => w.source && code(w.source) === code(s))
  function connect(v: View) {
    const k = code(v)
    if (!linked(v, layout.current)) {
      if (layout.current.length >= 30) {
        tell('Remove a view before adding more.')
        return
      }
      const rank = (w: Widget) =>
        w.title === 'Morning briefing'
          ? 6
          : w.title === 'This PC'
            ? 1
            : w.title === 'Meetings'
              ? 2
              : w.title === 'Tasks'
                ? 3
                : w.title === 'AI allowances'
                  ? 4
                  : 5
      const add = initial(v)
      const pos = layout.current.findIndex((w) => rank(w) > rank(add[0]))
      const all = [...layout.current]
      all.splice(pos < 0 ? all.length : pos, 0, ...add)
      save(all)
    } else if (!layout.current.some((w) => !w.hide && w.source && code(w.source) === k)) {
      save(layout.current.map((w) => (w.source && code(w.source) === k ? { ...w, hide: false } : w)))
    }
    if (hasParams(v)) {
      dialog('')
      requestAnimationFrame(() => document.getElementById(k + ':0')?.scrollIntoView())
      return
    }
    void fetchData(v, false)
  }
  async function forget(source: Link) {
    const key = code(source)
    pending.current.get(key)?.abort()
    try {
      const grant = match(source)?.grant
      if (grant) await lab.permissions.revoke({ grant })
      save(layout.current.filter((w) => !w.source || code(w.source) !== key))
      update(key, {})
      void discover()
    } catch (e) {
      tell((e as Error).message)
    }
  }
  async function fetchData(v: View, quiet: boolean, input: Row = {}) {
    const key = code(v)
    if (pending.current.has(key)) return
    const stop = new AbortController()
    pending.current.set(key, stop)
    const opts = { ifGranted: quiet, signal: stop.signal, timeoutMs: quiet ? 12000 : 120000 }
    update(key, { ...cache.current[key], issue: '', busy: true })
    try {
      const data =
        v.kind === 'action'
          ? await lab.actions.bind<Row, Row>(v.name, v.version, v.provider)(input, opts)
          : await lab.datasets.open(v.name, v.version, v.provider).read({ limit: 100 }, opts)
      if (stop.signal.aborted || !linked(v, layout.current)) return
      if (!lab.env.preview && data.provider !== v.provider)
        throw Error('The publication changed. Check this source.')
      checked(v, data.rows)
      update(key, { data, temporary: !quiet && !v.permitted })
    } catch (e) {
      if (!stop.signal.aborted) update(key, { issue: (e as Error).message })
      else if (cache.current[key]?.busy) update(key, { issue: 'Read stopped.' })
    } finally {
      pending.current.delete(key)
      if (!quiet && live.current) void discover()
    }
  }
  async function discover(full = false) {
    const n = ++sequence.current
    try {
      const [a, d] = await Promise.all([lab.actions.list(), lab.datasets.list()])
      if (n !== sequence.current || !live.current) return
      const list: View[] = [
        ...a.map((v) => ({ ...v, kind: 'action' as const })),
        ...d.map((v) => ({ ...v, kind: 'dataset' as const })),
      ].sort((a, b) => a.app.localeCompare(b.app) || a.title.localeCompare(b.title))
      const last = feeds.current
      feeds.current = list
      found(list)
      const keys = new Set<string>()
      for (const w of layout.current) {
        const s = w.source
        if (!s || keys.has(code(s))) continue
        const k = code(s),
          v = match(s, list),
          prev = match(s, last),
          old = cache.current[k]
        keys.add(k)
        if (!v || (!v.permitted && prev?.permitted)) {
          pending.current.get(k)?.abort()
          update(k, {
            issue: !v
              ? 'The published view is unavailable. Reopen sharing in the source app or remove this view.'
              : 'Access was revoked. Reconnect to read this view.',
          })
        } else if (!v.permitted) {
          if (!old?.busy && (!old?.temporary || old.data?.revision !== v.revision) && !old?.issue)
            update(k, {})
        } else if (!old?.busy) {
          if (old?.temporary) update(k, { ...old, temporary: false })
          if (hasParams(v)) {
            if (old?.data && v.revision !== old.data.revision)
              update(k, { issue: 'Updated. Run your query again.' })
          } else if (
            (full || !old?.data || old.data.revision !== v.revision) &&
            layout.current.some((w) => !w.hide && w.source && code(w.source) === k)
          )
            void fetchData(v, true)
        }
      }
    } catch (e) {
      if (n !== sequence.current) return
      feeds.current = []
      found([])
      cache.current = {}
      change({})
      tell('Shared apps are unavailable. ' + (e as Error).message)
    }
  }
  async function measure(quiet = true) {
    const key = 'device'
    if (pending.current.has(key)) return
    if (
      quiet &&
      (!pc.current ||
        layout.current.find((w) => w.key === key)?.hide ||
        document.hidden ||
        !document.hasFocus())
    )
      return
    const c = new AbortController()
    pending.current.set(key, c)
    try {
      const v = await lab.system.resources({ signal: c.signal, ifGranted: quiet })
      if (!live.current || c.signal.aborted) return
      report(v)
      samples((rows) => [...rows.slice(-43), v])
      suspend('')
      const yes = (await lab.permissions.list()).some(
        (g) => g.capability === 'system.resources.read' && !g.background,
      )
      enable(yes || lab.env.preview)
      pc.current = yes || lab.env.preview
      if (!quiet) await lab.settings.set('measure', yes)
    } catch (e) {
      report(undefined)
      samples([])
      suspend((e as Error).message)
      pc.current = false
      enable(false)
    } finally {
      pending.current.delete(key)
    }
  }
  function refresh() {
    tell('')
    void discover(true)
    void measure()
  }
  useEffect(() => {
    live.current = true
    let debounce = 0
    function notify() {
      clearTimeout(debounce)
      debounce = window.setTimeout(() => {
        void discover()
        void measure()
      }, 110)
    }
    const access = lab.connections.watchAccess(notify)
    const events = lab.events.subscribe((e) => {
      if (e.startsWith('dataset:')) notify()
    })
    const onFocus = lab.app.on('focus', notify)
    const interval = setInterval(() => {
      tick(new Date())
      void measure()
    }, 30000)
    const init = async () => {
      try {
        const [list, meter, alerts, props] = await Promise.all([
          lab.settings.get<Widget[]>('widgets'),
          lab.settings.get<boolean>('measure'),
          lab.settings.get<boolean>('alerts'),
          lab.system.info(),
        ])
        if (!live.current) return
        system(props)
        alarm(alerts !== false)
        if (
          list &&
          Array.isArray(list) &&
          list.every(
            (w) =>
              !!w &&
              typeof w.title === 'string' &&
              typeof w.key === 'string' &&
              (!w.source || (field(w.source.name) && field(w.source.app) && field(w.source.title))),
          )
        ) {
          layout.current = list
          arrange(list)
        }
        pc.current = !!meter
        void measure()
        await discover()
      } catch (e) {
        tell((e as Error).message)
      } finally {
        setReady(true)
      }
    }
    void init()
    return () => {
      live.current = false
      clearInterval(interval)
      clearTimeout(debounce)
      access()
      events()
      onFocus()
      for (const c of pending.current.values()) c.abort()
    }
  }, [])
  const visible = widgets.filter((w) => !w.hide)
  const pins = widgets.flatMap((w, i) =>
    w.source && !linked(w.source, widgets.slice(0, i)) ? [w.source] : [],
  )
  const fresh = offers.filter((v) => !linked(v))
  const unavailable = pins.filter((s) => !match(s))
  const shown = (w: Widget) => (w.source ? values[code(w.source)] : undefined)
  const active = widgets.filter((w) => !w.hide && w.source && !shown(w)?.issue && shown(w)?.data)
  const cards = <T,>(kind: string) =>
    active
      .filter((w) => w.source && stock(w.source) && w.title === kind)
      .flatMap((w) => (shown(w)?.data?.rows || []) as T[])
  const quotas = cards<Metric>('AI allowances')
  const agenda = cards<Agenda>('Meetings')
  const notes: string[] = []
  const today = date(now)
  for (const a of agenda) {
    if (a.day !== today) {
      notes.push('Agenda for ' + dayname(a.day + 'T12:00') + ' · Open the latest edition.')
      continue
    }
    const all = a.events
      .filter((e) => !e.allDay && Date.parse(e.end) > now.getTime())
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    const i = all.findIndex((e, i) => i > 0 && Date.parse(e.start) < Date.parse(all[i - 1].end))
    if (i > 0) notes.push(time(all[i].start) + ' overlap · ' + all[i - 1].title + ' and ' + all[i].title)
  }
  for (const a of cards<Agenda>('Tasks')) {
    const late = a.tasks.filter((t) => !t.done && t.due && t.due.slice(0, 10) < today)
    if (late.length) notes.push(count(late.length, 'task') + ' past due')
  }
  for (const q of quotas)
    for (const v of q.windows) {
      if (v.resetsAt && Date.parse(v.resetsAt) < now.getTime()) continue
      if (v.percent !== undefined && v.percent >= q.threshold)
        notes.push(q.service + ' · ' + v.name + ' at ' + clip(v.percent) + '%')
    }
  if (stats && stats.totalMB > 0 && stats.freeMB / stats.totalMB < 0.08)
    notes.push('Less than 8% of memory available')
  function edit(w: Widget, v: Partial<Widget>) {
    save(widgets.map((x) => (w.key === x.key ? { ...x, ...v } : x)))
    if (v.hide === false) refresh()
  }
  function move(i: number, j: number) {
    const all = widgets.slice()
    all.splice(j, 0, ...all.splice(i, 1))
    save(all)
  }
  function visit(v: Link) {
    void lab.apps
      .open({ provider: v.provider, publication: v.name })
      .catch((e) => tell('Could not open ' + v.app + '. ' + e.message))
  }
  function openSheet(name: string) {
    search('')
    dialog(name)
    void discover()
  }
  const sourceLink = (v: Link, at?: number) => (
    <button
      className="from"
      title={
        'Open ' +
        v.app +
        ' · ' +
        v.name +
        ' v' +
        v.version +
        (at ? ' · Published ' + new Date(at).toLocaleString() : '')
      }
      aria-label={'Open ' + v.app + ' · ' + v.name}
      onClick={() => visit(v)}
    >
      <span>
        {v.app}
        {at ? ' · ' + stamp(at, now) : ''}
      </span>
      <I name="open" />
    </button>
  )
  const baseLabel = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const shortLabel = now.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
  const greeting =
    now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const day = cards<Digest>('Morning briefing')[0]
  const activePins = pins.filter((v) => values[code(v)]?.data)
  const hasSources = pins.length > 0
  const hero = (
    <section className="day-summary">
      <Skyline night={now.getHours() < 6 || now.getHours() >= 19} />
      <div className="skytext">
        <div className="overline">
          <span>{baseLabel}</span>
          <span>{shortLabel}</span>
        </div>
        <h1>{greeting}</h1>
        <p>
          {!hasSources
            ? 'Choose a shared view to get started.'
            : activePins.length
              ? agenda[0] && agenda[0].day === today
                ? count(agenda[0].events.length, 'meeting') +
                  ' · ' +
                  count(agenda[0].tasks.filter((t) => !t.done).length, 'open task') +
                  (day ? ' · Briefing ready' : '')
                : count(activePins.length, 'connected view') +
                  (fresh.length ? ' · ' + fresh.length + ' more to explore' : '')
              : 'Review your sources to reconnect.'}
        </p>
      </div>
    </section>
  )
  function display(w: Widget, v: View, data: Data) {
    const first = data.rows[0]
    if (!first) return <p>No entries in this view.</p>
    if (!stock(v)) {
      if (
        v.name === 'documents.search' &&
        v.version === 1 &&
        data.rows.every((t) => field(t.title) && field(t.text) && Number.isInteger(t.part))
      )
        return (
          <div className="extracts">
            {data.rows.map((r, i) => (
              <details key={i} open={!i}>
                <summary>
                  {String(r.title)} · Part {Number(r.part)}
                </summary>
                <p>{String(r.text)}</p>
              </details>
            ))}
          </div>
        )
      return <Generic rows={data.rows} />
    }
    if (w.title === 'Morning briefing') {
      const d = first as Digest
      const other = visible.find(
        (t) =>
          t.title === 'Meetings' &&
          t.source?.name === 'brief.agenda' &&
          t.source.version === 1 &&
          t.source.provider === v.provider,
      )
      const a = other ? (shown(other)?.data?.rows[0] as Agenda) : undefined
      return (
        <div className="story">
          <p>
            {d.summary ||
              (a && a.day === d.day
                ? count(a.events.length, 'event') +
                  ' and ' +
                  count(a.tasks.filter((t) => !t.done).length, 'open task') +
                  ' in your published agenda.'
                : 'Open the edition for your local summary.')}
          </p>
          <small>
            {dayname(d.day + 'T12:00')} edition · {time(d.at)}
          </small>
        </div>
      )
    }
    if (w.title === 'Meetings') {
      const a = first as Agenda
      const ordered = [...a.events].sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
      const upcoming = ordered.filter(
        (t) => a.day !== today || t.allDay || Date.parse(t.end) > now.getTime(),
      )
      const past = ordered.filter((t) => !upcoming.includes(t))
      const row = (t: Meeting, i: number) => (
        <div className="line meeting" key={i}>
          <time>{t.allDay ? 'All day' : time(t.start)}</time>
          <span>{t.title}</span>
        </div>
      )
      return (
        <div>
          {a.day !== today && <small>Published for {dayname(a.day + 'T12:00')}</small>}
          {upcoming.length ? (
            upcoming.map(row)
          ) : (
            <p>Nothing else scheduled {today === a.day ? 'today' : 'for this day'}.</p>
          )}
          {!!past.length && (
            <details>
              <summary>Earlier ({past.length})</summary>
              {past.map(row)}
            </details>
          )}
        </div>
      )
    }
    if (w.title === 'Tasks') {
      const a = first as Agenda
      const tasks = a.tasks
        .filter((t) => !t.done)
        .sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
      return tasks.length ? (
        <div>
          {tasks.map((t, i) => {
            const due = t.due?.slice(0, 10)
            return (
              <div className="line task" key={i}>
                <span>{t.title}</span>
                {due && (
                  <small className={due <= today ? 'hot' : ''}>
                    {due === today ? 'Today' : dayname(due + 'T12:00')}
                  </small>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p>No open tasks in this edition.</p>
      )
    }
    if (w.title === 'Recent documents') {
      const docs = [...(data.rows as Note[])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      return (
        <div className="doc-list">
          {docs.map((d, i) => (
            <div className="line file" key={i}>
              <span
                className={
                  'ext ' +
                  short(d.format, 6)
                    .toLowerCase()
                    .replace(/[^a-z]/g, '')
                }
              >
                {short(d.format, 4)}
              </span>
              <div>
                <b>{d.title}</b>
                <small>
                  {d.kind} · {d.words.toLocaleString()} words
                </small>
              </div>
              <small>{stamp(d.at, now)}</small>
            </div>
          ))}
        </div>
      )
    }
    const q = first as Metric
    return (
      <div>
        <small>
          {q.service} · Read {stamp(q.observed, now)}
        </small>
        {q.windows.map((x, i) => {
          const p = x.percent
          return (
            <div className="allowance" key={i}>
              <div>
                <b>{x.name}</b>
                <strong>
                  {x.unlimited
                    ? 'Unlimited'
                    : p !== undefined
                      ? clip(p) + '% used'
                      : x.remaining !== undefined
                        ? x.remaining + ' ' + x.unit + ' left'
                        : x.used !== undefined
                          ? x.used + ' ' + x.unit + ' used'
                          : ''}
                </strong>
              </div>
              {p !== undefined && (
                <div
                  className="meter"
                  role="meter"
                  aria-valuenow={clip(p)}
                  aria-label={x.name + ' used'}
                >
                  <i
                    style={{
                      width: clip(p) + '%',
                      background: p >= q.threshold ? 'var(--caution)' : undefined,
                    }}
                  />
                </div>
              )}
              {x.resetsAt && (
                <small>
                  {Date.parse(x.resetsAt) < now.getTime()
                    ? 'Reset time passed · Refresh in ' + v.app
                    : 'Resets ' + stamp(x.resetsAt, now)}
                </small>
              )}
            </div>
          )
        })}
        {!q.windows.length && <p>No allowance windows were published.</p>}
      </div>
    )
  }
  function pcView() {
    const mem = stats && stats.totalMB ? clip(100 - (stats.freeMB / stats.totalMB) * 100) : 0
    return (
      <div className="pc">
        {stats ? (
          <>
            <div className="pc-vitals">
              <UI.Gauge value={clip(stats.loadPercent)} size={76} label="CPU" />
              <div>
                <small>Memory in use</small>
                <strong>
                  {((stats.totalMB - stats.freeMB) / 1024).toFixed(1)}{' '}
                  <small>of {(stats.totalMB / 1024).toFixed(1)} GB</small>
                </strong>
                <div className="meter">
                  <i style={{ width: mem + '%' }} />
                </div>
              </div>
            </div>
            {trend.length >= 3 && (
              <UI.Chart
                points={trend.map((t) => ({ label: time(t.at), value: t.loadPercent }))}
                label="Recent CPU load"
                kind="sparkline"
                height={32}
              />
            )}
            <small>
              {stats.cores} logical cores · Up {Math.round(stats.uptimeHours)}h ·{' '}
              {deviceOn ? 'Live' : time(stats.at)}
            </small>
          </>
        ) : (
          <>
            <p>
              {pcIssue ||
                (info ? 'Windows · ' + info.architecture + ' · ' + info.timeZone : 'Windows resources')}
            </p>
            <button className="minor" onClick={() => void measure(false)}>
              Show CPU and memory
            </button>
          </>
        )}
      </div>
    )
  }
  function widget(w: Widget) {
    const s = w.source,
      v = s && match(s),
      k = s ? code(s) : '',
      state = values[k],
      data = state?.data
    const type = !s
      ? 'pc'
      : v && stock(v)
        ? w.title === 'Meetings'
          ? 'calendar'
          : w.title === 'Tasks'
            ? 'tasks'
            : w.title === 'Recent documents'
              ? 'docs'
              : w.title === 'AI allowances'
                ? 'quota'
                : 'brief'
        : 'generic'
    const param = v && hasParams(v)
    return (
      <article
        id={w.key}
        key={w.key}
        className={'widget widget-' + type + (w.wide ? ' wide' : '')}
        data-widget={w.title}
      >
        <div className="row-head">
          <h2>
            <I name={type} />
            {w.title}
          </h2>
          {v && (
            <button
              className="faint"
              title={'Open ' + v.app}
              aria-label={'Open ' + v.app + ' · ' + w.title}
              onClick={() => visit(v)}
            >
              <I name="open" />
            </button>
          )}
          {type === 'pc' && stats && (
            <button className="faint" aria-label="Refresh device" onClick={() => void measure(false)}>
              <I name="refresh" />
            </button>
          )}
        </div>
        <div className="widget-body">
          {!s ? (
            pcView()
          ) : (
            <>
              {state?.issue && <p className="issue">{state.issue}</p>}
              {param && <ParametersForm v={v} send={(input) => void fetchData(v, false, input)} />}
              {state?.busy && (
                <div role="status">
                  Reading… <button onClick={() => pending.current.get(k)?.abort()}>Stop</button>
                </div>
              )}
              {!v && !state?.issue && <p>View unavailable.</p>}
              {v && data && display(w, v, data)}
              {!state?.busy &&
                !param &&
                !data &&
                (v ? (
                  <button className="minor" onClick={() => connect(v)}>
                    Reconnect
                  </button>
                ) : (
                  <button className="minor" onClick={() => void forget(s)}>
                    Remove view
                  </button>
                ))}
            </>
          )}
        </div>
        {v && data && (
          <div className="foot">
            <span
              title={
                'Published by ' +
                v.app +
                ' · ' +
                v.name +
                ' v' +
                v.version +
                ' · Revision ' +
                data.revision +
                ' · Written by ' +
                data.source +
                ' · ' +
                new Date(data.updated).toLocaleString()
              }
            >
              {v.app} · {stamp(data.updated, now)}
              {state?.temporary ? ' · Once' : ''}
            </span>
            {data.total > data.rows.length ? (
              <span>
                {data.rows.length} of {data.total}
              </span>
            ) : null}
          </div>
        )}
        {s && !v && (
          <small>
            {s.app} · v{s.version}
          </small>
        )}
      </article>
    )
  }
  const list = offers.filter((v) =>
    [v.title, v.app, v.description, v.name]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  )
  const close = () => dialog('')
  const msg = message && (
    <div role="alert" className="warning">
      <span>{message}</span>
      <button aria-label="Dismiss" className="faint" onClick={() => tell('')}>
        <I name="close" />
      </button>
    </div>
  )
  return (
    <div className="dayboard">
      <header className="board-head">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#6045b5" />
            <path d="M6 22 14 8l5 8 3-5 5 11Z" fill="#e1d9ff" />
            <path d="M14 22 19 16l4 6" fill="#ad9af0" />
            <circle cx="23" cy="8" r="3" fill="#ffd288" />
          </svg>
          Personal Dashboard
        </div>
        <div className="cmd">
          <button
            className="faint"
            title="Refresh approved views"
            aria-label="Refresh approved views"
            onClick={refresh}
          >
            <I name="refresh" />
          </button>
          <button onClick={() => openSheet('Customize')}>
            <I name="edit" />
            Customize
          </button>
          <button className="plum" onClick={() => openSheet('Sources')}>
            <I name="add" />
            Sources{fresh.length ? ' (' + fresh.length + ')' : ''}
          </button>
        </div>
      </header>
      <main>
        {!sheet && msg}
        {lab.env.preview && (
          <p className="preview-only">Studio simulation · Install to discover views in this profile.</p>
        )}
        <div className={'board-grid' + (!visible.length || visible[0]?.wide ? ' fill' : '')}>
          {hero}
          {ready && visible[0] && !visible[0].wide && widget(visible[0])}
          {alertsOn && notes.length > 0 && (
            <section className="issues" aria-label="Alerts">
              <I name="alert" />
              <div>
                {notes.slice(0, 3).map((n, i) => (
                  <span key={i}>{n}</span>
                ))}
                {notes.length > 3 && (
                  <details>
                    <summary>{notes.length - 3} more</summary>
                    {notes.slice(3).map((n, i) => (
                      <div key={i}>{n}</div>
                    ))}
                  </details>
                )}
              </div>
            </section>
          )}
          {ready ? (
            visible.slice(visible[0]?.wide ? 0 : 1).map(widget)
          ) : (
            <p role="status">Checking shared views…</p>
          )}
          {ready && !hasSources && (
            <section className="start-here">
              <h2>{offers.length ? 'Available to connect' : 'Bring your apps together'}</h2>
              {offers.length ? (
                <p>Select a view to read it. You decide which apps can stay connected.</p>
              ) : (
                <p>
                  Open an installed app and publish a view. For example, open Morning Brief, read the day
                  and choose Publish. New views will appear here.
                </p>
              )}
              <div className="source-list">
                {offers.slice(0, 6).map((v) => (
                  <button key={code(v)} data-source={v.name} onClick={() => connect(v)}>
                    <I name="add" />
                    <span>
                      {v.title}
                      <small>{v.app}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
          {ready && hasSources && !visible.length && (
            <button onClick={() => openSheet('Customize')}>Show hidden widgets</button>
          )}
        </div>
      </main>
      <UI.Dialog
        open={!!sheet}
        title={sheet}
        onClose={close}
        className="board-edit"
        actions={
          <button className="plum" onClick={close}>
            Done
          </button>
        }
      >
        {msg}
        {sheet === 'Sources' ? (
          <>
            <p>
              Connect to a published snapshot. Allow access once or keep it updated while this dashboard
              is open. Removing a source also revokes its saved read permission.
            </p>
            {offers.length > 4 && (
              <input
                type="search"
                value={filter}
                onChange={(e) => search(e.target.value)}
                aria-label="Filter sources"
                placeholder="Find an app or view"
              />
            )}
            {unavailable.map((v) => (
              <div key={code(v)} className="source-row">
                <div>
                  <b>{v.title}</b>
                  <small>{v.app} · Unavailable</small>
                </div>
                <button onClick={() => void forget(v)}>Remove</button>
              </div>
            ))}
            {!list.length && (
              <p>
                {filter
                  ? 'No matching view.'
                  : 'Publish a dataset or action in another installed app to add it here.'}
              </p>
            )}
            {list.map((v) => {
              const on = linked(v),
                value = values[code(v)]
              return (
                <div className="source-row" key={code(v)} data-source={v.name}>
                  <div>
                    <b>{v.title}</b>
                    {sourceLink(v)}
                    <small>
                      {v.kind === 'action' ? 'Action' : 'Dataset'} · v{v.version}
                      {offers.some((o) => o.app === v.app && o.provider !== v.provider)
                        ? ' · ' + v.provider.slice(-7)
                        : ''}
                      {on ? (v.permitted ? ' · Connected' : value?.data ? ' · Once' : ' · Added') : ''}
                    </small>
                    <details>
                      <summary>Details</summary>
                      {v.description}
                      <small>
                        {v.name} · Revision {v.revision} · Source {v.provider.slice(-7)}
                      </small>
                    </details>
                    {value?.issue && <p role="alert">{value.issue}</p>}
                  </div>
                  <div className="pick">
                    {(!on || (!v.permitted && !value?.data && !hasParams(v))) && (
                      <button className="minor" disabled={value?.busy} onClick={() => connect(v)}>
                        {hasParams(v) ? 'Add query' : on ? 'Reconnect' : 'Connect'}
                      </button>
                    )}
                    {on && (
                      <button
                        disabled={value?.busy}
                        aria-label={'Remove ' + v.title}
                        onClick={() => void forget(v)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </>
        ) : (
          <>
            <p>
              Drag to arrange, or use the arrows. Hidden widgets keep their permission. Manage access in
              Sources.
            </p>
            <label className="pref">
              <input
                type="checkbox"
                checked={alertsOn}
                onChange={(e) => {
                  alarm(e.target.checked)
                  void lab.settings.set('alerts', e.target.checked).catch((err) => tell(err.message))
                }}
              />{' '}
              Show alerts for visible widgets
            </label>
            {widgets.map((w, i) => (
              <div
                className="sort-row"
                key={w.key}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', w.key)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const n = widgets.findIndex((w) => w.key === e.dataTransfer.getData('text/plain'))
                  if (n >= 0) move(n, i)
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={!w.hide}
                    onChange={(e) => edit(w, { hide: !e.target.checked })}
                  />
                  <span>
                    {w.title}
                    {w.source && <small>{w.source.app}</small>}
                  </span>
                </label>
                <button aria-pressed={!!w.wide} onClick={() => edit(w, { wide: !w.wide })}>
                  Wide
                </button>
                <button
                  aria-label={'Move ' + w.title + ' up'}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <I name="up" />
                </button>
                <button
                  aria-label={'Move ' + w.title + ' down'}
                  disabled={i === widgets.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <I name="down" />
                </button>
              </div>
            ))}
          </>
        )}
      </UI.Dialog>
    </div>
  )
}
