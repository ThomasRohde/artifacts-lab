type Source = Awaited<ReturnType<typeof lab.ai.usage.sources>>[number]
type Reading = Awaited<ReturnType<typeof lab.ai.usage.current>>
type HistoryData = Awaited<ReturnType<typeof lab.ai.usage.history>>
type Period = '7d' | '30d' | '90d' | '365d'
type State = { reading?: Reading; history?: HistoryData; issue?: string; busy?: string }
const num = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 2 })
const short = (v: number) =>
  v.toLocaleString(undefined, { notation: 'compact', maximumFractionDigits: 2 })
const day = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const clock = (date: string) =>
  new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
function remaining(reset: string, now: number) {
  const mins = Math.ceil((Date.parse(reset) - now) / 60000)
  if (mins <= 0) return 'Refresh due'
  return (
    'Resets in ' +
    (mins >= 1440
      ? Math.floor(mins / 1440) + 'd ' + Math.floor((mins % 1440) / 60) + 'h'
      : mins >= 60
        ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm'
        : mins + 'm')
  )
}
function Mark({ kind }: { kind: 'brand' | 'refresh' | 'bell' | 'down' | 'back' | 'arrow' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={kind === 'brand' ? 28 : 17}
      height={kind === 'brand' ? 28 : 17}
      stroke="currentColor"
      fill="none"
      strokeWidth={kind === 'brand' ? 3 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d={
          {
            brand: 'M4 13v6m5-12v12m5-16v16m5-9v9',
            refresh: 'M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 14 1l1 2M4 13l1 2a8 8 0 0 0 14 1',
            bell: 'M18 10a6 6 0 0 0-12 0c0 4-2 4-2 7h16c0-3-2-3-2-7M10 20q2 2 4 0M12 2v2',
            down: 'M6 9l6 6 6-6',
            back: 'M19 12H5m7-7-7 7 7 7',
            arrow: 'M5 12h14m-7-7 7 7-7 7',
          }[kind]
        }
      />
    </svg>
  )
}
function Trend({
  history,
  period,
  change,
}: {
  history: HistoryData
  period: Period
  change: (p: Period) => void
}) {
  const [measure, pick] = useState<'tokens' | 'requests' | 'cost' | 'estimatedCostUSD' | 'percent'>(
    'tokens',
  )
  const [bars, showBars] = useState(false)
  const all = history.days
  const metrics = (['tokens', 'requests', 'cost', 'estimatedCostUSD', 'percent'] as const).filter((k) =>
    all.some((d) => d[k] != null),
  )
  const metric = metrics.find((m) => m === measure) ?? metrics[0]
  if (!metric)
    return (
      <div className="card">
        <h2>Activity</h2>
        <p>No daily records yet. Check again after using this account.</p>
        {history.lifetimeTokens != null && (
          <UI.Metric title="Lifetime tokens" value={num(history.lifetimeTokens)} />
        )}
      </div>
    )
  const start = Date.now() - (parseInt(period) - 1) * 86400000
  const timeline = Array.from({ length: parseInt(period) }, (_, i) => {
    const date = new Date(start + i * 86400000).toISOString().slice(0, 10)
    return { label: day(date), value: all.find((d) => d.date === date)?.[metric] ?? null, date }
  })
  const observed = timeline.filter((x) => x.value !== null),
    total = observed.reduce((n, x) => n + x.value!, 0),
    peak = observed.slice().sort((a, b) => b.value! - a.value!)[0]
  const half = Math.floor(timeline.length / 2)
  const avg = (a: typeof timeline) => {
    const vals = a.filter((x) => x.value !== null)
    return vals.length ? vals.reduce((s, x) => s + x.value!, 0) / vals.length : null
  }
  const a = avg(timeline.slice(0, half)),
    b = avg(timeline.slice(half))
  const diff = a && b != null ? Math.round((b / a - 1) * 100) : null
  const estimate = metric === 'estimatedCostUSD'
  const measurement = estimate ? 'cost estimate' : metric
  const display = (v: number) =>
    estimate
      ? v.toLocaleString(undefined, {
          style: 'currency',
          currency: 'USD',
          minimumFractionDigits: 2,
          maximumFractionDigits: 6,
        })
      : short(v)
  const unit =
    metric === 'percent'
      ? '%'
      : metric === 'cost'
        ? ' ' + (all.find((x) => x.currency)?.currency || '')
        : ''
  const heat = all.slice(-91).map((x) => ({ label: day(x.date), value: x[metric] ?? null }))
  const filled = Array.from({ length: 91 }, (_, i) => {
    const dt = new Date(Date.now() - (90 - i) * 86400000).toISOString().slice(0, 10)
    return { label: day(dt), value: all.find((d) => d.date === dt)?.[metric] ?? null }
  })
  return (
    <>
      <div className="card graph">
        <div className="between">
          <div>
            <h2>
              {metric === 'tokens'
                ? 'Token activity'
                : metric === 'requests'
                  ? 'Request volume'
                  : metric === 'cost'
                    ? 'Reported cost'
                    : estimate
                      ? 'Estimated API value'
                      : 'Usage trend'}
            </h2>
            <p>
              {observed.length} {observed.length === 1 ? 'recorded day' : 'recorded days'} ·{' '}
              {history.origin === 'provider'
                ? 'Provider reported'
                : history.origin === 'estimate'
                  ? 'Estimate'
                  : 'Observed by Lab'}
            </p>
            {estimate && (
              <p>
                Client estimate in USD. Subscription charges can differ. Check the provider for billing.
              </p>
            )}
          </div>
          <div className="row">
            {metrics.length > 1 && (
              <select
                aria-label="Measurement"
                value={metric}
                onChange={(e) => pick(e.target.value as typeof metric)}
              >
                {metrics.map((m) => (
                  <option key={m} value={m}>
                    {m === 'estimatedCostUSD' ? 'Estimated USD' : m}
                  </option>
                ))}
              </select>
            )}
            <div className="seg">
              {(['7d', '30d', '90d', '365d'] as Period[]).map((p) => (
                <button key={p} aria-pressed={period === p} onClick={() => change(p)}>
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>
        {peak ? (
          <>
            <div className="stats">
              <UI.Metric
                title={
                  metric === 'percent'
                    ? 'Mean utilization'
                    : estimate
                      ? 'Estimated value'
                      : 'Recorded ' + metric
                }
                value={display(metric === 'percent' ? total / observed.length : total) + unit}
                note={
                  diff != null
                    ? (diff > 0 ? '+' : '') + diff + '% daily average vs first half'
                    : undefined
                }
              />
              <UI.Metric
                title="Daily average"
                value={display(total / observed.length) + unit}
                note="Recorded days only"
              />
              <UI.Metric title="Peak day" value={display(peak.value!) + unit} note={peak.label} />
            </div>
            <UI.Chart
              points={timeline}
              height={163}
              label={measurement}
              color="var(--plot)"
              kind={bars ? 'bar' : 'area'}
            />
            <div className="between chartFoot">
              <small>Gaps mean no reading.</small>
              <button className="link" onClick={() => showBars(!bars)}>
                {bars ? 'Show area' : 'Show bars'}
              </button>
            </div>
          </>
        ) : (
          <p>No recordings in this period. Choose a longer range.</p>
        )}
      </div>
      <div className="side">
        {heat.length > 0 && (
          <div className="card">
            <h2>Rhythm</h2>
            <p>Last 13 weeks · {measurement}</p>
            <UI.Heatmap
              points={filled}
              label="Older to newer · columns of seven days"
              color="var(--accent)"
            />
          </div>
        )}
        <div className="card details">
          <h2>At a glance</h2>
          {history.lifetimeTokens != null && (
            <div>
              <span>Lifetime tokens</span>
              <strong title={num(history.lifetimeTokens)}>{short(history.lifetimeTokens)}</strong>
            </div>
          )}
          {history.streak != null && (
            <div>
              <span>Current streak</span>
              <strong>{history.streak} days</strong>
            </div>
          )}
          {history.bestStreak != null && (
            <div>
              <span>Longest streak</span>
              <strong>{history.bestStreak} days</strong>
            </div>
          )}
          {history.resets != null && (
            <div>
              <span>Resets available</span>
              <strong>{history.resets}</strong>
            </div>
          )}
          <div>
            <span>Last recorded</span>
            <strong>{day(all.at(-1)!.date)}</strong>
          </div>
        </div>
      </div>
    </>
  )
}
type Sample = { source: string; observed: string; windows: Reading['windows'] }
const samples = () => lab.data.collection<Sample>('samples')
const cacheKey = (id: string) => 'current.' + id
const sample = (s: Source, v: Reading) => ({ source: s.id, observed: v.at, windows: v.windows })
type Flow = Awaited<ReturnType<typeof lab.automations.list>>[number]
function Observations({ source }: { source: Source }) {
  const [rows, show] = useState<Sample[]>([]),
    [metric, pick] = useState('')
  const [issue, warn] = useState('')
  useEffect(() => {
    let ok = true
    const load = () =>
      samples()
        .where('source', '=', source.id)
        .orderBy('observed', true)
        .all(180)
        .then((data) => {
          if (ok) show(data.reverse())
        })
        .catch((e) => warn(e.message))
    void load()
    const off = samples().subscribe(() => void load())
    return () => {
      ok = false
      off()
    }
  }, [source.id])
  const names = [
    ...new Set(rows.flatMap((r) => r.windows.filter((w) => w.percent != null).map((w) => w.name))),
  ]
  const name = names.includes(metric) ? metric : names[0]
  if (issue) return <p role="alert">{issue}</p>
  if (rows.length < 2 || !name) return null
  const points = rows.map((r) => ({
    label: clock(r.observed),
    value: r.windows.find((w) => w.name === name)?.percent ?? null,
  }))
  const change = points.at(-1)?.value,
    earliest = points[0]?.value
  return (
    <section className="card observations">
      <div className="between">
        <div>
          <h2>Allowance over time</h2>
          <p>
            {rows.length} local observations · {clock(rows[0].observed)} to{' '}
            {clock(rows.at(-1)!.observed)}
          </p>
        </div>
        <select aria-label="Observed limit" value={name} onChange={(e) => pick(e.target.value)}>
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <UI.Chart
        points={points}
        height={123}
        label="Percent used at each reading"
        color="var(--plot)"
        kind="line"
      />
      <p>
        {change != null && earliest != null && change < earliest
          ? 'The allowance dropped between readings. Check the reset time before comparing periods.'
          : 'One point per reading. Readings may be unevenly spaced.'}
      </p>
    </section>
  )
}
function Controls({
  source: s,
  current,
  threshold,
  alerts,
  forget,
}: {
  source: Source
  current: State
  threshold: number
  alerts: boolean
  forget: () => void
}) {
  const [note, set] = useState(''),
    [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [share, together] = useState(false),
    [every, interval] = useState(60),
    [active, flow] = useState<Flow>(),
    [confirm, ask] = useState(false)
  const key = 'refresh.' + s.id
  const r = current.reading
  async function work(job: () => Promise<string>) {
    wait(true)
    warn('')
    set('')
    try {
      const message = await job()
      set(message)
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  async function refresh() {
    const id = await lab.settings.get<string>(key)
    if (id) flow((await lab.automations.list()).find((f) => f.id === id))
  }
  useEffect(() => {
    void refresh().catch((e) => warn(e.message))
  }, [key])
  async function schedule() {
    const at = { $ref: 'usage.at' },
      windows = { $ref: 'usage.windows' }
    const watched =
      r?.windows
        .map((w, index) => ({ ...w, index }))
        .filter((w) => w.percent != null)
        .slice(0, 8) || []
    const f = await lab.automations.schedule({
      name: 'Refresh ' + s.name.slice(0, 60) + ' usage',
      trigger: { type: 'interval', minutes: every },
      steps: [
        { id: 'usage', capability: 'ai.usage.read', input: { source: s.id } },
        { id: 'previous', capability: 'data.get', input: { key: cacheKey(s.id) } },
        {
          id: 'remember',
          capability: 'data.set',
          input: { key: cacheKey(s.id), value: { $ref: 'usage' } },
        },
        {
          id: 'track',
          capability: 'data.transaction',
          input: {
            changes: [
              { collection: 'samples', op: 'insert', value: { source: s.id, observed: at, windows } },
            ],
          },
        },
        ...(share
          ? [
              {
                id: 'publish',
                capability: 'datasets.publish',
                input: {
                  name: 'quota.overview',
                  rows: [{ service: s.name, observed: at, windows, threshold }],
                },
              },
            ]
          : []),
        ...(alerts
          ? watched.map(({ index }) => ({
              id: 'alert' + index,
              capability: 'notifications.show',
              input: {
                title: 'Usage alert',
                body: s.name + ' crossed ' + threshold + '%. Open Quota for details.',
                open: true,
              },
              when: { path: 'usage.windows.' + index + '.percent', op: '>=' as const, value: threshold },
              unless: {
                path: 'previous.windows.' + index + '.percent',
                op: '>=' as const,
                value: threshold,
              },
            }))
          : []),
      ],
    })
    if (!lab.env.preview) {
      flow(f)
      await lab.settings.set(key, f.id)
    }
    return lab.env.preview
      ? 'Simulation only. Install to schedule refreshes.'
      : 'Refresh scheduled. Review the first run in Activity to approve background steps.'
  }
  const message = (text: string) => (lab.env.preview ? 'Simulated only. ' + text : text)
  return (
    <section className="card management">
      <div className="between">
        <h2>{s.name} · Access and refresh</h2>
        {!confirm ? (
          <button disabled={busy} onClick={() => ask(true)}>
            Disconnect
          </button>
        ) : (
          <div className="row">
            <button onClick={() => ask(false)}>Cancel</button>
            <button
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  if (active) await lab.automations.control({ id: active.id, action: 'remove' })
                  await lab.connections.disconnect(s.id)
                  await lab.data.remove(cacheKey(s.id))
                  let page = await samples().where('source', '=', s.id).page(500)
                  while (page.rows.length) {
                    await lab.data.transaction(
                      page.rows.map((x) => ({ op: 'delete', collection: 'samples', id: x.id })),
                    )
                    page = await samples().where('source', '=', s.id).page(500)
                  }
                  ask(false)
                  forget()
                  flow(undefined)
                  return 'Disconnected. Sign-in remains in Lab. Manage any published snapshots in Connections.'
                })
              }
            >
              Disconnect and erase observations
            </button>
          </div>
        )}
      </div>
      {s.supports.includes('current') && (
        <div className="between">
          <div>
            <h3>Background refresh</h3>
            <p>
              {active
                ? (active.enabled
                    ? 'Next check ' +
                      (active.next ? clock(new Date(active.next).toISOString()) : 'in Automations')
                    : 'Paused') +
                  ' · ' +
                  (active.issue || 'Manage this routine in Automations. Remove to change its options.')
                : 'Keep readings on this PC while Lab runs in the tray. ' +
                  (alerts
                    ? 'Alerts use the current ' + threshold + '% threshold.'
                    : 'Scheduled alerts are off.')}
            </p>
          </div>
          {active ? (
            <div className="row">
              {(['pause', 'resume', 'remove'] as const)
                .filter((a) => a === 'remove' || (active.enabled ? a === 'pause' : a === 'resume'))
                .map((a) => (
                  <button
                    key={a}
                    disabled={busy}
                    onClick={() =>
                      void work(async () => {
                        await lab.automations.control({ id: active.id, action: a })
                        await refresh()
                        return 'Schedule updated.'
                      })
                    }
                  >
                    {a[0].toUpperCase() + a.slice(1)}
                  </button>
                ))}
            </div>
          ) : (
            <div className="row">
              <select
                aria-label="Check usage every"
                value={every}
                onChange={(e) => interval(+e.target.value)}
              >
                {[30, 60, 180, 360, 1440].map((t) => (
                  <option key={t} value={t}>
                    {t === 30
                      ? 'Every 30 min'
                      : t === 60
                        ? 'Hourly'
                        : t === 1440
                          ? 'Daily'
                          : 'Every ' + t / 60 + ' hours'}
                  </option>
                ))}
              </select>
              <label>
                <input type="checkbox" checked={share} onChange={(e) => together(e.target.checked)} />{' '}
                Update shared overview
              </label>
              <button
                className="primary"
                disabled={busy || !r || s.background === false}
                onClick={() => void work(schedule)}
              >
                Schedule
              </button>
            </div>
          )}
        </div>
      )}
      {s.background === false ? (
        <p>This identity cannot be pinned for background access. Use manual refresh.</p>
      ) : (
        !r && s.supports.includes('current') && <p>Connect once to choose the windows to monitor.</p>
      )}
      <div className="between">
        <div>
          <h3>Share with other apps</h3>
          <p>
            Replace the overview with these windows, service name and threshold, or publish a date lookup
            of daily figures. Each reader needs approval.
          </p>
        </div>
        <div className="row">
          {r && (
            <button
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  await lab.datasets.publish({
                    name: 'quota.overview',
                    rows: [{ service: s.name, observed: r.at, windows: r.windows, threshold }],
                  })
                  return message('Overview published. Manage readers in Connections.')
                })
              }
            >
              Publish overview
            </button>
          )}
          {!!current.history?.days.length && (
            <button
              disabled={busy}
              onClick={() =>
                void work(async () => {
                  await lab.actions.publish({
                    name: 'quota.activity',
                    rows: current.history!.days.slice(-365),
                  })
                  return message('Daily usage lookup published.')
                })
              }
            >
              Publish activity
            </button>
          )}
          {!r && !current.history && <span>Load a reading first</span>}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {(note || busy) && <p role="status">{busy ? 'Waiting for Lab…' : note}</p>}
    </section>
  )
}

function App() {
  const [sources, setSources] = useState<Source[]>([]),
    [selected, select] = useState(''),
    [data, setData] = useState<Record<string, State>>({})
  const [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [settings, toggle] = useState(false)
  const [period, periodSet] = useState<Period>('30d'),
    [threshold, limit] = useState(80),
    [alerts, enable] = useState(false)
  const [now, tick] = useState(Date.now()),
    [page, setPage] = useState('Overview')
  useEffect(
    () =>
      lab.app.onOpen((view) => {
        setPage(view === 'quota.activity' ? 'Compare' : 'Overview')
        window.scrollTo(0, 0)
      }),
    [],
  )
  const src = sources.find((s) => s.id === selected) || sources[0]
  const current = src ? data[src.id] || {} : {}
  const reading = current.reading,
    history = current.history
  const windows = reading?.windows ?? []
  const patch = (id: string, v: State) => setData((prev) => ({ ...prev, [id]: { ...prev[id], ...v } }))
  async function read(s: Source, what: 'current' | 'history' | 'all') {
    patch(s.id, { busy: 'Reading…', issue: undefined })
    try {
      if (s.supports.includes('current') && what !== 'history') {
        const reading = await lab.ai.usage.current({ source: s.id })
        const old = await lab.data.get<Reading>(cacheKey(s.id))
        patch(s.id, { reading })
        if (!lab.env.preview) {
          await lab.data.set(cacheKey(s.id), reading)
          await samples().insert(sample(s, reading))
        }
        if (
          alerts &&
          reading.windows.some(
            (x) =>
              x.percent != null &&
              x.percent >= threshold &&
              !old?.windows.some(
                (y) => y.name === x.name && y.percent != null && y.percent >= threshold,
              ),
          )
        )
          await lab.notifications.show({
            title: 'Usage alert',
            body: s.name + ' has reached your ' + threshold + '% threshold.',
            open: true,
          })
      }
      if (s.supports.includes('history') && what !== 'current') {
        const history = await lab.ai.usage.history({ source: s.id, period: '365d' })
        patch(s.id, { history })
      }
    } catch (e) {
      const fault = e as LabError
      patch(s.id, {
        issue: fault.message,
        ...(['DENIED', 'CHANGED', 'POLICY'].includes(fault.code)
          ? { reading: undefined, history: undefined }
          : {}),
      })
    } finally {
      patch(s.id, { busy: undefined })
    }
  }
  const reload = useCallback(async (first = false) => {
    try {
      const list = await lab.ai.usage.sources()
      setSources(list)
      setError('')
      const id = await lab.settings.get<string>('source')
      const source = list.find((x) => x.id === id) ?? list[0]
      if (first && source) {
        select(source.id)
        if (lab.env.preview) await read(source, 'all')
        else {
          for (const s of list) {
            const saved = await lab.data.get<Reading>(cacheKey(s.id))
            if (saved) patch(s.id, { reading: saved })
          }
        }
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setReady(true)
    }
  }, [])
  useEffect(() => {
    void reload(true)
    void lab.settings.get<number>('threshold').then((v) => limit(v ?? 80))
    void lab.settings.get<Period>('period').then((v) => periodSet(v || '30d'))
    void lab.settings.get<boolean>('alerts').then((v) => enable(!!v))
    const unlisten = lab.data.watch((k) => {
      if (k.startsWith('current.'))
        void lab.data
          .get<Reading>(k)
          .then((reading) => patch(k.slice(8), { reading: reading || undefined }))
          .catch((e) => setError(e.message))
    })
    const t = setInterval(() => tick(Date.now()), 15000)
    const off = lab.connections.watchAccess(() => {
      void reload()
      void lab.permissions.list().then((g) => {
        if (!g.some((x) => x.capability.startsWith('ai.usage.'))) setData({})
      })
    })
    return () => {
      clearInterval(t)
      unlisten()
      off()
    }
  }, [])
  const pick = (id: string) => {
    select(id)
    void lab.settings.set('source', id)
    setPage('Overview')
  }
  const high = windows.filter((w) => w.percent != null && w.percent >= threshold)
  const resets = windows
    .filter((w) => w.resetsAt && Date.parse(w.resetsAt) > now)
    .sort((a, b) => Date.parse(a.resetsAt!) - Date.parse(b.resetsAt!))
  return (
    <div className="quota">
      <header>
        <strong className="brand">
          <Mark kind="brand" /> Quota
        </strong>
        <nav>
          {['Overview', 'Compare'].map((label) => (
            <button
              key={label}
              aria-current={label === page ? 'page' : undefined}
              onClick={() => setPage(label)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="row end">
          {lab.env.preview && <span className="sim">Simulated data</span>}
          <button onClick={() => toggle(!settings)} aria-expanded={settings}>
            <Mark kind="bell" /> Alerts &amp; sharing
          </button>
        </div>
      </header>
      <main>
        {settings && (
          <section className="card between prefs">
            <div>
              <h2>Allowance alerts</h2>
              <p>Check on refresh. Notifications need approval.</p>
            </div>
            <div className="row">
              <input
                type="range"
                min="5"
                max="100"
                step="5"
                aria-label="Alert threshold"
                value={threshold}
                onChange={(e) => {
                  limit(+e.target.value)
                  void lab.settings.set('threshold', +e.target.value)
                }}
              />
              <b>{threshold}%</b>
              <label>
                <input
                  type="checkbox"
                  checked={alerts}
                  onChange={(e) => {
                    enable(e.target.checked)
                    void lab.settings.set('alerts', e.target.checked)
                  }}
                />{' '}
                Notify me
              </label>
              <button onClick={() => toggle(false)}>Done</button>
            </div>
          </section>
        )}
        {settings && src && (
          <Controls
            key={src.id}
            source={src}
            current={current}
            threshold={threshold}
            alerts={alerts}
            forget={() => {
              patch(src.id, { reading: undefined, history: undefined })
              void reload()
            }}
          />
        )}
        {error && <p role="alert">{error}</p>}
        {!ready ? (
          <p role="status">Finding usage sources…</p>
        ) : !src ? (
          <section className="card empty">
            <Mark kind="brand" />
            <h1>Find your allowances</h1>
            <p>
              Sign in to a supported account in Lab, then refresh. No usage reading will send a model
              prompt.
            </p>
            <div className="row">
              <button
                onClick={() =>
                  void lab.connections
                    .connect({ capability: 'ai.usage.read' })
                    .then(() => reload())
                    .catch((e) => setError(e.message))
                }
              >
                Connections
              </button>
              <button onClick={() => void reload()}>Refresh</button>
            </div>
          </section>
        ) : page === 'Compare' ? (
          <>
            <h1>Compare sources</h1>
            <p>Each account stands on its own. Local activity may overlap provider totals.</p>
            {sources.map((s) => {
              const state = data[s.id] || {}
              return (
                <section className="card comparison" key={s.id}>
                  <div>
                    <button className="link" onClick={() => pick(s.id)}>
                      {s.name} <Mark kind="arrow" />
                    </button>
                    <p>
                      {s.account} · {s.billing}
                    </p>
                  </div>
                  <div>
                    {state.reading?.plan && <b>{state.reading.plan}</b>}
                    {state.reading?.windows.map((w, i) => (
                      <div key={i}>
                        {w.name} ·{' '}
                        {w.unlimited
                          ? 'Unlimited'
                          : w.percent != null
                            ? num(w.percent) + '% used'
                            : w.used + ' ' + w.unit}
                      </div>
                    ))}
                    {state.history && <p>{state.history.days.length} recorded days</p>}
                    {state.issue && <p role="alert">{state.issue}</p>}
                  </div>
                  <button
                    disabled={!!state.busy}
                    onClick={() => void read(s, s.supports.includes('current') ? 'current' : 'history')}
                  >
                    {state.busy || 'Read usage'}
                  </button>
                </section>
              )
            })}
          </>
        ) : (
          <>
            <section className="between overview">
              <div>
                <div className="row">
                  <h1>Usage overview</h1>
                  {reading?.plan && <span className="plan">{reading.plan}</span>}
                </div>
                <p>
                  {src.account} · {src.billing}
                  {reading || history ? ' · ' + clock((reading || history)!.at) : ''}
                </p>
              </div>
              <div className="row controls">
                <select aria-label="Usage source" value={src.id} onChange={(e) => pick(e.target.value)}>
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {sources.some((other) => other.id !== s.id && other.name === s.name)
                        ? ' · ' + s.account
                        : ''}
                    </option>
                  ))}
                </select>
                <button
                  className="primary"
                  disabled={!!current.busy}
                  onClick={() =>
                    void read(
                      src,
                      history ? 'all' : src.supports.includes('current') ? 'current' : 'history',
                    )
                  }
                >
                  <Mark kind="refresh" />
                  {current.busy || (!reading && !history ? 'Connect' : 'Refresh')}
                </button>
              </div>
            </section>
            {current.issue && (
              <div className="card warn" role="alert">
                {current.issue}{' '}
                <button className="link" onClick={() => void reload()}>
                  Check connections
                </button>
              </div>
            )}
            {!reading && !history && (
              <section className="card empty">
                <Mark kind="brand" />
                <h2>{current.busy || 'Connect ' + src.name}</h2>
                <p>
                  {src.origin === 'local'
                    ? 'See successful requests recorded in this Lab profile. These can overlap your provider’s totals.'
                    : 'Read only what this account reports. Your prompts stay private. No model request or charge.'}
                </p>
              </section>
            )}
            {!!reading && (
              <section className="limits">
                {windows.map((w, i) => (
                  <article key={i} className="card allowance">
                    {w.percent != null && (
                      <UI.Gauge
                        value={w.percent}
                        size={86}
                        label="used"
                        color={
                          w.percent >= threshold
                            ? 'var(--warning)'
                            : i % 2
                              ? 'var(--plot)'
                              : 'var(--accent)'
                        }
                      />
                    )}
                    <div>
                      <h3>{w.name}</h3>
                      <strong>
                        {w.unlimited
                          ? 'Unlimited'
                          : w.remaining != null
                            ? num(w.remaining) + ' ' + w.unit + ' left'
                            : w.percent != null
                              ? num(100 - w.percent) + '% left'
                              : w.used != null
                                ? num(w.used) + ' ' + w.unit + ' used'
                                : w.unit}
                      </strong>
                      {w.allowance != null && w.used != null && (
                        <p>
                          {num(w.used)} of {num(w.allowance)} {w.unit}
                        </p>
                      )}
                      {w.resetsAt && <p title={clock(w.resetsAt)}>{remaining(w.resetsAt, now)}</p>}
                    </div>
                  </article>
                ))}
                {reading.cost && (
                  <div className="card">
                    <UI.Metric
                      title="Reported cost"
                      value={reading.cost.amount + ' ' + reading.cost.currency}
                    />
                  </div>
                )}
                {!windows.length && (
                  <div className="card">
                    <h2>{reading.plan || 'Connected'}</h2>
                    <p>
                      This account reports plan information only. Check local activity under Compare for
                      turns recorded by Lab.
                    </p>
                  </div>
                )}
                {!!windows.length && (
                  <article className={'card insight ' + (high.length ? 'over' : '')}>
                    <h3>
                      {high.length
                        ? 'At your alert level'
                        : resets.length
                          ? 'Next reset'
                          : 'Your allowance'}
                    </h3>
                    {high.length ? (
                      <>
                        <strong>
                          {high[0].name} · {num(high[0].percent!)}%
                        </strong>
                        <p>
                          {high[0].resetsAt
                            ? 'Defer large tasks until ' + clock(high[0].resetsAt) + '.'
                            : 'Review the allowance before your next large task.'}
                        </p>
                      </>
                    ) : resets.length ? (
                      <>
                        <strong>{clock(resets[0].resetsAt!)}</strong>
                        <p>
                          {resets[0].name} · {remaining(resets[0].resetsAt!, now).toLowerCase()}
                        </p>
                      </>
                    ) : (
                      <p>
                        {windows.some((w) => w.percent != null)
                          ? 'Measured windows are under ' +
                            threshold +
                            '%. Review the next reading before starting a large job.'
                          : 'No limited percentage was reported. Review account terms for your planned task.'}
                      </p>
                    )}
                  </article>
                )}
              </section>
            )}
            {reading && !lab.env.preview && <Observations key={src.id} source={src} />}
            {reading && !history && src.supports.includes('history') && (
              <section className="card between">
                <div>
                  <h2>See your activity</h2>
                  <p>Compare recorded days, peak usage and trends with a separate read-only approval.</p>
                </div>
                <button onClick={() => void read(src, 'history')} disabled={!!current.busy}>
                  Load history <Mark kind="arrow" />
                </button>
              </section>
            )}
            {history && (
              <section className="activity">
                <Trend
                  history={history}
                  period={period}
                  change={(p) => {
                    periodSet(p)
                    void lab.settings.set('period', p)
                  }}
                />
              </section>
            )}
            <footer>
              {src.origin === 'local'
                ? 'Observed in this Lab profile. Do not add these figures to provider totals.'
                : 'Provider readings · Missing values are omitted.'}
            </footer>
          </>
        )}
      </main>
    </div>
  )
}
