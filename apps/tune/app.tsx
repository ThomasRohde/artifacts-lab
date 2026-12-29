// Public SDK only. The last completed map stays in this app's private storage.
// Preserve earlier checkups and receipts independently of the saved map.
type Drive = {
  name: string
  path: string
  kind: string
  format: string
  capacity: number
  available: number
  free: number
  system: boolean
}
type Volumes = { drives: Drive[]; places: { name: string; path: string }[] }
type Entry = {
  key?: string
  stamp?: string
  risks?: number
  path: string
  category: string
  folder: boolean
  logical: number
  local: number
  changed: number
  shared: number
  unknown: number
  cloud: number
  skipped: number
  files: number
  dirs: number
}
type Opportunity = Entry & {
  projectPath?: string
  group: string
  signature: string
  original: string | null
  reason: string
  evidence: string
  rebuild: string
  risk: string
  action: string
  activity: string
  eligible: boolean
  npm?: boolean
  estimate: number
}
type Counting = {
  files: number
  dirs: number
  local: number
  logical: number
  shared: number
  skipped: number
  cloud: number
  unknown: number
  folders: Entry[]
  elapsed: number
}
type Snapshot = Counting & {
  roots: string[]
  at: number
  largest: Entry[]
  opportunities: Opportunity[]
  exclusions: string[]
  partial: boolean
  overlaps: number
  managedFiles: number
  managedFolders: number
  managedLocal: number
  offline: number
  redirected: number
  denied: number
  omitted: number
}
type Target = { path: string; local: number; signature: string; original: string }
type ItemResult = {
  ok: boolean
  recycleOnly?: boolean
  collected?: number
  state: string
  detail: string
  path: string
  local: number
  key: string
  token: string
}
type Free = { drive: string; before: number; after: number }
type Receipt = {
  changed?: Entry | null
  action: string
  rows: ItemResult[]
  drives: Free[]
  stopped?: boolean
}
type Log = {
  at: number
  op: string
  label: string
  roots: string[]
  size: number
  items: number
  elapsed: number
  logical?: number
  skipped?: number
  receipt?: Receipt
}
type Reading = {
  at: string
  totalMB: number
  freeMB: number
  cores: number
  uptimeHours: number
  loadPercent: number | null
}
type Health = {
  reading: Reading
  processor: string
  os: string
  architecture: string
  build: string
  processes: { name: string; id: number; memory: number; cpu: number | null }[]
  observed: number
  restart: boolean | null
  update: null | { title: string; at: string; result: number }
}
type Network = {
  adapters: {
    name: string
    device: string
    status: string
    rate: string
    connection: string
    ipv4: string
    ipv6: string
    wireless: boolean
  }[]
  ssid: string | null
  signal: number | null
  at: string
}
type Shortcut = { name: string; mode: string; stamp: string; scope: string; location: string }
type Startup = { entries: Shortcut[]; startup: string; inactive: string }
type Program = {
  name: string
  publisher: string
  size: number | null
  scope: string
  version: string
  installed: string
}
type Software = { apps: Program[]; limited: boolean }
type Progress = {
  op: string
  start: number
  message: string
  counts?: Counting
  percent?: number
  rows: ItemResult[]
  drives: Free[]
}
type Page = 'Storage' | 'Clean up' | 'Performance' | 'Network' | 'Startup' | 'Applications' | 'History'
const pages: Page[] = [
  'Storage',
  'Clean up',
  'Performance',
  'Network',
  'Startup',
  'Applications',
  'History',
]
const symbols: Record<string, string> = {
  Storage: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 3v18m0-10h9',
  'Clean up':
    'M15 5l4-3m-6 7 3-4 3 3-3 3M5 10c4 1 6-1 8-2l4 4c-3 5-6 8-12 9l2-4c-2 1-4 0-5-1 4-1 4-3 3-6ZM5 3v5M2.5 5.5h5M19 16v5m-2.5-2.5h5',
  Performance: 'M2 12h5l3-9 4 18 3-9h5',
  Network: 'M2.5 8a15 15 0 0 1 19 0M6 12a10 10 0 0 1 12 0m-9 4a5 5 0 0 1 6 0m-3 4v-.5',
  Startup: 'M13 2 4 14h7l-1 8L20 9h-8z',
  Applications: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  History: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  open: 'M5 19 19 5M6 5h13v13',
  check: 'm4 12 5 5L20 6',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  close: 'm6 6 12 12M6 18 18 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  scan: 'M3 9V5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4M3 15v4a2 2 0 0 0 2 2h4m6 0h4a2 2 0 0 0 2-2v-4M2 12h20',
  folder: 'M3 7V5a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 9h18',
  file: 'M5 3h9l5 5v13H5zM13 3v6h6m-10 4h6m-6 4h4',
  drive: 'M2 14l3-9h14l3 9v5H2zm0 0h20m-16 2.5h.2m3 0h.2',
  plus: 'M4 12h16m-8-8v16',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  info: 'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 11v5m0-9v.4',
  refresh: 'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  bin: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
  shield: 'M12 2c3 2 6 3 9 3 0 9-2 13-9 17-7-4-9-8-9-17 3 0 6-1 9-3Zm-4 9 3 3 5-5',
  stop: 'M6 6h12v12H6z',
  dots: 'M4 12h.2m7.8 0h.2m7.8 0h.2',
}
function I({ n, size = 17 }: { n: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      aria-hidden="true"
    >
      <path d={symbols[n] || symbols.info} />
    </svg>
  )
}
const fmt = (n: number) => n.toLocaleString()
const b = (n: number | null | undefined) => {
  if (n == null || n < 0 || !Number.isFinite(n)) return '—'
  if (n < 1024) return n + ' B'
  const i = Math.min(5, Math.floor(Math.log(n) / Math.log(1024)))
  return (
    +(n / 1024 ** i).toFixed(n / 1024 ** i >= 100 ? 1 : 2) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'][i]
  )
}
const when = (t: number | string) =>
  new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const day = (t: number | string) =>
  new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
const duration = (ms: number) =>
  ms < 1000
    ? ms + ' ms'
    : ms < 60000
      ? (ms / 1000).toFixed(1) + ' s'
      : Math.floor(ms / 60000) + 'm ' + (Math.floor(ms / 1000) % 60) + 's'
const base = (path: string) => path.split('\\').filter(Boolean).pop() || path
const parent = (path: string) =>
  path.length <= 3 ? '' : path.slice(0, Math.max(3, path.lastIndexOf('\\')))
const under = (path: string, root: string) =>
  !root || path === root || path.startsWith(root.endsWith('\\') ? root : root + '\\')
const total = <T,>(a: T[], fn: (v: T) => number) => a.reduce((n, x) => n + fn(x), 0)
const change = (f: Free) =>
  f.before < 0 || f.after < 0
    ? 'Unavailable'
    : (f.after > f.before ? '+' : f.after < f.before ? '−' : '') + b(Math.abs(f.after - f.before))
const slim = (v: Opportunity): Target => ({
  path: v.path,
  local: v.estimate,
  signature: v.signature,
  original: v.original || '',
})
const labels: Record<string, string> = {
  scan: 'Scanning',
  volumes: 'Finding drives',
  review: 'Verifying',
  'npm-verify': 'Verifying npm cache',
  recycle: 'Recycling',
  'recycle-item': 'Moving to the Recycle Bin',
  permanent: 'Deleting',
  restore: 'Restoring',
  health: 'Sampling Windows',
  network: 'Checking connection',
  startup: 'Reading startup entries',
  'startup-change': 'Moving shortcut',
  software: 'Reading installed apps',
  settings: 'Opening Settings',
}
const screen: Partial<Record<Page, string>> = {
  Performance: 'health',
  Network: 'network',
  Startup: 'startup',
  Applications: 'software',
}
// The last completed map is local to this app and scope. Store paths and
// metadata, never file contents. Write the new slot before changing the head.
type Hidden = {
  path: string
  token: string
  local: number
  logical: number
  files: number
  dirs: number
}
type MapBook = { snapshot: Snapshot; removed: Hidden[]; adjusted?: number; volumes?: Volumes }
type MapIndex = { version: 1; slot: 'a' | 'b'; parts: number; length: number; at: number }
const mapKey = lab.env.preview ? 'tune-preview-map-v1' : 'tune-map-v1'
const partSize = 180000
const validIndex = (head: MapIndex) =>
  head.version === 1 &&
  (head.slot === 'a' || head.slot === 'b') &&
  Number.isInteger(head.parts) &&
  head.parts >= 1 &&
  head.parts <= 32 &&
  head.length > 0 &&
  head.parts === Math.ceil(head.length / partSize)
const partKey = (head: MapIndex, i: number) => mapKey + '-' + head.slot + '-' + i
async function restoreMap(): Promise<MapBook | undefined> {
  const head = await lab.data.get<MapIndex>(mapKey)
  if (!head) return
  if (!validIndex(head)) throw Error('Incomplete saved map')
  const rows = await Promise.all(
    Array.from({ length: head.parts }, (_, i) => lab.data.get<string>(partKey(head, i))),
  )
  const text = rows.join('')
  if (rows.some((x) => typeof x !== 'string') || text.length !== head.length)
    throw Error('Incomplete saved map')
  const book = JSON.parse(text) as MapBook
  const s = book?.snapshot
  if (
    s?.at !== head.at ||
    !Number.isFinite(s.at) ||
    !Array.isArray(s.roots) ||
    !s.roots.length ||
    !Array.isArray(s.folders) ||
    !Array.isArray(s.largest) ||
    !Array.isArray(s.opportunities) ||
    !Array.isArray(s.exclusions) ||
    !Array.isArray(book.removed) ||
    !s.roots.every((path) => typeof path === 'string' && path.length > 2) ||
    ![...s.folders, ...s.largest, ...s.opportunities, ...book.removed].every(
      (e) =>
        typeof e?.path === 'string' && Number.isFinite(e.local) && s.roots.some((r) => under(e.path, r)),
    )
  )
    throw Error('Invalid saved map')
  return book
}
async function saveMap(book: MapBook | undefined) {
  const old = await lab.data.get<MapIndex>(mapKey)
  if (!book) {
    await lab.data.remove(mapKey)
    await lab.data.remove(mapKey + '-place')
    // Forget also removes any uncommitted parts from an interrupted save.
    const parts = (await lab.data.keys()).filter(
      (k) => k.startsWith(mapKey + '-') && /^[ab]-[0-9]{1,2}$/.test(k.slice(mapKey.length + 1)),
    )
    await Promise.all(parts.map((k) => lab.data.remove(k)))
    return
  }
  const text = JSON.stringify(book)
  const head: MapIndex = {
    version: 1,
    slot: old?.slot === 'a' ? 'b' : 'a',
    parts: Math.ceil(text.length / partSize),
    length: text.length,
    at: book.snapshot.at,
  }
  if (!validIndex(head)) throw Error('This map exceeds the saved map limit.')
  for (let i = 0; i < head.parts; i++)
    await lab.data.set(partKey(head, i), text.slice(i * partSize, (i + 1) * partSize))
  await lab.data.set(mapKey, head)
  if (old && validIndex(old))
    await Promise.all(
      Array.from({ length: old.parts }, (_, i) => lab.data.remove(partKey(old, i)).catch(() => {})),
    )
}

// Retain the immutable snapshot so restoring a recycled item can put its rows
// back. Only apply confirmed changes. Other applications may change the disk.
function visibleMap(book: MapBook): Snapshot {
  const s = book.snapshot
  if (!book.removed.length) return s
  const bySize = book.removed.slice().sort((a, b) => a.path.length - b.path.length)
  const top: Hidden[] = []
  for (const item of bySize) if (!top.some((p) => under(item.path, p.path))) top.push(item)
  const kept = (e: Entry) => !top.some((r) => under(e.path, r.path))
  const adjust = <T extends { local: number; logical: number; files: number; dirs: number }>(
    src: T,
    path: string,
  ) => {
    const row = { ...src }
    for (const r of top)
      if (under(r.path, path)) {
        for (const field of ['local', 'logical', 'files', 'dirs'] as const)
          row[field] = Math.max(0, row[field] - r[field])
      }
    return row
  }
  return {
    ...adjust(s, ''),
    folders: s.folders.filter(kept).map((row) => adjust(row, row.path)),
    largest: s.largest.filter(kept),
    opportunities: s.opportunities.filter(
      (e) =>
        kept(e) &&
        !top.some((r) => under(r.path, e.path) || (!!e.original && under(e.original, r.path))),
    ),
  }
}
function reconcileMap(book: MapBook, receipt: Receipt): MapBook {
  const s = book.snapshot
  const entries = [...s.folders, ...s.largest, ...s.opportunities]
  let removed = book.removed.slice()
  for (const row of receipt.rows) {
    if (!row.ok && row.state !== 'Check Recycle Bin') continue
    if (receipt.action === 'restore') {
      removed = removed.filter((r) => r.path !== row.path || (r.token && r.token !== row.token))
    } else if (receipt.action === 'recycle' || receipt.action === 'permanent') {
      const match = entries.find((x) => x.path === row.path)
      if (!match) continue
      removed = removed.filter((x) => x.path !== row.path)
      removed.push({
        path: row.path,
        token: row.token,
        logical: match.logical,
        local: match.local,
        files: match.files,
        dirs: match.dirs,
      })
    }
  }
  return { ...book, removed, adjusted: Date.now() }
}

function OneLine({ children }: { children: string }) {
  return (
    <span className="one" title={children}>
      {children}
    </span>
  )
}
function Tag({ color = '', children }: { color?: string; children: React.ReactNode }) {
  return <span className={'tag ' + color}>{children}</span>
}
function Meter({ value }: { value: number }) {
  return (
    <div className="meter" aria-hidden="true">
      <div style={{ width: Math.max(0, Math.min(value, 100)) + '%' }} />
    </div>
  )
}
function Filter({ value, change, hint }: { value: string; change: (v: string) => void; hint: string }) {
  return (
    <label className="filter">
      <I n="search" size={16} />
      <input
        aria-label={hint}
        placeholder={hint}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button aria-label="Clear search" onClick={() => change('')}>
          <I n="close" size={15} />
        </button>
      )}
    </label>
  )
}
function Switch({
  items,
  value,
  change,
}: {
  items: string[]
  value: string
  change: (s: string) => void
}) {
  return (
    <div className="switch">
      {items.map((s) => (
        <button key={s} aria-pressed={s === value} onClick={() => change(s)}>
          {s}
        </button>
      ))}
    </div>
  )
}
function Cover({
  children,
  title,
  close,
}: {
  children: React.ReactNode
  title: string
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
    return () => {
      el?.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="dialogHead">
        <h2>{title}</h2>
        <button className="quiet square" aria-label="Close dialog" onClick={close}>
          <I n="close" size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
function Notice({ children, warning = false }: { children: React.ReactNode; warning?: boolean }) {
  return (
    <div className={'notice' + (warning ? ' amber' : '')}>
      <I n="info" size={17} />
      <div>{children}</div>
    </div>
  )
}
function Metrics({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="metrics">
      {items.map(([key, v]) => (
        <div key={key}>
          <small>{key}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}

function Illustration() {
  return (
    <svg className="folderArt" viewBox="0 0 310 210" aria-hidden="true">
      <defs>
        <linearGradient id="tray" x1="0" x2="0.8" y1="0" y2="1">
          <stop stopColor="#769dff" />
          <stop offset="1" stopColor="#2d55d8" />
        </linearGradient>
        <linearGradient id="sheet" x1="0.5" y1="0" x2=".6" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#d7e7ff" />
        </linearGradient>
        <linearGradient id="face" x1="0.2" y1="0" x2="0.7" y2="1">
          <stop stopColor="#78b8ff" />
          <stop offset="1" stopColor="#315cee" />
        </linearGradient>
        <pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="1" fill="#8099ee" opacity=".42" />
        </pattern>
      </defs>
      <rect x="4" y="12" width="300" height="184" rx="40" fill="url(#dots)" />
      <ellipse cx="153" cy="179" rx="110" ry="14" fill="#304cab" opacity=".14" />
      <g transform="translate(24,5) rotate(-8 125 96)">
        <path
          d="M37 67Q34 51 49 51H99Q107 51 114 60L124 71H213Q225 71 225 83V165Q225 178 211 178H68Q55 178 53 163Z"
          fill="url(#tray)"
          stroke="#345fe2"
          strokeWidth="2"
        />
        <rect x="66" y="55" width="149" height="93" rx="9" fill="#b9d1ff" transform="rotate(6 139 93)" />
        <rect
          x="77"
          y="30"
          width="139"
          height="117"
          rx="10"
          fill="url(#sheet)"
          stroke="#a9c2f7"
          strokeWidth="1.5"
        />
        <g transform="translate(92 45)">
          <rect width="57" height="38" rx="4" fill="#496ff1" />
          <rect x="62" width="46" height="18" rx="4" fill="#43beab" />
          <rect x="62" y="23" width="26" height="15" rx="3" fill="#ffa36c" />
          <rect x="92" y="23" width="16" height="15" rx="3" fill="#f3c55f" />
        </g>
        <path
          d="M53 165 61 108Q62 98 75 98H131L143 90Q148 87 154 87H232Q245 87 242 100L227 163Q224 178 209 178H66Q52 178 53 165"
          fill="url(#face)"
          stroke="#537ef6"
          strokeWidth="1.5"
        />
        <path d="M80 107h45" stroke="#fff" strokeWidth="4" opacity=".56" strokeLinecap="round" />
        <circle
          cx="174"
          cy="132"
          r="25"
          fill="#d2eaff"
          fillOpacity=".75"
          stroke="#f8fbff"
          strokeWidth="5"
        />
        <path d="m193 151 24 24" stroke="#143cae" strokeWidth="11" strokeLinecap="round" />
        <path
          d="m162 137 8-8 7 5 9-12"
          fill="none"
          stroke="#2455e1"
          strokeWidth="4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
function Start({
  begin,
  pick,
  blocked,
  logs,
  history,
}: {
  begin: () => void
  pick: () => void
  blocked: boolean
  logs: Log[]
  history: () => void
}) {
  const last = logs.find((x) => x.op === 'scan')
  return (
    <div className="startArea">
      <section className="intro">
        <div>
          <h2>Where’s my space going?</h2>
          <p>
            Map an entire drive or zoom in on a folder. See which projects take up the most room and
            check what you can safely clear.
          </p>
          <div className="actions">
            <button disabled={blocked} className="primary" onClick={begin}>
              <I n="drive" />
              Find drives &amp; folders
            </button>
            <button onClick={pick} disabled={blocked}>
              <I n="folder" />
              Choose folder
            </button>
          </div>
        </div>
        <Illustration />
      </section>
      {last && (
        <button className="wideLink" onClick={history}>
          <I n="History" />
          <span>
            <b>Last scan · {last.label}</b>
            <small>
              {when(last.at)} · {fmt(last.items)} files · {b(last.size)} on disk
            </small>
          </span>
          <I n="right" />
        </button>
      )}
      <section className="steps">
        <h3>How it works</h3>
        {[
          [
            'scan',
            'Read file details',
            'Tune checks names, sizes and dates. It skips linked folders and leaves offline files in the cloud.',
          ],
          [
            'Storage',
            'Explore the map',
            'Larger areas use more local space. Select one to inspect its contents.',
          ],
          [
            'shield',
            'Decide what to remove',
            'Review exact targets and approve each cleanup separately. Ordinary removals go to the Recycle Bin.',
          ],
        ].map(([icon, title, copy]) => (
          <div key={title}>
            <span className="glyph">
              <I n={icon} size={19} />
            </span>
            <div>
              <b>{title}</b>
              <p>{copy}</p>
            </div>
          </div>
        ))}
      </section>
      <div className="trust">
        <I n="lock" size={15} />
        No background scans. You choose when Windows runs a check.
      </div>
    </div>
  )
}
function Choose({
  volumes,
  roots,
  set,
  pick,
  scan,
  blocked,
  refresh,
}: {
  volumes?: Volumes
  roots: string[]
  set: (v: string[]) => void
  pick: () => void
  scan: () => void
  blocked: boolean
  refresh: () => void
}) {
  const places = volumes?.places || []
  const extras = roots.filter((p) => ![...places, ...(volumes?.drives || [])].some((x) => x.path === p))
  const toggle = (p: string) => set(roots.includes(p) ? roots.filter((x) => x !== p) : [...roots, p])
  const reduced = roots.some((r) =>
    roots.some((x) => x !== r && under(r.toLowerCase(), x.toLowerCase())),
  )
  return (
    <div className="choose">
      <div className="line">
        <h2>Choose what to scan</h2>
        <button className="quiet" onClick={refresh} disabled={blocked}>
          <I n="refresh" size={15} />
          {volumes ? 'Refresh' : 'Find drives'}
        </button>
      </div>
      {!!volumes?.drives.length && (
        <div className="volumes">
          {volumes.drives.map((d) => (
            <button key={d.path} aria-pressed={roots.includes(d.path)} onClick={() => toggle(d.path)}>
              <span className="line">
                <span className="pair">
                  <span className="glyph">
                    <I n="drive" size={22} />
                  </span>
                  <span className="col">
                    <b>
                      {d.name || (d.system ? 'Windows' : 'Local drive')} ({d.path.slice(0, 2)})
                    </b>
                    <small>
                      {d.kind} · {d.format}
                    </small>
                  </span>
                </span>
                <span className="check">
                  <I n="check" size={15} />
                </span>
              </span>
              <Meter value={100 * (1 - d.free / d.capacity)} />
              <span className="line">
                <b>{b(d.available)} available</b>
                <small>
                  {b(d.capacity - d.free)} used · {b(d.capacity)} total
                </small>
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="line">
        <h3>Folders</h3>
        <button className="quiet" onClick={pick} disabled={blocked || roots.length >= 24}>
          <I n="plus" />
          Add folder
        </button>
      </div>
      <div className="places">
        {[...places, ...extras.map((path) => ({ path, name: base(path) }))].map(({ name, path }) => (
          <button
            key={name + path}
            title={path}
            aria-pressed={roots.includes(path)}
            onClick={() => toggle(path)}
          >
            <I n="folder" size={20} />
            <span className="col">
              <b>{name}</b>
              <OneLine>{path}</OneLine>
            </span>
            <span className="check">
              <I n="check" size={14} />
            </span>
          </button>
        ))}
      </div>
      {reduced && (
        <Notice>
          Nested locations are included once. Selecting Home already covers its subfolders.
        </Notice>
      )}
      <div className="actionBar">
        <div>
          <b>{roots.length ? roots.length + ' selected' : 'Select one or more locations'}</b>
          <small>Local file metadata only · No changes</small>
        </div>
        <button
          className="primary"
          disabled={!roots.length || blocked || roots.length > 24}
          onClick={scan}
        >
          <I n="scan" />
          Start scan
        </button>
      </div>
    </div>
  )
}

type EntryAction = (entry: Entry) => void
type MenuPoint = { entry: Entry; x: number; y: number; anchor: HTMLElement }
function unavailable(entry: Entry) {
  if (entry.path.length <= 3) return 'A drive cannot go to the Recycle Bin. Choose an item inside it.'
  if (!entry.key || !entry.stamp)
    return 'Windows did not provide an identity for this item. Scan its parent again when it is available.'
  if (entry.path.length > 4096) return 'The full path is too long to pass to Windows safely.'
  return ''
}

function SelectionMenu({
  menu,
  dismiss,
  inspect,
  explore,
  remove,
}: {
  menu: MenuPoint
  dismiss: () => void
  inspect: EntryAction
  explore: EntryAction
  remove: EntryAction
}) {
  const panel = useRef<HTMLDivElement>(null)
  const { entry } = menu
  const reason = unavailable(entry)
  useEffect(() => {
    const el = panel.current
    if (!el) return
    const fix = () => {
      el.style.left = Math.max(6, Math.min(menu.x, innerWidth - el.offsetWidth - 7)) + 'px'
      el.style.top = Math.max(6, Math.min(menu.y, innerHeight - el.offsetHeight - 7)) + 'px'
    }
    fix()
    el.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
    window.addEventListener('resize', fix)
    return () => window.removeEventListener('resize', fix)
  }, [menu])
  function choose(action?: EntryAction) {
    menu.anchor.focus({ preventScroll: true })
    dismiss()
    action?.(entry)
  }
  return (
    <div
      className="menuCurtain"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) choose()
      }}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={() => choose()}
    >
      <div
        role="menu"
        aria-label={'Actions for ' + base(entry.path)}
        ref={panel}
        className="mapMenu"
        style={{ left: menu.x, top: menu.y }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault()
            choose()
            return
          }
          if (e.key === 'Delete' && !reason) {
            e.preventDefault()
            choose(remove)
            return
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          const buttons = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'),
          )
          const i = buttons.findIndex((x) => x === document.activeElement)
          const next =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? buttons.length - 1
                : (i + buttons.length + (e.key === 'ArrowDown' ? 1 : -1)) % buttons.length
          buttons[next]?.focus()
        }}
      >
        <div className="menuTarget" title={entry.path}>
          <I n={entry.folder ? 'folder' : 'file'} />
          <OneLine>{base(entry.path)}</OneLine>
          <small>{b(entry.local)}</small>
        </div>
        {entry.folder && (
          <button role="menuitem" onClick={() => choose(explore)}>
            <I n="Storage" />
            Explore folder
          </button>
        )}
        <button role="menuitem" onClick={() => choose(inspect)}>
          <I n="info" />
          Show details
        </button>
        <div role="separator" />
        {reason ? (
          <p>{reason}</p>
        ) : (
          <button
            className="trashChoice"
            role="menuitem"
            aria-label="Move to Recycle Bin"
            onClick={() => choose(remove)}
          >
            <I n="bin" />
            Move to Recycle Bin…<kbd>Del</kbd>
          </button>
        )}
      </div>
    </div>
  )
}
type MenuBindings = (entry: Entry) => {
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void
}

type ManualReview = { entry: Entry; changed?: boolean; note?: string; kept?: boolean }
function risksFor(item: Entry) {
  const risks: string[] = []
  const f = item.risks || 0
  if (
    f & 32 ||
    (/^[a-z]:\\(?:windows|program files(?: \(x86\))?|programdata|users)(?:\\|$)/i.test(item.path) &&
      (!/^[a-z]:\\users\\/i.test(item.path) || /^[a-z]:\\users\\[^\\]+$/i.test(item.path))) ||
    /\\(?:appdata|windowsapps)(?:\\|$)/i.test(item.path)
  )
    risks.push(
      'Windows or an app may depend on this location. Removing it could stop programs from working or erase their settings.',
    )
  if (f & 8)
    risks.push(
      'A program was running here during the scan. Close it and save your work before continuing.',
    )
  if (f & 1 || item.category === 'Project' || /\\\.git(?:\\|$)/i.test(item.path))
    risks.push(
      'This may include source code, local changes or Git history. Check that you have another copy of work you want to keep.',
    )
  if (f & 2)
    risks.push(
      'This location may contain private settings or keys. Losing them could affect access to your accounts.',
    )
  if (f & 16 || /\\(?:Documents|Desktop|Pictures|Videos|Music)(?:\\|$)/i.test(item.path))
    risks.push('This may be an original file or a backup. Tune has not verified another copy.')
  if (f & 4 || /\\(?:OneDrive[^\\]*|Dropbox|Google Drive)(?:\\|$)/i.test(item.path))
    risks.push(
      'This location may include links or synced files. A cloud service may also remove files from other devices.',
    )
  if (item.skipped || item.unknown)
    risks.push('Some contents could not be measured. Moving this folder includes those items too.')
  if (item.shared) risks.push('Some files have other links. Moving them may free less space than shown.')
  return risks
}

function TrashReview({
  review,
  cancel,
  confirm,
}: {
  review: ManualReview
  cancel: () => void
  confirm: EntryAction
}) {
  const { entry: e, changed, note } = review
  const risks = risksFor(e)
  const reason = unavailable(e) || note
  return (
    <Cover title={reason ? 'Item kept' : 'Move to Recycle Bin?'} close={cancel}>
      <div className="dialogBody mapReview">
        {review.kept && (
          <Notice warning>
            This item was kept during cleanup. Check it on its own before moving it. Nothing else from
            the earlier selection will be moved.
          </Notice>
        )}
        {changed && (
          <Notice warning>
            Nothing was moved. This item changed since the scan. Check the current details before
            deciding again.
          </Notice>
        )}
        <div className="reviewItem">
          <span className="glyph">
            <I n={e.folder ? 'folder' : 'file'} size={23} />
          </span>
          <div>
            <h3 dir="auto">{base(e.path)}</h3>
            <span className="path" dir="ltr">
              {e.path}
            </span>
          </div>
        </div>
        <div className="reviewFacts">
          <strong>{b(e.local)} on disk</strong>
          <span>
            {e.folder
              ? fmt(e.files) + ' files · ' + fmt(Math.max(0, e.dirs - 1)) + ' subfolders'
              : e.category}
          </span>
          {!!e.changed && <span>Modified {when(e.changed)}</span>}
        </div>
        {reason ? (
          <Notice warning>{reason}</Notice>
        ) : (
          <>
            {!!risks.length && (
              <div className="riskText">
                <div className="pair">
                  <I n="shield" size={18} />
                  <b>Check before moving</b>
                </div>
                {risks.map((r) => (
                  <p key={r}>{r}</p>
                ))}
              </div>
            )}
            <p>
              {e.folder ? 'The whole folder moves, including hidden files. ' : 'Only this file moves. '}
              Tune rechecks it before moving it. Space usually stays in use until you empty the Recycle
              Bin.
            </p>
            <small>
              You can restore the item from History while it’s in the Recycle Bin. Lab will ask you to
              approve this move.
            </small>
          </>
        )}
      </div>
      <div className="dialogFoot">
        <button onClick={cancel}>{reason ? 'Close' : 'Cancel'}</button>
        {!reason && (
          <button className={risks.length ? 'danger' : 'primary'} onClick={() => confirm(e)}>
            <I n="bin" />
            Move to Recycle Bin
          </button>
        )}
      </div>
    </Cover>
  )
}

type MapPlace = { path: string; mode: string; term: string; category: string; n: number }
const placeAt = (path: string): MapPlace => ({
  path,
  mode: 'Folders',
  term: '',
  category: 'All types',
  n: 40,
})
type Cell = { key: string; label: string; size: number; entry?: Entry }
type Tile = Cell & { x: number; y: number; w: number; h: number; index: number }
// Recursive balanced partitions give small cells a minimum usable aspect ratio.
function layout(items: Cell[], w = 920, h = 258, x = 0, y = 0, index = 0): Tile[] {
  if (!items.length || w <= 0 || h <= 0) return []
  if (items.length === 1) return [{ ...items[0], x, y, w, h, index }]
  const sum = total(items, (a) => a.size)
  let cut = 1,
    left = items[0].size
  while (cut < items.length - 1 && Math.abs(sum / 2 - left - items[cut].size) < Math.abs(sum / 2 - left))
    left += items[cut++].size
  const ratio = left / sum
  if (w >= h)
    return [
      ...layout(items.slice(0, cut), w * ratio, h, x, y, index),
      ...layout(items.slice(cut), w * (1 - ratio), h, x + w * ratio, y, index + cut),
    ]
  return [
    ...layout(items.slice(0, cut), w, h * ratio, x, y, index),
    ...layout(items.slice(cut), w, h * (1 - ratio), x, y + h * ratio, index + cut),
  ]
}
function Boxes({
  entries,
  area,
  act,
  actions,
}: {
  entries: Entry[]
  area: number
  act: EntryAction
  actions: MenuBindings
}) {
  const use = entries.filter((item) => item.local > area * 0.006).slice(0, 12)
  const cells: Cell[] = use.map((e) => ({ label: base(e.path), size: e.local, key: e.path, entry: e }))
  const rest = Math.max(0, area - total(use, (e) => e.local))
  if (rest > 0) cells.push({ label: 'Other files & folders', size: rest, key: 'other' })
  const [hover, inspect] = useState<Cell>()
  const sorted = cells.sort((a, b) => b.size - a.size)
  return (
    <>
      <div className="map" onMouseLeave={() => inspect(undefined)}>
        {layout(sorted).map((t) => (
          <button
            className={'cell ' + (t.entry ? 'tile' + (t.index % 10) : 'misc')}
            key={t.key}
            {...(t.entry ? actions(t.entry) : {})}
            style={{
              width: (100 * t.w) / 920 + '%',
              height: (100 * t.h) / 258 + '%',
              left: (100 * t.x) / 920 + '%',
              top: (100 * t.y) / 258 + '%',
            }}
            title={
              (t.entry?.path || 'Combined total. Choose one item from the lists below.') +
              ' · ' +
              b(t.size)
            }
            aria-label={t.label + ' ' + b(t.size)}
            onMouseEnter={() => inspect(t)}
            onFocus={() => inspect(t)}
            onBlur={() => inspect(undefined)}
            aria-disabled={!t.entry}
            onClick={() => t.entry && act(t.entry)}
          >
            <span className="cellBody">
              {t.w > 69 && t.h > 30 && (
                <>
                  <b>{t.label}</b>
                  {t.h > 54 && <span>{b(t.size)}</span>}
                </>
              )}
              {t.w > 132 && t.h > 116 && <strong>{Math.round((t.size * 100) / area)}%</strong>}
            </span>
          </button>
        ))}
        {!area && <p>No local file allocation was measured here.</p>}
      </div>
      <div className="mapCaption">
        <I n="info" size={14} />
        <OneLine>
          {hover
            ? hover.entry
              ? hover.entry.path + ' · ' + b(hover.size)
              : 'This block groups smaller items. Choose an individual file or folder in the lists below.'
            : 'Select to explore. Right-click a file or folder to move it to the Recycle Bin.'}
        </OneLine>
      </div>
    </>
  )
}

function ScanProgress({
  job,
  stopped = false,
  stop,
}: {
  job: Progress
  stopped?: boolean
  stop: () => void
}) {
  const [clock, now] = useState(Date.now())
  useEffect(() => {
    if (!stopped) {
      const id = setInterval(() => now(Date.now()), 500)
      return () => clearInterval(id)
    }
  }, [stopped])
  const c = job.counts
  return (
    <section className="card progress" aria-live="polite">
      <div className="line">
        <div className="pair">
          <span className="glyph">
            <I n={job.op === 'scan' ? 'scan' : 'drive'} size={21} />
          </span>
          <div>
            <h3>{stopped ? 'Scan stopped' : labels[job.op] || 'Working'}</h3>
            <small>
              {duration(stopped ? c?.elapsed || 0 : Math.max(0, clock - job.start))}{' '}
              {stopped ? '· Partial results only' : ''}
            </small>
          </div>
        </div>
        {!stopped && (
          <button onClick={stop}>
            <I n="stop" size={15} />
            Stop
          </button>
        )}
      </div>
      {!stopped &&
        (job.percent && job.op !== 'scan' ? (
          <Meter value={job.percent} />
        ) : (
          <div className="busyLine" />
        ))}
      <OneLine>{job.message}</OneLine>
      {c && (
        <Metrics
          items={[
            ['On disk', b(c.local)],
            ['Files inspected', fmt(c.files)],
            ['Folders', fmt(c.dirs)],
            ['Skipped', fmt(c.skipped)],
          ]}
        />
      )}
      {c && c.folders.length > 0 && (
        <div className="partialFolders">
          {c.folders.slice(0, 5).map((e) => (
            <div key={e.path} className="line">
              <OneLine>{e.path}</OneLine>
              <b>{b(e.local)}</b>
            </div>
          ))}
        </div>
      )}
      {job.rows.length > 0 && (
        <p>
          {job.rows.length} processed · {job.rows.filter((x) => x.ok).length} confirmed
        </p>
      )}
    </section>
  )
}

function MapView({
  data,
  review,
  rescan,
  adjusted,
  place,
  move,
  remove,
  forget,
}: {
  data: Snapshot
  review: () => void
  rescan: (paths: string[]) => void
  adjusted?: number
  place: MapPlace
  move: (p: MapPlace) => void
  remove: EntryAction
  forget: () => void
}) {
  const { path, mode, term, category, n } = place
  const filter = (category: string) => move({ ...place, category, n: 40 })
  const search = (term: string) => move({ ...place, term, n: 40 })
  const more = (n: number) => move({ ...place, n })
  const [menu, popup] = useState<MenuPoint>()
  const [clearing, askClear] = useState(false)
  const [selected, open] = useState<Entry>()
  const [help, details] = useState(false)
  const top = path ? data.folders.find((r) => r.path === path) : undefined
  const area = top?.local ?? data.local
  const children = useMemo(
    () =>
      [...data.folders, ...data.largest]
        .filter((e) => (path ? parent(e.path) === path : data.roots.includes(e.path)))
        .sort((a, b) => b.local - a.local),
    [data, path],
  )
  const enter = (p: string) => {
    move(placeAt(p))
  }
  function act(e: Entry) {
    if (e.folder) enter(e.path)
    else open(e)
  }
  function reveal(entry: Entry, anchor: HTMLElement, x?: number, y?: number) {
    const target = anchor.matches('button') ? anchor : anchor.querySelector('button') || anchor
    const box = target.getBoundingClientRect()
    popup({ entry, anchor: target, x: x ?? box.left, y: y ?? box.bottom + 3 })
  }
  const actions: MenuBindings = (entry) => ({
    onContextMenu: (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.clientX || e.clientY) reveal(entry, e.currentTarget, e.clientX, e.clientY)
      else reveal(entry, e.currentTarget)
    },
    onKeyDown: (e) => {
      if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
        e.preventDefault()
        reveal(entry, e.currentTarget)
      } else if (
        e.key === 'Delete' &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.shiftKey &&
        !e.repeat
      ) {
        e.preventDefault()
        remove(entry)
      }
    },
  })
  const trigger = (entry: Entry) => (
    <button
      className="quiet square actionTrigger"
      aria-label={'Actions for ' + base(entry.path)}
      aria-haspopup="menu"
      aria-expanded={menu?.entry.path === entry.path}
      title="More actions"
      onClick={(e) => reveal(entry, e.currentTarget)}
    >
      <I n="dots" size={19} />
    </button>
  )
  const list = (
    mode === 'Large files'
      ? data.largest
      : mode === 'Projects'
        ? data.folders.filter((x) => x.category === 'Project')
        : term
          ? data.folders
          : children.filter((e) => e.folder)
  ).filter(
    (e) => e.path !== path && under(e.path, path) && e.path.toLowerCase().includes(term.toLowerCase()),
  )
  const filtered = list.filter((e) => category === 'All types' || e.category === category)
  const ready = data.opportunities.filter((o) => o.eligible)
  const coverage = data.partial
    ? fmt(data.skipped) + ' skipped' + (data.unknown ? ' · ' + fmt(data.unknown) + ' uncertain' : '')
    : 'Scan details'
  const first = data.roots.includes(path)
  const parents = path
    ? data.folders
        .filter((e) => e.path !== path && under(path, e.path))
        .sort((a, b) => b.path.length - a.path.length)
    : []
  const max = filtered[0]?.local || 1
  return (
    <>
      <div className="line route">
        <div className="pair" {...(top ? actions(top) : {})}>
          {path && (!first || data.roots.length > 1) && (
            <button
              aria-label="Up one level"
              className="square"
              onClick={() => enter(parents[0]?.path || '')}
            >
              <I n="back" />
            </button>
          )}
          <div className="col">
            <b>
              {path
                ? base(path)
                : data.roots.length === 1
                  ? base(data.roots[0])
                  : data.roots.length + ' locations'}
            </b>
            <OneLine>{path || data.roots.join(' · ')}</OneLine>
          </div>
          {top && top.path.length > 3 && trigger(top)}
        </div>
        <button className={'quiet ' + (data.partial ? 'warn' : '')} onClick={() => details(true)}>
          <I n="info" size={15} />
          {coverage}
        </button>
      </div>
      {adjusted && (
        <div className="updatedMap">
          <I n="check" size={14} />
          Adjusted for your cleanup. Rescan to include changes made outside Tune.
        </div>
      )}
      <div className="card mapCard">
        <div className="line mapTitle">
          <div>
            <h2>
              {b(area)} <span>on disk</span>
            </h2>
            <small>
              {fmt(top?.files ?? data.files)} file entries · {fmt(top?.dirs ?? data.dirs)} folders ·{' '}
              {b(top?.logical ?? data.logical)} logical
            </small>
          </div>
          <button className="soft" onClick={review}>
            <I n="Clean up" />
            {ready.length ? 'Review ' + b(total(ready, (x) => x.estimate)) : 'Review cleanup'}
            <I n="arrow" size={14} />
          </button>
        </div>
        <Boxes key={path} entries={children} area={area} act={act} actions={actions} />
      </div>
      <div className="tableTools">
        <Switch
          items={['Folders', 'Projects', 'Large files']}
          value={mode}
          change={(mode) => move({ ...place, mode, category: 'All types', n: 40 })}
        />
        <div className="pair">
          {mode === 'Large files' && (
            <select aria-label="File category" value={category} onChange={(e) => filter(e.target.value)}>
              {['All types', ...Array.from(new Set(data.largest.map((x) => x.category)))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <Filter hint="Search paths" value={term} change={search} />
        </div>
      </div>
      <section className="table">
        <div className="tr th sizeRow">
          <span>Name</span>
          <span>On disk</span>
          <span>Logical</span>
          <span>Modified</span>
          <span />
        </div>
        {filtered.slice(0, n).map((e) => (
          <div key={e.path} className="tr sizeRow" {...actions(e)}>
            <button className="nameButton" onClick={() => act(e)}>
              <I n={e.folder ? 'folder' : 'file'} />
              <span className="col">
                <OneLine>{base(e.path)}</OneLine>
                {(term || mode !== 'Folders') && <OneLine>{parent(e.path)}</OneLine>}
              </span>
            </button>
            <div>
              <b>{b(e.local)}</b>
              <Meter value={(100 * e.local) / max} />
            </div>
            <span>{b(e.logical)}</span>
            <span>{e.changed ? day(e.changed) : '—'}</span>
            {trigger(e)}
          </div>
        ))}
        {!filtered.length && (
          <div className="empty small">
            <p>
              {term
                ? 'No matching paths in these results.'
                : 'No more ranked ' + mode.toLowerCase() + ' here.'}
            </p>
            {path && <button onClick={() => rescan([path])}>Scan this folder in detail</button>}
          </div>
        )}
        {filtered.length > n && (
          <button className="quiet" onClick={() => more(n + 60)}>
            Show more · {filtered.length - n} remaining
          </button>
        )}
      </section>
      <div className="footnote">
        Ranked results · The totals include smaller items.{' '}
        {data.omitted > 0 ? 'Narrow the scan for a deeper view.' : ''}{' '}
        <button className="text" onClick={() => details(true)}>
          How sizes work
        </button>
      </div>
      {menu && (
        <SelectionMenu
          menu={menu}
          dismiss={() => popup(undefined)}
          explore={act}
          inspect={open}
          remove={remove}
        />
      )}
      {selected && (
        <Cover title={base(selected.path)} close={() => open(undefined)}>
          <div className="dialogBody">
            <p className="path">{selected.path}</p>
            <Metrics
              items={[
                ['On disk', b(selected.local)],
                ['Logical', b(selected.logical)],
                ['Type', selected.category],
                ['Modified', day(selected.changed)],
              ]}
            />
            {selected.folder && (
              <p>
                {fmt(selected.files)} files · {fmt(selected.dirs)} directories · {fmt(selected.shared)}{' '}
                repeated links · {fmt(selected.skipped)} skipped
              </p>
            )}
            <Notice>
              {unavailable(selected) ||
                'You can move this item to the Recycle Bin after reviewing the exact path and risks.'}
            </Notice>
          </div>
          <div className="dialogFoot">
            {selected.folder && (
              <button className="primary" onClick={() => rescan([selected.path])}>
                Scan just this folder
              </button>
            )}
            {!unavailable(selected) && (
              <button
                className="trashChoice"
                onClick={() => {
                  open(undefined)
                  remove(selected)
                }}
              >
                <I n="bin" />
                Move to Recycle Bin…
              </button>
            )}
            <button onClick={() => open(undefined)}>Close</button>
          </div>
        </Cover>
      )}
      {help && (
        <Cover title="Scan details" close={() => details(false)}>
          <div className="dialogBody">
            <p className="path">{data.roots.join(' · ')}</p>
            <Metrics
              items={[
                ['File lengths', b(data.logical)],
                ['On disk', b(data.local)],
                ['Offline file lengths', b(data.cloud)],
                ['Repeated links', fmt(data.shared)],
              ]}
            />
            <p>
              Logical size adds each file’s length. On disk counts the allocation for each observed file
              ID once, including sparse and compressed storage. Shared bytes go to the first path found.
              NTFS bookkeeping and folder overhead are outside this total.
            </p>
            <p>
              The map groups smaller or unranked items. It retains up to 1,050 folders and 320 large
              files for browsing. Scanning a folder directly shows finer detail. A project has a
              recognised project or repository marker.
            </p>
            <h3>{data.partial ? 'Coverage and exclusions' : 'Coverage'}</h3>
            {!!(data.managedFolders || data.managedFiles) && (
              <p>
                {fmt(data.managedFiles)} files in cloud-managed locations use {b(data.managedLocal)}{' '}
                locally. Tune measures available metadata only. Changes here may also sync to other
                devices. Offline entries can hide additional files.
              </p>
            )}
            <p>
              {fmt(data.overlaps)} overlapping roots ignored · {fmt(data.redirected)} links or managed
              entries skipped · {fmt(data.offline)} offline entries · {fmt(data.denied)} unavailable ·{' '}
              {fmt(data.unknown)} uncertain allocations. Reported totals cover inspected locations only.
            </p>
            {data.exclusions.length > 0 && (
              <details>
                <summary>First {data.exclusions.length} exclusions</summary>
                {data.exclusions.map((x, i) => (
                  <p key={i} className="path">
                    {x}
                  </p>
                ))}
              </details>
            )}
            <p>
              The last map is saved on this PC. It contains paths, timestamps and sizes. It doesn’t store
              file contents. Tune rechecks each selection before moving it.
            </p>
            {clearing && (
              <Notice>
                Forget the map and its saved paths? Files on disk, scan summaries and cleanup receipts
                stay in place.
              </Notice>
            )}
          </div>
          <div className="dialogFoot">
            {clearing ? (
              <>
                <button onClick={() => askClear(false)}>Cancel</button>
                <button className="danger" onClick={forget}>
                  Forget map
                </button>
              </>
            ) : (
              <>
                <button onClick={() => askClear(true)}>Forget saved map…</button>
                <button className="primary" onClick={() => details(false)}>
                  Done
                </button>
              </>
            )}
          </div>
        </Cover>
      )}
    </>
  )
}

function Opportunities({
  data,
  selection,
  set,
  verify,
  maintain,
  remove,
}: {
  remove: EntryAction
  data: Snapshot
  maintain: (item: Opportunity) => void
  selection: string[]
  set: (v: string[]) => void
  verify: (items: Target[]) => void
}) {
  const [cache, previewCache] = useState<Opportunity>()
  const [confirmation, type] = useState('')
  const [view, change] = useState(
    data.opportunities.some((o) => o.eligible) ? 'Reviewable' : 'Protected',
  )
  const protectedSizes = new Map<string, number>()
  for (const item of data.opportunities)
    if (!item.eligible && !item.npm)
      protectedSizes.set(item.category, (protectedSizes.get(item.category) || 0) + item.local)
  const largest = [...protectedSizes.entries()]
    .filter(([, n]) => n >= 268435456)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const [category, filter] = useState('All categories')
  const [term, search] = useState('')
  const checks = data.opportunities.filter((o) => o.eligible)
  const npmCaches = data.opportunities.filter(
    (o) =>
      o.npm &&
      (category === 'All categories' || category === o.category) &&
      (!term || ('npm ' + o.path).toLowerCase().includes(term.toLowerCase())),
  )
  const [expanded, expand] = useState<string>()
  const picked = checks.filter((i) => selection.includes(i.path))
  const groups = new Map<string, Opportunity[]>()
  const source = data.opportunities.filter(
    (o) =>
      !o.npm &&
      (view === 'All' || o.eligible === (view === 'Reviewable')) &&
      (category === 'All categories' || o.category === category) &&
      [o.group, o.path, o.category].join(' ').toLowerCase().includes(term.toLowerCase()),
  )
  for (const item of source) {
    const key = (item.projectPath || item.group) + '|' + item.category
    groups.set(key, [...(groups.get(key) || []), item])
  }
  const ranked = Array.from(groups.entries()).sort(
    (a, b) => total(b[1], (x) => x.local) - total(a[1], (x) => x.local),
  )
  function toggle(items: Opportunity[]) {
    const keys = items.filter((o) => o.eligible).map((o) => o.path)
    set(
      keys.every((k) => selection.includes(k))
        ? selection.filter((k) => !keys.includes(k))
        : Array.from(new Set([...selection, ...keys])),
    )
  }
  return (
    <>
      <div className="opHeader">
        <div>
          <h2>
            {checks.length ? b(total(checks, (x) => x.estimate)) : 'No verified cleanup candidates'}
          </h2>
          <p>
            {checks.length
              ? 'Estimated across ' +
                checks.length +
                ' items. Verify your selection to check for changes and active use.'
              : 'Other large items are listed for inspection. You may want to keep them all.'}
          </p>
        </div>
        <I n="shield" size={35} />
      </div>
      {npmCaches.length > 0 && (
        <details className="cacheTools">
          <summary>
            <b>npm cache maintenance</b>{' '}
            <span>
              {npmCaches.length} {npmCaches.length === 1 ? 'location' : 'locations'} ·{' '}
              {b(total(npmCaches, (o) => o.local))} on disk
            </span>
          </summary>
          <p>Excluded from the estimate. npm checks its own cache offline.</p>
          <div className="cacheList">
            {npmCaches.map((o) => (
              <div className="line npmCheck" key={o.path}>
                <div className="col">
                  <b>npm cache · {b(o.local)} on disk</b>
                  <OneLine>{o.path}</OneLine>
                </div>
                <button
                  onClick={() => {
                    type('')
                    previewCache(o)
                  }}
                >
                  Review npm check <I n="right" size={15} />
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
      {cache && (
        <Cover title="Verify the npm cache" close={() => previewCache(undefined)}>
          <div className="dialogBody">
            <h3>{b(cache.local)} in this cache</h3>
            <div className="path">{cache.path}</div>
            <Notice warning>
              npm will check its index and permanently discard corrupt or unreferenced entries. This does
              not use the Recycle Bin.
            </Notice>
            <p>
              Finish any installs first. Tune rechecks the folder, then runs{' '}
              <code>npm cache verify</code> offline with no project scripts. Valid packages stay. Some
              packages may need to download again later.
            </p>
            <label className="confirmDelete">
              Type VERIFY to continue
              <input
                aria-label="Confirm npm verification"
                autoComplete="off"
                value={confirmation}
                onChange={(e) => type(e.target.value)}
              />
            </label>
          </div>
          <div className="dialogFoot">
            <button onClick={() => previewCache(undefined)}>Cancel</button>
            <button
              className="primary"
              disabled={confirmation !== 'VERIFY'}
              onClick={() => {
                previewCache(undefined)
                maintain(cache)
              }}
            >
              Verify with npm
            </button>
          </div>
        </Cover>
      )}
      {largest.length > 0 && view === 'Reviewable' && category === 'All categories' && !term && (
        <div className="inspect">
          <div className="pair">
            <I n="lock" size={14} />
            <b>Large items to inspect</b> <small>Protected · excluded from the estimate</small>
          </div>
          <div className="byType">
            {largest.map(([label, local]) => (
              <button
                key={label}
                onClick={() => {
                  change('Protected')
                  filter(label)
                  expand(undefined)
                }}
              >
                <span className="col">
                  <OneLine>{label}</OneLine>
                  <b>{b(local)}</b>
                </span>
                <I n="right" size={15} />
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="tableTools">
        <Switch
          items={['Reviewable', 'Protected', 'All']}
          value={view}
          change={(s) => {
            change(s)
            filter('All categories')
            expand(undefined)
          }}
        />
        <div className="pair">
          <select
            value={category}
            onChange={(e) => filter(e.target.value)}
            aria-label="Candidate category"
          >
            {[
              'All categories',
              ...Array.from(
                new Set(
                  data.opportunities
                    .filter((o) => view === 'All' || o.eligible === (view === 'Reviewable'))
                    .map((x) => x.category),
                ),
              ),
            ].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <Filter hint="Search candidates" value={term} change={search} />
        </div>
      </div>
      <div className="table groups">
        {ranked.map(([id, rows]) => {
          const available = rows.filter((x) => x.eligible)
          const all = available.length > 0 && available.every((x) => selection.includes(x.path))
          return (
            <div key={id} className="group">
              <div className="opRow">
                {available.length ? (
                  <input
                    aria-label={'Select ' + rows[0].group + ' ' + rows[0].category}
                    type="checkbox"
                    checked={all}
                    onChange={() => toggle(rows)}
                  />
                ) : (
                  <I n="lock" size={16} />
                )}
                <button
                  className="opTitle"
                  aria-expanded={expanded === id}
                  onClick={() => expand(expanded === id ? undefined : id)}
                >
                  <span className="col">
                    <OneLine>{rows[0].group + ' · ' + rows[0].category}</OneLine>
                    <OneLine>
                      {rows.length > 1
                        ? rows.length + ' items · ' + available.length + ' reviewable'
                        : rows[0].path}
                    </OneLine>
                  </span>
                  <Tag color={available.length ? 'gold' : ''}>
                    {available.length ? 'Check first' : 'Keep'}
                  </Tag>
                  <b>{b(total(rows, (x) => (x.eligible ? x.estimate : x.local)))}</b>
                  <I n={expanded === id ? 'down' : 'right'} />
                </button>
              </div>
              {expanded === id &&
                rows.map((o) => (
                  <div className="opDetail" key={o.path}>
                    <div className="pair">
                      {o.eligible && (
                        <input
                          type="checkbox"
                          aria-label={'Select ' + o.path}
                          checked={selection.includes(o.path)}
                          onChange={() => toggle([o])}
                        />
                      )}
                      <b className="path">{o.path}</b>
                    </div>
                    <p>
                      {o.reason} {o.action}
                    </p>
                    <dl>
                      {[
                        ['On disk', b(o.local) + ' · ' + fmt(o.files) + ' files'],
                        ['Last change', when(o.changed)],
                        ['Evidence', o.evidence],
                        ['Recovery', o.rebuild],
                        ['Activity', o.activity],
                        [
                          'Risk',
                          o.risk +
                            ' · ' +
                            (o.eligible ? 'Verification required' : 'Excluded from suggested cleanup'),
                        ],
                        ['Potential', o.eligible ? b(o.estimate) : 'Not counted'],
                      ].map(([label, v]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    {!unavailable(o) && (
                      <button className="trashChoice" onClick={() => remove(o)}>
                        <I n="bin" />
                        Move this item to Recycle Bin…
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )
        })}
        {!ranked.length && !npmCaches.length && (
          <div className="empty small">
            <p>No matching candidates.</p>
            <button
              className="text"
              onClick={() => {
                change('All')
                filter('All categories')
                search('')
              }}
            >
              Show all measured groups
            </button>
          </div>
        )}
      </div>
      <p className="footnote">
        Open a row to review it or move a specific item yourself. Protected items stay out of automatic
        suggestions. Verification can read both copies of a duplicate.
      </p>
      <div className="actionBar">
        <div>
          <b>
            {picked.length} selected · {b(total(picked, (x) => x.estimate))} potential
          </b>
          <small>
            {picked.length > 40
              ? 'Choose up to 40 items for one review.'
              : 'No changes during verification.'}
          </small>
        </div>
        {picked.length > 0 && (
          <button className="quiet" onClick={() => set([])}>
            Clear
          </button>
        )}
        <button
          className="primary"
          disabled={!picked.length || picked.length > 40}
          onClick={() => verify(picked.map(slim))}
        >
          Verify selection
          <I n="arrow" size={15} />
        </button>
      </div>
    </>
  )
}

type ItemDetails = (row: ItemResult) => React.ReactNode
function Review({
  itemDetails,
  result,
  dismiss,
  commit,
}: {
  itemDetails: ItemDetails
  result: Receipt
  dismiss: () => void
  commit: (permanent: boolean) => void
}) {
  const [permanent, set] = useState(false)
  const [word, type] = useState('')
  const good = result.rows.filter((x) => x.ok)
  const recycleOnly = good.some((x) => x.recycleOnly)
  const count = result.rows.length - good.length
  return (
    <Cover title="Review cleanup" close={dismiss}>
      <div className="dialogBody">
        <Metrics
          items={[
            ['Verified', fmt(good.length)],
            ['Excluded', fmt(count)],
            ['Selected', b(total(result.rows, (x) => x.local))],
            ['Eligible', b(total(good, (x) => x.local))],
          ]}
        />
        <Notice warning={permanent}>
          {permanent
            ? 'Permanent deletion cannot be undone. Windows will recheck these exact items first.'
            : 'The Recycle Bin keeps the data on this drive. Free space can stay unchanged until you empty it separately in Windows.'}
        </Notice>
        <div>
          {result.rows.map((x) => (
            <div key={x.path} className="receiptRow">
              <div className="line">
                <Tag color={x.ok ? 'green' : 'gold'}>{x.ok ? 'Verified' : 'Excluded'}</Tag>
                <b>{b(x.local)}</b>
              </div>
              <strong className="path">{x.path}</strong>
              {itemDetails(x)}
            </div>
          ))}
        </div>
        {!!good.length && (
          <>
            <p>
              Only proceed if these projects are idle and you have kept the source and any unique work.
              Verification cannot detect every dependency or unsaved edit.
            </p>
            {recycleOnly ? (
              <p>
                Recycle only. Shared compiler metadata will remain available through its other links and
                is excluded from the estimate.
              </p>
            ) : (
              <label className="pair">
                <input
                  type="checkbox"
                  checked={permanent}
                  onChange={(e) => {
                    set(e.target.checked)
                    type('')
                  }}
                />
                Permanently delete verified items instead
              </label>
            )}
            {permanent && (
              <label className="confirmDelete">
                Type DELETE to confirm irreversible removal
                <input
                  aria-label="Confirm permanent deletion"
                  value={word}
                  autoComplete="off"
                  onChange={(e) => type(e.target.value)}
                />
              </label>
            )}
          </>
        )}
      </div>
      <div className="dialogFoot">
        <button onClick={dismiss}>{good.length ? 'Cancel' : 'Close'}</button>
        {!!good.length && (
          <button
            className={permanent ? 'danger' : 'primary'}
            disabled={permanent && word !== 'DELETE'}
            onClick={() => commit(permanent)}
          >
            <I n="bin" />
            {permanent ? 'Delete permanently' : 'Move to Recycle Bin'}
          </button>
        )}
      </div>
    </Cover>
  )
}
// The same file can be restored and recycled again. Match the Windows
// receipt for this move. Older history entries only recorded a file key.
const restoreId = (row: ItemResult) => (row.token ? row.key + '/' + row.token : row.key)
function ReceiptView({
  itemDetails,
  log,
  restore,
  rescan,
  restored,
}: {
  itemDetails: ItemDetails
  log: Log
  restore: (rows: ItemResult[]) => void
  rescan: (roots: string[]) => void
  restored: Set<string>
}) {
  const r = log.receipt!
  const ok = r.rows.filter((x) => x.ok)
  const hasRestored = (x: ItemResult) => restored.has(restoreId(x)) || restored.has(x.key)
  const can = ok.filter((x) => r.action === 'recycle' && x.token && x.key && !hasRestored(x))
  return (
    <div className="receipt">
      <Metrics
        items={[
          [r.action === 'npm-verify' ? 'Cache size' : 'Selected', b(log.size)],
          r.action === 'npm-verify'
            ? ['Discarded by npm', ok[0]?.collected ? b(ok[0].collected) : 'Not reported']
            : ['Confirmed', b(total(ok, (x) => x.local))],
          ['Processed', ok.length + ' / ' + log.items],
          ['Unconfirmed', log.items - ok.length],
        ]}
      />
      {r.stopped && (
        <Notice warning>
          Stopped before the full batch was confirmed. Windows may have finished the current item. Rescan
          before trying again.
        </Notice>
      )}
      {r.drives.map((d) => (
        <div className="delta" key={d.drive}>
          <b>{d.drive} free space</b>
          <span>
            {b(d.before)} <I n="arrow" size={14} /> {b(d.after)}
          </span>
          <strong>{change(d)}</strong>
        </div>
      ))}
      <small>
        Drive readings include other activity on the PC. Items in the Recycle Bin usually still take up
        space.
      </small>
      {r.rows.map((x) => (
        <div className="receiptRow" key={x.path}>
          <div className="line">
            <Tag color={x.ok ? 'green' : 'gold'}>
              {r.action === 'recycle' && hasRestored(x) ? 'Restored' : x.state}
            </Tag>
            <b>{b(x.local)}</b>
          </div>
          <b className="path">{x.path}</b>
          {r.action === 'recycle' || r.action === 'permanent' ? itemDetails(x) : <p>{x.detail}</p>}
          {can.includes(x) && can.length > 1 && (
            <button className="text" onClick={() => restore([x])}>
              Restore this item
            </button>
          )}
        </div>
      ))}
      <div className="actions">
        {!!can.length && (
          <button onClick={() => restore(can)}>
            <I n="History" />
            {can.length === 1 ? 'Restore from Recycle Bin' : 'Restore ' + can.length + ' items'}
          </button>
        )}
        {!!log.roots.length && (
          <button className="primary" onClick={() => rescan(log.roots)}>
            <I n="refresh" size={15} />
            Rescan locations
          </button>
        )}
      </div>
    </div>
  )
}
function Timeline({
  itemDetails,
  logs,
  readings,
  restore,
  rescan,
}: {
  itemDetails: ItemDetails
  logs: Log[]
  readings: Reading[]
  restore: (rows: ItemResult[]) => void
  rescan: (roots: string[]) => void
}) {
  const [expanded, show] = useState(logs[0]?.receipt ? logs[0].at : 0)
  const restored = new Set(
    logs.flatMap((x) =>
      x.at > expanded && x.op === 'restore'
        ? x.receipt?.rows.filter((v) => v.ok).map(restoreId) || []
        : [],
    ),
  )
  return (
    <>
      <h3>Scans &amp; cleanup</h3>
      <div className="table ledger">
        {!logs.length && (
          <p className="empty small">Completed scans and cleanup receipts will appear here.</p>
        )}
        {logs.map((x) => (
          <div key={x.at}>
            <button
              className="historyLine"
              onClick={() => show(expanded === x.at ? 0 : x.at)}
              aria-expanded={expanded === x.at}
            >
              <span className="glyph">
                <I n={x.op === 'scan' ? 'scan' : x.op === 'restore' ? 'History' : 'bin'} />
              </span>
              <span className="col">
                <OneLine>{x.label}</OneLine>
                <small>
                  {when(x.at)} · {duration(x.elapsed)} · {fmt(x.items)}{' '}
                  {x.op === 'scan' ? 'files' : 'selected'}
                </small>
              </span>
              <span>{b(x.size)}</span>
              <I n={expanded === x.at ? 'down' : 'right'} />
            </button>
            {expanded === x.at &&
              (x.receipt ? (
                <ReceiptView
                  itemDetails={itemDetails}
                  log={x}
                  restore={restore}
                  rescan={rescan}
                  restored={restored}
                />
              ) : (
                <div className="receipt">
                  <p className="path">{x.roots.join(' · ')}</p>
                  <p>
                    {b(x.logical)} logical · {b(x.size)} allocated · {fmt(x.skipped || 0)} excluded or
                    uncertain
                  </p>
                  <div className="actions">
                    <button onClick={() => rescan(x.roots)}>Run again</button>
                  </div>
                </div>
              ))}
          </div>
        ))}
      </div>
      <p className="footnote">
        Recent summaries and recovery receipts stay in this app on your PC. Windows can expire recycled
        items independently.
      </p>
      <h3>Checkups</h3>
      <div className="table">
        <div className="tr reading th">
          <span>Checked</span>
          <span>CPU</span>
          <span>Memory</span>
          <span>Uptime</span>
        </div>
        {readings.length ? (
          readings.map((r, i) => (
            <div key={i} className="tr reading">
              <span>{when(r.at)}</span>
              <span>{r.loadPercent == null ? '—' : Math.round(r.loadPercent) + '%'}</span>
              <span>{Math.round(100 * (1 - r.freeMB / r.totalMB))}%</span>
              <span>{Math.floor(r.uptimeHours)} h</span>
            </div>
          ))
        ) : (
          <p className="empty small">Run a performance check to track CPU and memory.</p>
        )}
      </div>
    </>
  )
}
function Trend({ values }: { values: number[] }) {
  return (
    <svg viewBox="0 0 210 45" className="trend" preserveAspectRatio="none" aria-hidden="true">
      {[10, 22, 34].map((y) => (
        <path key={y} d={'M0 ' + y + 'h210'} stroke="currentColor" opacity=".14" strokeDasharray="3 4" />
      ))}
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        points={values
          .map((n, i) =>
            [207 - ((values.length - 1 - i) * 200) / Math.max(7, values.length - 1), 42 - n * 0.37].join(
              ',',
            ),
          )
          .join(' ')}
      />
      <circle cx="207" cy={42 - values[values.length - 1] * 0.37} r="3" fill="currentColor" />
    </svg>
  )
}
function PerformanceView({
  health: h,
  readings,
  settings,
}: {
  health: Health
  readings: Reading[]
  settings: (p: string) => void
}) {
  const [order, sort] = useState('Memory')
  const r = h.reading,
    pressure = Math.round((1 - r.freeMB / r.totalMB) * 100)
  const cpu = readings
    .filter((x) => x.loadPercent != null)
    .slice(0, 30)
    .reverse()
    .map((v) => v.loadPercent || 0)
  const memory = readings
    .slice(0, 30)
    .reverse()
    .map((v) => (1 - v.freeMB / v.totalMB) * 100)
  const list = h.processes
    .slice()
    .sort((a, b) => (order === 'Memory' ? b.memory - a.memory : (b.cpu ?? -1) - (a.cpu ?? -1)))
  return (
    <>
      <div className="pair cards">
        <div className="card">
          <small>CPU load · {h.reading.cores} logical cores</small>
          <h2>{r.loadPercent == null ? 'Unavailable' : Math.round(r.loadPercent) + '%'}</h2>
          {!!cpu.length && <Trend values={cpu} />}
          <p>{h.processor}</p>
        </div>
        <div className="card">
          <small>Physical memory in use</small>
          <h2>{pressure}%</h2>
          {!!memory.length && <Trend values={memory} />}
          <p>
            {b(r.freeMB * 1048576)} available of {b(r.totalMB * 1048576)}
          </p>
        </div>
      </div>
      <p className="footnote">
        Each point is a checkup, up to 30.{' '}
        {pressure > 85
          ? 'Memory is tight. Save work before closing unneeded apps.'
          : (r.loadPercent || 0) > 80
            ? 'CPU load was high. Check again before acting on a short spike.'
            : 'Repeat the check under a comparable workload to spot a trend.'}
      </p>
      <div className="card healthOS">
        <div className="line">
          <b>
            {h.os} · build {h.build}
          </b>
          <button onClick={() => settings('update')}>
            Windows Update
            <I n="open" size={14} />
          </button>
        </div>
        <p>
          {h.architecture} · {r.uptimeHours} hours since boot
          {h.restart === true
            ? ' · Restart required'
            : h.restart === false
              ? ' · No update restart pending'
              : ''}
        </p>
        <p>
          {h.update
            ? 'Latest update record · ' +
              day(h.update.at) +
              ' · ' +
              (['Unknown', 'Running', 'Succeeded', 'With errors', 'Failed', 'Aborted'][
                h.update.result
              ] || 'Unknown') +
              ' · ' +
              h.update.title
            : 'Local update history unavailable.'}
        </p>
      </div>
      <div className="tableTools">
        <h3>Processes · {fmt(h.observed)} sampled</h3>
        <Switch items={['Memory', 'CPU']} value={order} change={sort} />
      </div>
      <div className="table">
        <div className="tr process th">
          <span>Process</span>
          <span>PID</span>
          <span>CPU</span>
          <span>Working set</span>
        </div>
        {list.map((p) => (
          <div key={p.id} className="tr process">
            <OneLine>{p.name}</OneLine>
            <span>{p.id}</span>
            <span>{p.cpu == null ? '—' : p.cpu + '%'}</span>
            <span>{b(p.memory)}</span>
          </div>
        ))}
      </div>
      <p className="footnote">
        Largest working sets and busiest CPU samples. Shared pages can be counted in several processes.
      </p>
    </>
  )
}
function NetworkView({ net, settings }: { net: Network; settings: (p: string) => void }) {
  const wifi = net.adapters.find((a) => a.wireless && a.status === 'Up')
  const up = net.adapters.filter((a) => a.status === 'Up')
  const online = net.adapters.some((a) => [a.ipv4, a.ipv6].includes('Internet'))
  return (
    <>
      <div className="card net">
        <div className="line">
          <div>
            <small>
              {wifi ? 'Wi-Fi' : 'Network'} · {when(net.at)}
            </small>
            <h2>
              {net.ssid ||
                wifi?.connection ||
                up[0]?.connection ||
                (up.length ? 'Adapter connected' : 'No active physical adapter')}
            </h2>
          </div>
          <I n="Network" size={46} />
        </div>
        <Metrics
          items={[
            ['Signal', net.signal == null ? 'Unavailable' : net.signal + '%'],
            ['Link speed', wifi?.rate || up[0]?.rate || '—'],
            ['Windows status', online ? 'Internet' : up.length ? 'Local or unknown' : 'Offline'],
          ]}
        />
        {net.signal != null && <Meter value={net.signal} />}
        <p>
          {!up.length
            ? 'Check Airplane mode and your adapter in Windows.'
            : !online
              ? 'Windows has not confirmed internet access. Check the router and any sign-in page.'
              : net.signal != null && net.signal < 45
                ? 'Weak signal. Try moving closer to the access point.'
                : wifi && net.signal == null
                  ? 'Windows did not report signal strength. Check Wi-Fi access in Windows.'
                  : 'The link speed is negotiated with your adapter. It does not measure internet throughput.'}
        </p>
      </div>
      <h3>Physical adapters</h3>
      <div className="table">
        {net.adapters.map((a) => (
          <div className="inventory" key={a.name}>
            <div>
              <b>{a.name}</b>
              <p>{a.device}</p>
              <small>
                IPv4 · {a.ipv4 || 'Unknown'}　 IPv6 · {a.ipv6 || 'Unknown'}
              </small>
            </div>
            <Tag color={a.status === 'Up' ? 'green' : ''}>{a.status}</Tag>
          </div>
        ))}
      </div>
      <div className="tableTools">
        <p>Uses local Windows reports. No remote speed test.</p>
        <button onClick={() => settings('network')}>
          Network settings
          <I n="open" size={14} />
        </button>
      </div>
    </>
  )
}
function SoftwareView({ data, settings }: { data: Software; settings: (p: string) => void }) {
  const [term, search] = useState('')
  const [order, sort] = useState('Size')
  const rows = data.apps
    .filter((x) => (x.name + ' ' + x.publisher).toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) =>
      order === 'Size'
        ? (b.size || 0) - (a.size || 0)
        : order === 'Oldest'
          ? (a.installed || '99999999').localeCompare(b.installed || '99999999')
          : a.name.localeCompare(b.name),
    )
  return (
    <>
      <Notice>
        {fmt(data.apps.length)} desktop entries{data.limited ? ' (limited)' : ''}.{' '}
        {data.apps.filter((x) => x.size).length} report an estimated size. An old install date can
        suggest what to review. It does not tell you when the app was last used.
      </Notice>
      <div className="tableTools">
        <Switch value={order} change={sort} items={['Size', 'Oldest', 'Name']} />
        <Filter hint="Search software" value={term} change={search} />
      </div>
      <div className="table">
        <div className="tr prog th">
          <span>Program &amp; publisher</span>
          <span>Installed</span>
          <span>Estimate</span>
          <span />
        </div>
        {rows.map((x, i) => (
          <div className="tr prog" key={i}>
            <div className="col">
              <OneLine>{x.name}</OneLine>
              <OneLine>{[x.publisher, x.version, x.scope].filter(Boolean).join(' · ')}</OneLine>
            </div>
            <span>{x.installed ? x.installed.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : '—'}</span>
            <b>{b(x.size)}</b>
            <button
              className="quiet"
              title="Find the app in Windows to uninstall"
              onClick={() => settings('apps')}
            >
              Manage
              <I n="open" size={13} />
            </button>
          </div>
        ))}
        {!rows.length && <p className="empty small">No matching programs</p>}
      </div>
      <p className="footnote">
        Manage opens Installed apps in Windows. Choose the exact program there to uninstall it. This list
        excludes hidden components and can omit Store apps.
      </p>
    </>
  )
}
function StartupView({
  data,
  settings,
  move,
}: {
  data: Startup
  settings: (p: string) => void
  move: (item: Shortcut) => void
}) {
  return (
    <>
      <Notice>
        Pause only personal shortcuts you recognise. Tune keeps them in a separate folder so you can
        restore them. Use Windows for registry or shared entries.
      </Notice>
      <div className="tableTools">
        <h3>{data.entries.length} startup entries</h3>
        <button onClick={() => settings('startup')}>
          Startup apps
          <I n="open" size={15} />
        </button>
      </div>
      <div className="table">
        {data.entries.map((x, i) => (
          <div className="inventory" key={i}>
            <div className="col">
              <OneLine>{x.name}</OneLine>
              <OneLine>{x.scope + ' · ' + x.location}</OneLine>
            </div>
            {x.mode ? (
              <button onClick={() => move(x)}>
                {x.mode === 'restore' ? 'Restore' : 'Pause shortcut'}
              </button>
            ) : (
              <button className="quiet" onClick={() => settings('startup')}>
                Manage
                <I n="open" size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="footnote">
        An entry can be disabled elsewhere. Check Windows for its current startup impact. Leave security,
        accessibility and management tools enabled.
      </p>
    </>
  )
}

const descriptions: Record<string, string> = {
  Performance:
    'Sample CPU, memory, uptime, active processes and the latest local Windows Update record.',
  Network:
    'Read the active connection, adapter status and Wi-Fi signal where available. No passwords or external speed test.',
  Startup: 'Inspect sign-in entries and pause or restore your own startup shortcuts.',
  Applications: 'Find large desktop applications and open Windows to manage or uninstall them.',
}
const actions: Record<string, string> = {
  Performance: 'Run checkup',
  Network: 'Check network',
  Startup: 'Inspect startup',
  Applications: 'List applications',
}
function App() {
  const [page, go] = useState<Page>('Storage')
  const [volumes, found] = useState<Volumes>()
  const [roots, setRoots] = useState<string[]>([])
  const [book, setBook] = useState<MapBook>()
  const scan = useMemo(() => (book ? visibleMap(book) : undefined), [book])
  const [place, position] = useState<MapPlace>(() => placeAt(''))
  const [loadingMap, waiting] = useState(true)
  const [cacheState, cache] = useState<'ready' | 'saving' | 'failed'>('ready')
  const writes = useRef<Promise<void>>(Promise.resolve())
  const [manual, chooseItem] = useState<ManualReview>()
  const [undo, setUndo] = useState<ItemResult>()
  const remove = (entry: Entry) => chooseItem({ entry })
  const [lostMap, lost] = useState(false)
  const persist = (next: MapBook | undefined) => {
    setBook(next)
    cache('saving')
    const request = writes.current.then(() => saveMap(next))
    writes.current = request.catch(() => {})
    const pending = writes.current
    request.then(
      () => {
        if (writes.current === pending) {
          cache('ready')
          lost(false)
        }
      },
      () => {
        if (writes.current === pending) cache('failed')
      },
    )
  }
  function forget() {
    persist(undefined)
    setRoots([])
    select([])
    position(placeAt(''))
    setUndo(undefined)
    edit(false)
    stopped(undefined)
    say('Map cleared. Files and History are unchanged.')
  }
  function move(p: MapPlace) {
    position(p)
    if (scan && (p.path !== place.path || p.mode !== place.mode)) {
      void lab.data.set(mapKey + '-place', { at: scan.at, path: p.path, mode: p.mode }).catch(() => {})
    }
  }
  const [editing, edit] = useState(false)
  const [selection, select] = useState<string[]>([])
  const [job, busy] = useState<Progress>()
  const [partial, stopped] = useState<Progress>()
  const [problem, warn] = useState('')
  const [hint, say] = useState('')
  const [review, check] = useState<{ result: Receipt; targets: Target[] }>()
  const [logs, remember] = useState<Log[]>([])
  const [readings, read] = useState<Reading[]>([])
  const [health, observe] = useState<Health>()
  const [network, setNet] = useState<Network>()
  const [apps, setApps] = useState<Software>()
  const [startup, setStartup] = useState<Startup>()
  const [historyReady, loaded] = useState(false)
  const active = useRef<AbortController | null>(null)
  const main = useRef<HTMLElement>(null)
  const key = lab.env.preview ? 'pc-preview-history-v1' : 'pc-history-v1'
  const journal = lab.env.preview ? 'tune-preview-operations' : 'tune-operations'
  useEffect(() => {
    let mounted = true
    void Promise.all([
      restoreMap(),
      lab.data.get<{ at: number; path: string; mode: string }>(mapKey + '-place').catch(() => null),
    ])
      .then(([saved, last]) => {
        if (!mounted || !saved) return
        const data = visibleMap(saved)
        setBook(saved)
        setRoots(data.roots)
        found(saved.volumes)
        const valid =
          last?.at === data.at &&
          (data.folders.some((x) => x.path === last.path) || (!last.path && data.roots.length > 1))
        const fresh = placeAt(valid && last ? last.path : data.roots.length === 1 ? data.roots[0] : '')
        if (valid && last && ['Folders', 'Projects', 'Large files'].includes(last.mode))
          fresh.mode = last.mode
        position(fresh)
      })
      .catch(() => {
        if (mounted) lost(true)
      })
      .finally(() => {
        if (mounted) waiting(false)
      })
    Promise.all([lab.data.get<Reading[]>(key), lab.data.get<Log[]>(journal)])
      .then(([old, history]) => {
        if (!mounted) return
        if (Array.isArray(old)) read(old)
        if (Array.isArray(history)) remember(history)
        loaded(true)
      })
      .catch(() => {
        if (mounted) warn('History could not be opened. Existing entries have been left untouched.')
      })
    return () => {
      mounted = false
      active.current?.abort()
    }
  }, [])
  useEffect(() => {
    main.current?.scrollTo(0, 0)
  }, [page, editing, scan?.at, !!job])
  function navigate(p: Page) {
    go(p)
    warn('')
    say('')
    setUndo(undefined)
    main.current?.scrollTo(0, 0)
  }
  function record(event: Log) {
    const next = [event, ...logs].slice(0, 50)
    while (next.length > 1 && JSON.stringify(next).length > 600000) next.pop()
    remember(next)
    if (historyReady)
      void lab.data
        .set(journal, next)
        .catch(() => warn('The result is visible, but the history entry could not be saved.'))
  }
  function error(e: unknown) {
    const fault = e as LabError
    return fault.code === 'DENIED'
      ? fault.message?.includes('PC Access is off')
        ? fault.message
        : 'PC Access was declined. Choose the action again to review it.'
      : fault.code === 'POLICY'
        ? 'Your profile or Windows policy does not allow this operation.'
        : fault.code === 'CANCELLED'
          ? 'Operation stopped.'
          : fault.message || 'Windows did not return a result.'
  }
  async function run<T>(
    op: string,
    args: Record<string, unknown>,
    apply: (data: T) => void,
    interrupted?: (job: Progress) => void,
  ) {
    if (active.current) return
    const c = (active.current = new AbortController())
    warn('')
    say('')
    stopped(undefined)
    setUndo(undefined)
    const start = Date.now()
    let work: Progress = { op, start, message: 'Waiting for Windows approval…', rows: [], drives: [] }
    busy(work)
    try {
      const out = await lab.pc.execute(op, args, {
        signal: c.signal,
        onProgress: (f) => {
          if (c.signal.aborted || active.current !== c) return
          if (f.type === 'started') {
            work = { ...work, message: 'Starting Windows…' }
            busy(work)
          }
          if (f.type !== 'progress') return
          const data = f.data as { row?: ItemResult; drives?: Free[]; files?: number } | null
          work = {
            ...work,
            percent: f.percent,
            message: f.text || labels[op],
            counts: op === 'scan' && data?.files != null ? (f.data as Counting) : work.counts,
            rows: data?.row ? [...work.rows, data.row] : work.rows,
            drives: data?.drives || work.drives,
          }
          busy(work)
        },
      })
      if (out.simulated) {
        say(
          'Studio simulation. Enable real tests for this preview to request Windows access. No files have been touched.',
        )
        return
      }
      if (out.exitCode !== 0 || !out.data)
        throw Error(
          out.stderr.trim().split('\n')[0]?.slice(0, 230) ||
            'Windows did not complete this check. Review PC Access or try a narrower selection.',
        )
      apply(out.data as T)
    } catch (e) {
      if (op === 'scan' && work.counts) {
        stopped(work)
        edit(true)
      }
      if (work.rows.length || work.drives.length) interrupted?.(work)
      if (c.signal.aborted || (e as LabError).code === 'CANCELLED') {
        if (!work.counts && !work.rows.length && !work.drives.length) say('Operation stopped.')
      } else warn(error(e))
    } finally {
      active.current = null
      busy(undefined)
    }
  }
  function discover() {
    void run<Volumes>('volumes', {}, (v) => {
      found(v)
      edit(true)
    })
  }
  async function pick() {
    if (active.current) return
    try {
      warn('')
      say('')
      const path = await lab.pc.pickFolder()
      if (path) {
        setRoots((a) => Array.from(new Set([...a, path])))
        edit(true)
      } else if (lab.env.preview)
        say('Use an installed copy or enable real preview tests to choose a Windows folder.')
    } catch (e) {
      warn(error(e))
    }
  }
  function measure(paths: string[]) {
    navigate('Storage')
    setRoots(paths)
    void run<Snapshot>('scan', { paths }, (v) => {
      if (!v.dirs && v.skipped) {
        setRoots(scan?.roots || paths)
        warn(
          'Windows could not read the selected folders. ' +
            (scan ? 'Your previous map is unchanged.' : 'Choose an available folder.'),
        )
        return
      }
      persist({ snapshot: v, removed: [], volumes })
      position(placeAt(v.roots.length === 1 ? v.roots[0] : ''))
      setRoots(v.roots)
      setUndo(undefined)
      edit(false)
      select([])
      const label = v.roots.length === 1 ? base(v.roots[0]) : v.roots.length + ' locations'
      record({
        at: v.at,
        op: 'scan',
        label,
        roots: v.roots,
        size: v.local,
        items: v.files,
        elapsed: v.elapsed,
        logical: v.logical,
        skipped: v.skipped + v.unknown,
      })
    })
  }
  function verify(items: Target[]) {
    void run<Receipt>('review', { items }, (result) => check({ result, targets: items }))
  }
  // Offer a new, individual review only for an item still represented in
  // this map. A history row by itself is never authority to move a path.
  function itemDetails(row: ItemResult) {
    if (row.ok || row.state !== 'Kept' || !scan) return <p>{row.detail}</p>
    const entry = [...scan.opportunities, ...scan.folders, ...scan.largest].find(
      (e) => e.path === row.path,
    )
    if (!entry || unavailable(entry)) return <p>{row.detail}</p>
    return (
      <>
        <p>{row.detail.replace(/ Scan again\.$/, '')}</p>
        <button
          className="text"
          onClick={() => {
            check(undefined)
            chooseItem({ entry, kept: true })
          }}
        >
          <I n="info" size={15} />
          Review this item…
        </button>
      </>
    )
  }

  function recycleItem(entry: Entry) {
    if (unavailable(entry) || !scan || !scan.roots.some((root) => under(entry.path, root))) return
    chooseItem(undefined)
    perform(
      'recycle',
      [{ path: entry.path, local: entry.local, key: entry.key!, token: '' }],
      scan.roots,
      entry,
    )
  }

  function perform(
    op: 'recycle' | 'permanent' | 'restore' | 'npm-verify',
    items: (Target | Pick<ItemResult, 'key' | 'token' | 'path' | 'local'>)[],
    scope = scan?.roots || [],
    manualItem?: Entry,
  ) {
    if (!items.length) return
    const start = Date.now()
    check(undefined)
    function finish(r: Receipt) {
      const row = r.rows[0]
      if (
        manualItem &&
        !r.stopped &&
        row?.state === 'Changed' &&
        r.changed &&
        r.changed.path === manualItem.path
      ) {
        chooseItem({ entry: r.changed, changed: true })
        return
      }
      if (r.action === 'restore')
        r.rows.forEach((x) => {
          const original = items.find((i) => i.path === x.path)
          if (original && 'key' in original) {
            x.key = original.key
            x.token = original.token
          }
        })
      const done = r.rows.filter((i) => i.ok).length
      record({
        op,
        at: Date.now(),
        label:
          (r.stopped ? 'Stopped · ' : '') +
          {
            recycle: 'Recycled',
            permanent: 'Permanently deleted',
            restore: 'Restored',
            'npm-verify': 'npm caches verified',
          }[op] +
          ' ' +
          done +
          ' of ' +
          items.length,
        receipt: r,
        items: items.length,
        roots: scope,
        elapsed: Date.now() - start,
        size: total(items, (x) => x.local),
      })
      if (book && op !== 'npm-verify' && (done || r.rows.some((x) => x.state === 'Check Recycle Bin'))) {
        const next = reconcileMap(book, r)
        persist(next)
        if (next.removed.some((x) => under(place.path, x.path))) {
          const visible = visibleMap(next)
          const ancestor = visible.folders
            .filter((x) => under(place.path, x.path))
            .sort((a, b) => b.path.length - a.path.length)[0]
          position(placeAt(ancestor?.path || ''))
        }
      }
      select([])
      setUndo(undefined)
      if (manualItem && !r.stopped && row?.ok) {
        setUndo(row)
        say(base(row.path) + ' moved to the Recycle Bin.')
      } else if (manualItem && !r.stopped && row?.state === 'Kept') {
        chooseItem({
          entry: manualItem,
          note: row.detail || 'Windows kept this item. Check that it is available and try again.',
        })
      } else if (op === 'restore' && page !== 'History' && done === items.length) {
        say('Restored to the original location.')
      } else navigate('History')
    }
    void run<Receipt>(
      manualItem ? 'recycle-item' : op,
      manualItem
        ? {
            path: manualItem.path,
            kind: manualItem.folder ? 'folder' : 'file',
            local: manualItem.local,
            key: manualItem.key,
            stamp: manualItem.stamp,
            risks: manualItem.risks || 0,
            skipped: manualItem.skipped || 0,
          }
        : op === 'npm-verify' && 'signature' in items[0]
          ? {
              path: items[0].path,
              local: items[0].local,
              signature: items[0].signature,
              confirmation: 'VERIFY',
            }
          : { items, ...(op === 'permanent' ? { confirmation: 'DELETE' } : {}) },
      finish,
      (job) => finish({ action: op, rows: job.rows, drives: job.drives, stopped: true }),
    )
  }
  function diagnose() {
    if (page === 'Performance')
      void run<Health>('health', {}, (h) => {
        observe(h)
        const next = [h.reading, ...readings].slice(0, 160)
        read(next)
        if (historyReady)
          void lab.data.set(key, next).catch(() => warn('This checkup could not be saved.'))
      })
    if (page === 'Network') void run<Network>('network', {}, setNet)
    if (page === 'Applications') void run<Software>('software', {}, setApps)
    if (page === 'Startup') void run<Startup>('startup', {}, setStartup)
  }
  function settings(page: string) {
    void run('settings', { page }, () =>
      say('Windows Settings requested. Finish any changes in Windows.'),
    )
  }
  function shortcut(x: Shortcut) {
    if (!startup) return
    const { name, mode, stamp } = x
    void run<{ stamp: string }>(
      'startup-change',
      { name, mode, stamp, startup: startup.startup, inactive: startup.inactive },
      (result) => {
        const paused = mode === 'disable'
        setStartup({
          ...startup,
          entries: startup.entries.map((item) =>
            item !== x
              ? item
              : {
                  ...item,
                  stamp: result.stamp,
                  mode: paused ? 'restore' : 'disable',
                  location: paused ? startup.inactive : startup.startup,
                  scope: paused ? 'Paused by Tune' : 'My Startup folder',
                },
          ),
        })
        say(name + (paused ? ' paused. You can restore it here.' : ' restored to Startup.'))
      },
    )
  }
  const system = volumes?.drives.find((x) => x.system) || volumes?.drives[0]
  const count = scan?.opportunities.filter((x) => x.eligible).length || 0
  const nextPage = page === 'Storage' && !!scan && !editing && !job
  const live =
    page === 'Performance'
      ? health
      : page === 'Network'
        ? network
        : page === 'Startup'
          ? startup
          : page === 'Applications'
            ? apps
            : null
  const block = !!job || loadingMap
  const title = page === 'Storage' && nextPage ? 'Storage map' : page
  return (
    <div className="tune">
      <aside>
        <div className="brand">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#355fea" />
            <path
              d="M5 17h5l4-9 5 16 3-9h5"
              stroke="white"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.7"
            />
          </svg>
          <strong>Tune my PC</strong>
        </div>
        <nav>
          {pages.map((item, i) => (
            <Fragment key={item}>
              {(i === 0 || i === 2 || i === 6) && (
                <small>{i === 0 ? 'Space' : i === 2 ? 'Windows' : 'Records'}</small>
              )}
              <button
                aria-label={item}
                title={item}
                aria-current={page === item ? 'page' : undefined}
                disabled={block}
                onClick={() => navigate(item)}
              >
                <I n={item} size={18} />
                <span>{item}</span>
                {item === 'Clean up' && count > 0 && <em>{count}</em>}
              </button>
            </Fragment>
          ))}
        </nav>
        {system ? (
          <button
            className="driveBadge"
            disabled={block}
            onClick={() => {
              navigate('Storage')
              edit(true)
            }}
          >
            <span className="pair">
              <I n="drive" />
              {system.path.slice(0, 2)} · {system.format}
            </span>
            <Meter value={100 * (1 - system.free / system.capacity)} />
            <small>{b(system.available)} available</small>
            <small>At last drive check</small>
          </button>
        ) : (
          <small className="privacy">
            <I n="shield" size={16} />
            Local checks
          </small>
        )}
      </aside>
      <main ref={main}>
        <div className="canvas">
          <header>
            <div>
              <h1>{title}</h1>
              <p>
                {nextPage
                  ? (cacheState === 'saving'
                      ? 'Saving map…'
                      : cacheState === 'failed'
                        ? 'Current map'
                        : 'Saved map') +
                    ' · ' +
                    when(scan!.at) +
                    ' · Scanned in ' +
                    duration(scan!.elapsed)
                  : page === 'Storage'
                    ? 'Drives, folders and large files'
                    : page === 'Clean up'
                      ? 'Select only items you recognise.'
                      : page === 'History'
                        ? 'Recent activity on this PC'
                        : live
                          ? 'Local Windows snapshot'
                          : 'Run a check when you need it.'}
              </p>
            </div>
            {!block && (
              <div className="actions">
                {nextPage && (
                  <>
                    <button onClick={() => edit(true)}>Locations</button>
                    <button className="primary" onClick={() => measure(scan!.roots)}>
                      <I n="refresh" size={15} />
                      Rescan
                    </button>
                  </>
                )}
                {page === 'Storage' && editing && scan && (
                  <button
                    onClick={() => {
                      stopped(undefined)
                      edit(false)
                    }}
                  >
                    <I n="back" />
                    Back to map
                  </button>
                )}
                {(page === 'Clean up' || page === 'History') && scan && (
                  <button
                    onClick={() => {
                      navigate('Storage')
                      stopped(undefined)
                      edit(false)
                    }}
                  >
                    <I n="Storage" />
                    View map
                  </button>
                )}
                {live && (
                  <button className="primary" onClick={diagnose}>
                    <I n="refresh" />
                    Refresh
                  </button>
                )}
              </div>
            )}
          </header>
          {lab.env.preview && (
            <Notice>
              Studio preview · Real Windows tests need separate approval and can affect your PC.
            </Notice>
          )}
          {problem && (
            <div className="alert" role="alert">
              <I n="info" />
              <span>{problem}</span>
              <button aria-label="Dismiss error" onClick={() => warn('')}>
                <I n="close" />
              </button>
            </div>
          )}
          {lostMap && !scan && (
            <Notice warning>
              Saved map unavailable. Your summaries and receipts are still in History. Choose a location
              to scan again.
            </Notice>
          )}
          {cacheState === 'failed' && (
            <Notice warning>
              Local map storage could not be updated.{' '}
              <button className="text" onClick={() => persist(book)}>
                Try saving again
              </button>
            </Notice>
          )}
          {hint && (
            <div role="status" className="mapMessage">
              <I n="check" />
              <span>{hint}</span>
              {undo && (
                <>
                  <button
                    className="text"
                    onClick={() =>
                      perform('restore', [
                        { path: undo.path, local: undo.local, key: undo.key, token: undo.token },
                      ])
                    }
                  >
                    Undo
                  </button>
                  <button className="text" onClick={() => navigate('History')}>
                    View receipt
                  </button>
                </>
              )}
              <button aria-label="Dismiss message" className="quiet square" onClick={() => say('')}>
                <I n="close" size={15} />
              </button>
            </div>
          )}
          {loadingMap ? (
            <div className="empty small" role="status">
              Opening saved map…
            </div>
          ) : job ? (
            <ScanProgress job={job} stop={() => active.current?.abort()} />
          ) : (
            <>
              {page === 'Storage' && (
                <>
                  {partial && <ScanProgress job={partial} stopped stop={() => {}} />}
                  {nextPage && scan ? (
                    <MapView
                      key={scan.at}
                      data={scan}
                      adjusted={book?.adjusted}
                      place={place}
                      move={move}
                      remove={remove}
                      forget={forget}
                      review={() => navigate('Clean up')}
                      rescan={measure}
                    />
                  ) : editing ? (
                    <Choose
                      volumes={volumes}
                      roots={roots}
                      set={setRoots}
                      pick={pick}
                      scan={() => measure(roots)}
                      blocked={block}
                      refresh={discover}
                    />
                  ) : (
                    <Start
                      begin={discover}
                      pick={pick}
                      blocked={block}
                      logs={logs}
                      history={() => navigate('History')}
                    />
                  )}
                </>
              )}
              {page === 'Clean up' &&
                (scan ? (
                  <Opportunities
                    data={scan}
                    selection={selection}
                    set={select}
                    verify={verify}
                    remove={remove}
                    maintain={(item) => perform('npm-verify', [{ ...slim(item), local: item.local }])}
                  />
                ) : (
                  <div className="empty card">
                    <I n="Clean up" size={38} />
                    <h2>Start with a storage scan</h2>
                    <p>Tune groups large items and checks for evidence that you can rebuild them.</p>
                    <button className="primary" onClick={() => navigate('Storage')}>
                      Go to Storage
                      <I n="arrow" />
                    </button>
                  </div>
                ))}
              {page === 'History' && (
                <Timeline
                  itemDetails={itemDetails}
                  logs={logs}
                  readings={readings}
                  restore={(items) =>
                    perform(
                      'restore',
                      items.map(({ path, local, key, token }) => ({ path, local, key, token })),
                      logs.find((x) => x.receipt?.rows.some((v) => v.key === items[0].key))?.roots,
                    )
                  }
                  rescan={measure}
                />
              )}
              {screen[page] && !live && (
                <div className="empty card">
                  <span className="largeGlyph">
                    <I n={page} size={36} />
                  </span>
                  <h2>{actions[page]}</h2>
                  <p>{descriptions[page]}</p>
                  <button className="primary" onClick={diagnose}>
                    {actions[page]}
                    <I n="arrow" />
                  </button>
                </div>
              )}
              {page === 'Performance' && health && (
                <PerformanceView health={health} readings={readings} settings={settings} />
              )}
              {page === 'Network' && network && <NetworkView net={network} settings={settings} />}
              {page === 'Applications' && apps && <SoftwareView data={apps} settings={settings} />}
              {page === 'Startup' && startup && (
                <StartupView data={startup} settings={settings} move={shortcut} />
              )}
            </>
          )}
        </div>
      </main>
      {manual && (
        <TrashReview review={manual} cancel={() => chooseItem(undefined)} confirm={recycleItem} />
      )}
      {review && (
        <Review
          itemDetails={itemDetails}
          result={review.result}
          dismiss={() => check(undefined)}
          commit={(purge) =>
            perform(
              purge ? 'permanent' : 'recycle',
              review.targets.filter((t) => review.result.rows.some((x) => x.path === t.path && x.ok)),
            )
          }
        />
      )}
    </div>
  )
}
