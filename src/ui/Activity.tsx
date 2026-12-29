import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity as Pulse,
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Copy,
  Filter,
  Info,
  Radio,
  ScrollText,
  Search,
  ShieldCheck,
  Square,
  TriangleAlert,
} from 'lucide-react'
import {
  activityTypes,
  outcomes,
  diagnosticText,
  type ActivityItem,
  type ActivityQuery,
  type ActivityPage,
  type Issue,
  type Outcome,
} from '../shared/activity'
import { Art, Heading, Glyph, Spin, call, date, display, useLab } from './common'
import { Approve } from './Dialogs'
import './activity.css'

function time(at: number) {
  return new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
function day(at: number) {
  const d = new Date(at),
    today = new Date()
  if (d.toDateString() === today.toDateString()) return 'Today'
  today.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Yesterday'
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
function Stamp({ at, full = false }: { at: number; full?: boolean }) {
  return (
    <time dateTime={new Date(at).toISOString()} title={new Date(at).toLocaleString()}>
      {full && day(at) !== 'Today' ? date(at) : time(at)}
    </time>
  )
}
function Identity({ id }: { id?: string }) {
  const { s } = useLab(),
    p = s.projects.find((p) => p.id === id)
  const name = p ? display(p).name : 'Artifacts Lab'
  return (
    <span className="activityApp">
      <Art m={p ? display(p) : undefined} size={23} />
      <b title={name}>{name}</b>
    </span>
  )
}

function ReviewItem({ issue: x, focused }: { issue: Issue; focused: boolean }) {
  const { s, go, refresh, toast } = useLab()
  const ref = useRef<HTMLElement>(null)
  const p = s.projects.find((v) => v.id === x.appId)
  const a = s.approvals.find((v) => v.id === x.id)
  const flow = s.flows.find((v) => v.id === x.flow)
  const [expanded, expand] = useState(focused && !!a)
  const [busy, working] = useState(false)
  const Icon = a ? ShieldCheck : x.severity === 'error' ? CircleAlert : TriangleAlert
  useEffect(() => {
    if (!focused) return
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [focused])
  const action =
    !p &&
    (x.action === 'Open app' ||
      x.action === 'View in Studio' ||
      x.action === 'Review request' ||
      x.action === 'Review queue')
      ? 'Open Library'
      : x.action === 'Open app' && !p?.installed
        ? 'View in Studio'
        : x.action
  async function act() {
    if (busy) return
    working(true)
    try {
      switch (action) {
        case 'Open app':
          if (p) await call('launch', p.id)
          break
        case 'Diagnostics':
          go('Activity', x.appId, 'history:' + (x.appId || ''))
          break
        case 'Open Library':
          go('Library')
          break
        case 'View in Studio':
          go('Studio', p?.id)
          break
        case 'Review queue':
          if (p && x.session && x.session !== (p.sessionId ?? p.id)) {
            await call('changeSession', {
              id: p.id,
              from: p.sessionId ?? p.id,
              session: x.session,
              action: 'resume',
            })
            await refresh()
          }
          go('Studio', p?.id)
          break
        case 'Review request':
          if (p && x.turn) {
            await call('reviewTurn', { id: p.id, session: p.sessionId, turn: x.turn })
            await refresh()
          }
          go('Studio', p?.id)
          break
        case 'Open settings':
          go('Settings')
          break
        case 'Review run':
          go('Automations', x.appId, x.flow ? 'flow:' + x.flow : undefined)
          break
        case 'Review Gateway':
          go('Connections', x.appId, 'gateway')
          break
        case 'Connections':
          go('Connections', undefined, x.type === 'Connections' ? 'services' : undefined)
          break
        case 'Permissions':
          go('Connections', x.appId, 'permissions')
          break
        case 'Review':
          expand(!expanded)
          break
      }
    } finally {
      working(false)
    }
  }
  return (
    <article
      className={'reviewItem ' + x.severity + (focused ? ' targeted' : '')}
      tabIndex={-1}
      ref={ref}
      aria-labelledby={'issue-' + x.id}
      data-issue={x.id}
    >
      <div className="reviewMain">
        <span className="severityMark">
          <Icon size={18} />
        </span>
        <div className="issueCopy">
          <div className="issueHeading">
            <h3 id={'issue-' + x.id}>{x.title}</h3>
            <span>
              {p ? display(p).name : 'Artifacts Lab'}
              {flow ? ' · ' + flow.name : ''}
              {x.preview ? ' · Preview' : ''}
            </span>
            <Stamp at={x.at} full />
            {x.seen && <small>Seen</small>}
          </div>
          <p>
            {a && expanded
              ? 'Check the details below before allowing this action.'
              : x.impact + ' ' + x.next}
          </p>
        </div>
        <div className="issueActions">
          <button
            className={a && !expanded ? 'primary' : 'secondary'}
            disabled={
              busy || ((action === 'Review request' || action === 'Review queue') && !!p?.active)
            }
            aria-expanded={a ? expanded : undefined}
            onClick={act}
          >
            {a && expanded ? 'Hide request' : action}
          </button>
          {!a && (
            <button
              className="dismissIssue"
              onClick={async () => {
                await call('dismiss', x.id)
                toast('Dismissed. The event stays in Diagnostics.')
              }}
            >
              Dismiss
            </button>
          )}
        </div>
      </div>
      {!a && (
        <div className="reviewTools">
          <button onClick={() => expand(!expanded)} aria-expanded={expanded}>
            {expanded ? <ChevronDown /> : <ChevronRight />}Details
          </button>
          {!x.seen && (
            <button
              title="Keep this issue visible without another alert"
              onClick={() => call('acknowledge', x.id)}
            >
              <CheckCheck />
              Mark as seen
            </button>
          )}
        </div>
      )}
      {expanded &&
        (a ? (
          <div className="inlineApproval">
            <Approve a={a} />
          </div>
        ) : (
          <div className="reviewDetail">
            <span>
              {x.type} · First seen {date(x.first)}
              {x.count > 1 ? ' · ' + x.count + ' occurrences' : ''}
            </span>
            {(x.capability || x.code) && (
              <code>{[x.capability, x.code].filter(Boolean).join(' · ')}</code>
            )}
            <button
              className="link"
              onClick={() =>
                go('Activity', x.appId, 'history:' + (x.appId || '') + ':' + (x.capability || ''))
              }
            >
              Open diagnostics
            </button>
          </div>
        ))}
    </article>
  )
}

function Attention({ target }: { target?: string }) {
  const { s } = useLab()
  const [page, setPage] = useState(0)
  const focused = s.issues.find((i) => i.id === target)
  const all = focused ? [focused, ...s.issues.filter((i) => i !== focused)] : s.issues
  if (!all.length) return null
  const n = Math.min(page, Math.floor((all.length - 1) / 5))
  return (
    <section aria-label="Needs attention" className="activitySection">
      <h2>
        Needs attention{' '}
        <span className="reviewCount" aria-live="polite">
          {all.length}
        </span>
      </h2>
      <div className="activityList">
        {all.slice(n * 5, n * 5 + 5).map((x) => (
          <ReviewItem key={x.id} issue={x} focused={focused === x} />
        ))}
        <Pages label="issues" page={n} more={all.length > (n + 1) * 5} move={setPage} />
      </div>
    </section>
  )
}

function elapsed(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000))
  return [
    Math.floor(sec / 3600) || undefined,
    String(Math.floor(sec / 60) % 60).padStart(2, '0'),
    String(sec % 60).padStart(2, '0'),
  ]
    .filter(Boolean)
    .join(':')
}
function Running() {
  const { s, go } = useLab(),
    [now, tick] = useState(Date.now)
  const tasks = s.tasks.filter((t) => !t.end)
  const runs = s.executions.filter((e) => !e.end)
  const active = !!(tasks.length + runs.length + s.builds.length + s.operations.length)
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => tick(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [active])
  type Work = {
    id: string
    appId: string
    at: number
    title: string
    progress: string
    stop: () => void
    open?: () => void
  }
  const items: Work[] = [
    ...s.builds.map((b) => ({
      ...b,
      progress: b.steps ? b.steps + ' steps' : 'Starting',
      stop: () => call('cancel', b.appId),
      open: () => go('Studio', b.appId),
    })),
    ...s.operations.map((b) => ({
      ...b,
      progress: 'In progress',
      stop: () => call('stopOperation', b.id),
    })),
    ...runs.map((r) => {
      const flow = s.flows.find((f) => f.id === r.flow)
      return {
        ...r,
        title: flow?.name || 'Automation',
        progress:
          r.state === 'Waiting'
            ? 'Waiting for approval'
            : flow
              ? 'Step ' +
                Math.min(Math.max(1, r.steps.length), flow.steps.length) +
                ' of ' +
                flow.steps.length
              : 'Running',
        stop: () => call('automation', { id: r.flow, action: 'cancel' }),
        open: () => go('Automations', r.appId, 'flow:' + r.flow),
      }
    }),
    ...tasks.map((t) => ({
      ...t,
      title: 'AI task',
      progress:
        t.status === 'Waiting'
          ? 'Waiting for approval'
          : t.calls === 1
            ? '1 request'
            : t.calls + ' requests',
      stop: () => call('cancelTask', t.id),
    })),
  ].filter((x) => now - x.at >= 1000)
  if (!items.length) return null
  return (
    <section className="activitySection" aria-label="Running now">
      <h2>
        Running now <span className="reviewCount">{items.length}</span>
      </h2>
      <div className="activityList">
        {items.map((x) => (
          <div className="runningRow" key={x.id}>
            <Spin />
            <Identity id={x.appId} />
            <div className="runningName">
              {x.open ? (
                <button className="link" onClick={x.open}>
                  {x.title}
                </button>
              ) : (
                <b>{x.title}</b>
              )}
              <small>{x.progress}</small>
            </div>
            <time>{elapsed(now - x.at)}</time>
            <button className="secondary" onClick={x.stop} aria-label={'Stop ' + x.title}>
              <Square />
              Stop
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
type Filters = Omit<ActivityQuery, 'page' | 'view' | 'group'>
function Pages({
  page,
  move,
  more,
  label,
}: {
  page: number
  move: (n: number) => void
  more: boolean
  label: string
}) {
  if (!page && !more) return null
  return (
    <div className="activityPages" role="group" aria-label={label + ' pages'}>
      {page > 0 && (
        <button className="link" onClick={() => move(page - 1)} aria-label={'Previous ' + label}>
          <ArrowLeft />
          Previous
        </button>
      )}
      {page > 0 && <small>Page {page + 1}</small>}
      {more && (
        <button className="link" onClick={() => move(page + 1)} aria-label={'Next ' + label}>
          {page ? 'Next' : 'Show more'}
          <ArrowRight />
        </button>
      )}
    </div>
  )
}
function Status({ outcome }: { outcome: Outcome }) {
  const Icon = {
    Successful: CircleCheck,
    Cancelled: CircleMinus,
    Information: Info,
    Warning: TriangleAlert,
    Failed: CircleAlert,
    Running: Pulse,
  }[outcome]
  return (
    <span className={'eventStatus ' + outcome}>
      <Icon size={14} />
      {outcome}
    </span>
  )
}
function EventRow({ x, diagnostic }: { x: ActivityItem; diagnostic: boolean }) {
  const { s, go, toast } = useLab()
  const t = x.task ? s.tasks.find((v) => v.id === x.task) : undefined
  const flow = s.flows.find((f) => f.id === x.flow)
  const open = x.state === 'open' || x.state === 'seen'
  return (
    <div className="historyEvent">
      <Identity id={x.appId} />
      <div className="eventTitle">
        <span>
          {flow ? flow.name + ' · ' : ''}
          {x.title}
          {x.preview ? ' · Preview' : ''}
        </span>
        {diagnostic && (
          <small>
            <code>{[x.capability, x.code].filter(Boolean).join(' · ') || x.type}</code>
            {t && ' · ' + t.calls + ' AI calls · ' + t.images + ' images'}
            {x.state &&
              ' · ' +
                {
                  open: 'Open',
                  seen: 'Seen',
                  watching: 'Monitoring',
                  resolved: 'Resolved',
                  dismissed: 'Dismissed',
                }[x.state]}
          </small>
        )}
      </div>
      <Status outcome={x.outcome} />
      <Stamp at={x.at} />
      {diagnostic && (
        <div className="diagnosticActions">
          {open && x.issueId && (
            <button className="link" onClick={() => go('Activity', x.appId, 'issue:' + x.issueId)}>
              Review
            </button>
          )}
          {x.state === 'dismissed' && x.issueId && (
            <button className="link" onClick={() => call('restoreIssue', x.issueId!)}>
              Restore
            </button>
          )}
          {s.policy.clipboard && (
            <Glyph
              label={'Copy diagnostic · ' + x.title}
              icon={Copy}
              size={15}
              onClick={async () => {
                await call('copy', diagnosticText(x))
                toast('Diagnostic copied without account, app or request details.')
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

function Monitor({ x, filters }: { x: ActivityItem; filters: Filters }) {
  const [expanded, expand] = useState(false)
  const { s } = useLab()
  const name = s.projects.find((p) => p.id === x.appId)?.manifest.name || 'Artifacts Lab'
  return (
    <div className="monitor">
      <button
        className="monitorHead"
        aria-expanded={expanded}
        onClick={() => expand(!expanded)}
        aria-label={name + ' · ' + x.title + ' · ' + x.count + ' checks · ' + x.outcome}
      >
        <Identity id={x.appId} />
        <span className="eventTitle">
          {x.title}
          <small>
            {x.count.toLocaleString()} {x.count === 1 ? 'check' : 'checks'} · Last checked{' '}
            <Stamp at={x.at} full />
          </small>
        </span>
        <Status outcome={x.outcome} />
        {expanded ? <ChevronDown /> : <ChevronRight />}
      </button>
      {expanded && (
        <div className="checks">
          <History view="diagnostics" filters={filters} group={x.group} />
        </div>
      )}
    </div>
  )
}

const firstPage: ActivityPage = { items: [], more: false }
function History({
  view,
  filters,
  group,
}: {
  view: ActivityQuery['view']
  filters: Filters
  group?: string
}) {
  const { s } = useLab()
  const [page, move] = useState(0),
    [result, set] = useState<ActivityPage>(),
    [error, fail] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const revision = s.activityRevision
  useEffect(() => {
    let current = true
    void call('history', { ...filters, page, view, group })
      .then((data) => {
        if (!current) return
        fail(false)
        if (!data.items.length && page) move(page - 1)
        else set(data)
      })
      .catch(() => {
        if (current) fail(true)
      })
    return () => {
      current = false
    }
  }, [filters, group, page, revision, view])
  const isBg = view === 'background',
    diagnostic = view === 'diagnostics'
  if (!result && !error) return null
  const { items, more } = result || firstPage
  const title = isBg ? 'Background activity' : diagnostic ? 'Diagnostic events' : 'Recent activity'
  if (!error && !items.length && isBg) return null
  const rows: ReactNode[] = []
  let last = ''
  for (const x of items) {
    const stamp = day(x.at)
    if (!isBg && stamp !== last) {
      rows.push(
        <div className="activityDay" key={stamp}>
          {stamp}
        </div>,
      )
      last = stamp
    }
    rows.push(
      isBg ? (
        <Monitor key={x.group} x={x} filters={filters} />
      ) : (
        <EventRow key={x.id} x={x} diagnostic={diagnostic} />
      ),
    )
  }
  function change(n: number) {
    move(n)
    ref.current?.focus({ preventScroll: true })
    if ((ref.current?.getBoundingClientRect().top ?? 100) < 50)
      ref.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <section className={'activitySection ' + view} aria-label={title} ref={ref} tabIndex={-1}>
      {!group && (
        <h2>
          {title}
          {isBg && <Radio size={16} />}
        </h2>
      )}
      {diagnostic && !group && (
        <p className="diagnosticIntro">
          Individual operations from the last 90 days, newest first. Copies omit names, accounts and
          request content.
        </p>
      )}
      <div className="activityList">
        {error ? (
          <p role="alert" className="emptyActivity">
            History couldn’t load. Reopen Activity to try again.
          </p>
        ) : rows.length ? (
          rows
        ) : (
          <p className="emptyActivity">
            {Object.keys(filters).length
              ? 'No matching events here.'
              : 'No recent events. New activity will appear here.'}
          </p>
        )}
        <Pages label={group ? 'checks' : view} page={page} more={more} move={change} />
      </div>
    </section>
  )
}

function localDate(value?: number) {
  if (!value) return ''
  const d = new Date(value)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

export function Activity({ target }: { target?: string }) {
  const { s } = useLab()
  const start = target?.startsWith('history:')
  const filterApp = start ? target?.slice(8).split(':')[0] : undefined
  const filterCap = start ? target?.slice(8).split(':')[1] : undefined
  const [diagnostics, showDiagnostics] = useState(!!start)
  const [filtering, toggle] = useState(!!start)
  const [filters, set] = useState<Filters>({
    ...(filterApp && { appId: filterApp }),
    ...(filterCap && { search: filterCap }),
  })
  const [search, write] = useState(filterCap || '')
  const focused = target?.startsWith('issue:') ? target.slice(6) : undefined
  const key = JSON.stringify(filters)
  const count = Object.keys(filters).filter((k) => k !== 'search' && k !== 'until').length
  function patch(f: Filters) {
    set((old) =>
      Object.fromEntries(
        Object.entries({ ...old, ...f }).filter(([, v]) => v !== undefined && v !== ''),
      ),
    )
  }
  useEffect(() => {
    if (search.trim() === (filters.search || '')) return
    const handle = window.setTimeout(() => patch({ search: search.trim() }), 180)
    return () => window.clearTimeout(handle)
  }, [search, filters.search])
  function reset() {
    write('')
    set({})
    toggle(false)
  }
  const projects = s.projects
    .filter((x) => !x.archived)
    .sort((a, b) => display(a).name.localeCompare(display(b).name))
  return (
    <main className="scroll">
      <div className="page activityHub">
        <Heading title="Activity">
          <div className="activityModes" role="group" aria-label="Activity view">
            <button aria-pressed={!diagnostics} onClick={() => showDiagnostics(false)}>
              <Pulse />
              Overview
            </button>
            <button aria-pressed={diagnostics} onClick={() => showDiagnostics(true)}>
              <ScrollText />
              Diagnostics
            </button>
          </div>
        </Heading>
        {!diagnostics && (
          <>
            <Attention target={focused} />
            <Running />
          </>
        )}
        <div className="historyToolbar">
          <label className="historySearch">
            <Search size={16} />
            <input
              aria-label="Search activity"
              maxLength={120}
              type="search"
              value={search}
              onChange={(e) => write(e.target.value)}
              placeholder={diagnostics ? 'Search diagnostics' : 'Search activity'}
            />
          </label>
          <button
            className={filtering || count ? 'selected' : 'secondary'}
            aria-expanded={filtering}
            aria-controls="activity-filters"
            onClick={() => toggle(!filtering)}
          >
            <Filter />
            Filters{count ? ' · ' + count : ''}
          </button>
          {(search || count > 0 || filtering) && (
            <button className="link" onClick={reset}>
              Reset
            </button>
          )}
        </div>
        <div className="historyFilters" id="activity-filters" hidden={!filtering}>
          <label>
            App
            <select value={filters.appId || ''} onChange={(e) => patch({ appId: e.target.value })}>
              <option value="">All apps</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {display(p).name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Type
            <select
              value={filters.type || ''}
              onChange={(e) => patch({ type: e.target.value as Filters['type'] })}
            >
              <option value="">All types</option>
              {activityTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Outcome
            <select
              value={filters.outcome || ''}
              onChange={(e) => patch({ outcome: e.target.value as Outcome })}
            >
              <option value="">All outcomes</option>
              {outcomes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              type="date"
              value={localDate(filters.since)}
              onChange={(e) => {
                const date = new Date(e.target.value + 'T00:00:00')
                patch(
                  isNaN(+date)
                    ? { since: undefined, until: undefined }
                    : { since: +date, until: date.setDate(date.getDate() + 1) },
                )
              }}
            />
          </label>
        </div>
        {diagnostics ? (
          <History view="diagnostics" key={'all' + key} filters={filters} />
        ) : (
          <>
            <History view="recent" key={'recent' + key} filters={filters} />
            <History view="background" key={'background' + key} filters={filters} />
          </>
        )}
      </div>
    </main>
  )
}
