type Entry = { id: number; name: string; cpu: number | null; memory: number }
function App() {
  const [snapshot, sample] = useState<{ entries: Entry[]; at: string }>()
  const [sort, order] = useState<'cpu' | 'memory'>('memory')
  const [filter, search] = useState('')
  const [busy, reading] = useState(false)
  const [message, note] = useState('')
  const abort = useRef<AbortController | null>(null)
  async function refresh() {
    if (busy) {
      abort.current?.abort()
      return
    }
    const controller = (abort.current = new AbortController())
    reading(true)
    note('Waiting for Windows')
    try {
      const r = await lab.pc.execute(
        'sample',
        {},
        {
          signal: controller.signal,
          onProgress: (e) => {
            if (e.type === 'progress' && e.text) note(e.text)
          },
        },
      )
      if (r.simulated) note('Enable real PC tests in Studio to take a snapshot.')
      else if (r.exitCode || !r.data) note('Windows could not read its performance counters.')
      else {
        sample(r.data as { entries: Entry[]; at: string })
        note('')
      }
    } catch (e) {
      note((e as Error).message)
    } finally {
      reading(false)
    }
  }
  const rows = (snapshot?.entries || [])
    .filter((x) => x.name.toLowerCase().includes(filter.toLowerCase()) || String(x.id).includes(filter))
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1))
  const max = rows[0]?.[sort] || 1
  return (
    <main className="meter">
      <header>
        <div>
          <span className="eyebrow">
            Windows · {snapshot ? new Date(snapshot.at).toLocaleTimeString() : 'On demand'}
          </span>
          <h1>Process Lens</h1>
          <p>
            {snapshot
              ? snapshot.entries.length + ' processes observed'
              : 'Compare CPU and memory in one local snapshot.'}
          </p>
        </div>
        <button className="primary" onClick={refresh}>
          {busy ? 'Stop' : snapshot ? 'Refresh' : 'Take snapshot'}
        </button>
      </header>
      {message && (
        <p role="status" className="message">
          {message}
        </p>
      )}
      {snapshot && (
        <div className="toolbar">
          <input
            aria-label="Filter processes"
            placeholder="Search process or PID"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Rank by"
            value={sort}
            onChange={(e) => order(e.target.value as 'cpu' | 'memory')}
          >
            <option value="memory">Working set</option>
            <option value="cpu">CPU usage</option>
          </select>
        </div>
      )}
      <div className="list">
        {!snapshot ? (
          <div className="empty">
            <svg
              width="142"
              height="62"
              viewBox="0 0 142 62"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="8"
              aria-hidden="true"
            >
              {[11, 22, 32, 14, 46, 22, 35, 17, 26, 38, 12].map((h, i) => (
                <path key={i} d={'M' + (11 + i * 12) + ' 53v-' + h} opacity={i === 4 ? 1 : 0.38} />
              ))}
            </svg>
            <h2>Ready to measure</h2>
            <p>No background monitoring. Paths and commands stay out of the report.</p>
          </div>
        ) : !rows.length ? (
          <p className="empty">No matching processes</p>
        ) : (
          rows.map((r, i) => (
            <div className="row" key={r.id}>
              <span className="rank">{i + 1}</span>
              <div className="title">
                <div>
                  <strong>{r.name}</strong>
                  <small>PID {r.id}</small>
                </div>
              </div>
              <div className="plot">
                <span style={{ width: (100 * (r[sort] ?? 0)) / max + '%' }} />
              </div>
              <span className="num">
                <strong>
                  {sort === 'cpu'
                    ? r.cpu == null
                      ? '—'
                      : r.cpu + '%'
                    : (r.memory / 1048576).toFixed(1) + ' MiB'}
                </strong>
              </span>
            </div>
          ))
        )}
      </div>
      <footer>
        Bars compare the visible processes. Shared memory can appear in more than one working set.
      </footer>
    </main>
  )
}
