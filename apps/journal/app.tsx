type Note = { sequence: number; at: number; data: { text: string } }
type Report = { sequence: number; at: number; data: { label: string; outcome: string } }
type Totals = { count: number; success: number; failure: number; tools: number }
type Discovery = Awaited<ReturnType<typeof lab.gateway.discover>>
type Page = { items: { sequence: number }[]; cursor: number; gap: boolean }
const stamp = (t: number) =>
  new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
function App() {
  const [items, set] = useState<Note[]>([]),
    [builds, list] = useState<Report[]>([]),
    [summary, stats] = useState<Totals>()
  const [draft, type] = useState(''),
    [providers, found] = useState<Discovery>([]),
    [app, choose] = useState('')
  const [headline, change] = useState<Totals>(),
    [cursor, mark] = useState(0),
    [watching, watch] = useState(false),
    [issue, tell] = useState(''),
    [busy, wait] = useState(false)
  const locked = useRef(false)
  async function load() {
    try {
      const [notes, recent, summary] = await Promise.all([
        lab.gateway.query<{ items: Note[] }>({ name: 'notes.list', input: { limit: 30 } }),
        lab.gateway.query<{ items: Report[] }>({ name: 'build.list', input: { limit: 20 } }),
        lab.gateway.query<Totals>({ name: 'build.summary' }),
      ])
      set(notes.items || [])
      list(recent.items || [])
      stats(summary)
    } catch (e) {
      tell(String(e))
    }
  }
  async function add() {
    if (!draft.trim() || busy) return
    wait(true)
    try {
      await lab.gateway.action({ name: 'notes.create', input: { text: draft.trim() } })
      type('')
      tell('')
      await load()
    } catch (e) {
      tell(String(e))
    } finally {
      wait(false)
    }
  }
  async function discover() {
    try {
      const all = await lab.gateway.discover()
      const compatible = all.filter(
        (p) =>
          p.capabilities.some(
            (c) => c.name === 'development.summary' && c.kind === 'query' && c.version === 1,
          ) &&
          p.capabilities.some(
            (c) => c.name === 'tool.completed' && c.kind === 'topic' && c.version === 1,
          ),
      )
      found(compatible)
      choose(compatible[0]?.id || '')
      tell(
        compatible.length
          ? ''
          : lab.env.preview
            ? 'Install the app to choose another live service.'
            : 'Install Developer Pulse and enable Gateway in Connections first.',
      )
    } catch (e) {
      tell(String(e))
    }
  }
  async function connect(quiet = false) {
    if (!app || locked.current) return
    locked.current = true
    wait(true)
    try {
      // Subscribe first so a completion between the two reads can trigger a catch-up.
      let page = await lab.gateway.consume<Page>(
        { provider: app, name: 'tool.completed', version: 1, op: 'subscribe', cursor },
        { ifGranted: quiet },
      )
      for (let n = 0; n < 6 && page.items.length >= 100; n++) {
        const more = await lab.gateway.consume<Page>(
          { provider: app, name: 'tool.completed', version: 1, op: 'subscribe', cursor: page.cursor },
          { ifGranted: true },
        )
        page = { ...more, gap: more.gap || page.gap }
      }
      const total = await lab.gateway.consume<Totals>(
        { provider: app, name: 'development.summary', version: 1, op: 'query' },
        { ifGranted: quiet },
      )
      change(total)
      mark(page.cursor || cursor)
      watch(true)
      if (!quiet) await lab.settings.set('pulseSource', app)
      await lab.settings.set('pulseCursor', { app, sequence: page.cursor })
      tell(page.gap ? 'Some earlier changes expired. Totals were read again.' : '')
    } catch (e) {
      watch(false)
      change(undefined)
      tell(quiet ? 'Review access to the selected source to resume.' : String(e))
    } finally {
      locked.current = false
      wait(false)
    }
  }
  useEffect(() => {
    void load()
    if (!lab.env.preview)
      void Promise.all([
        lab.settings.get<string>('pulseSource'),
        lab.settings.get<{ app: string; sequence: number }>('pulseCursor'),
      ]).then(
        ([source, saved]) => {
          if (source) {
            choose(source)
            mark(saved?.app === source ? saved.sequence : 0)
            watch(true)
          }
        },
        () => {},
      )
    return lab.events.subscribe((v) => {
      if (v === 'gateway') void load()
    })
  }, [])
  useEffect(() => {
    if (!watching || !app) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const update = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (locked.current) update()
        else void connect(true)
      }, 160)
    }
    const off = lab.events.subscribe((e) => {
      if (e === 'gateway:tool.completed') update()
    })
    const access = lab.connections.watchAccess(update)
    if (!headline) update()
    return () => {
      clearTimeout(timer)
      off()
      access()
    }
  }, [app, watching, cursor, headline])
  return (
    <main className="journal">
      <header>
        <span>Release notebook</span>
        <h1>Build Journal</h1>
        <p>
          {lab.env.preview
            ? 'Studio · isolated test records'
            : 'Local history · ' +
              (summary?.count || 0) +
              ' builds · ' +
              (summary?.failure || 0) +
              ' failed'}
        </p>
      </header>
      {issue && <aside role="status">{issue}</aside>}
      <section className="source">
        <div>
          <h2>{headline ? 'Developer Pulse' : 'Bring in a live summary'}</h2>
          {headline ? (
            <p data-summary>
              {headline.tools} tool calls · {headline.failure} failed · Last change #{cursor}
            </p>
          ) : (
            <p>With approval, this journal can read development totals and follow tool completions.</p>
          )}
        </div>
        {watching ? (
          <button
            disabled={busy}
            onClick={() => {
              void lab.gateway.unfollow({ provider: app, name: 'tool.completed' })
              watch(false)
              change(undefined)
              mark(0)
              choose('')
              found([])
              void lab.settings.remove('pulseSource')
            }}
          >
            Stop following
          </button>
        ) : providers.length ? (
          <div>
            <select
              aria-label="Source app"
              value={app}
              onChange={(e) => {
                choose(e.target.value)
                mark(0)
              }}
            >
              {providers.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name} · {p.id.slice(0, 8)}
                </option>
              ))}
            </select>
            <button disabled={busy} onClick={() => void connect()}>
              Connect
            </button>
          </div>
        ) : (
          <button onClick={discover}>Find sources</button>
        )}
      </section>
      <div className="columns">
        <section>
          <h2>Release notes</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <input
              aria-label="Release note"
              placeholder="What changed?"
              maxLength={320}
              value={draft}
              onChange={(e) => type(e.target.value)}
            />
            <button className="primary" disabled={!draft.trim() || busy}>
              Add note
            </button>
          </form>
          {items.map((item) => (
            <article key={item.sequence}>
              <time>{stamp(item.at)}</time>
              <p>{item.data.text}</p>
            </article>
          ))}
          {!items.length && <p>No notes yet. Add one here or use the approved notes.create action.</p>}
        </section>
        <section>
          <h2>Recent builds</h2>
          {builds.map((item) => (
            <article key={item.sequence}>
              <time>{stamp(item.at)}</time>
              <p>
                <b data-result={item.data.outcome}>
                  {item.data.outcome === 'success' ? 'Passed' : 'Failed'}
                </b>{' '}
                {item.data.label}
              </p>
            </article>
          ))}
          {!builds.length && (
            <p>
              Send a build.finished event with a label and outcome. This list will update on its own.
            </p>
          )}
        </section>
      </div>
    </main>
  )
}
