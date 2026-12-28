import { useState, useRef, useEffect, useMemo } from 'react'
import {
  Sparkles,
  CalendarDays,
  Files,
  Monitor,
  Globe,
  Cpu,
  Database,
  Blocks,
  Workflow,
  Search,
  Plus,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  LockKeyhole,
  Copy as CopySymbol,
  Play,
  ShieldCheck,
  ArrowUpRight,
  WandSparkles,
  FlaskConical,
  X,
  BookOpen,
  Check,
  type LucideIcon,
} from 'lucide-react'
import { contracts, catalogue } from '../contracts/catalog'
import { domains, signature, exampleCode, type Contract, type Domain } from '../contracts/definition'
import { scenarios } from '../contracts/basics'
import { recovery } from '../contracts/errors'
import { validate, safeJSON } from '../contracts/schema'
import { intentId, intents } from '../contracts/manifest'
import { canReadHere, type TrialResult } from '../shared/explore'
import { useLab, call, display, date, Glyph, Spin } from './common'
import { InputFields } from './Inputs'
import { Gallery } from './Gallery'
import './explore.css'
const icons: Record<Domain, LucideIcon> = {
  Intelligence: Sparkles,
  Productivity: CalendarDays,
  'Files and documents': Files,
  'This computer': Monitor,
  'Online services': Globe,
  'Connected devices': Cpu,
  'Application data': Database,
  'My applications': Blocks,
  Automation: Workflow,
}
const risk: Record<Contract['effect'], string> = {
  read: 'Read only',
  local: 'Saves or changes local data',
  transfer: 'Data may leave this device',
  external: 'Can change an external service',
  destructive: 'Can remove data',
}
const permission: Record<Contract['access'], string> = {
  private: 'Private to the app',
  everyday: 'Everyday access',
  review: 'Approval required',
  publish: 'Review sharing',
  choose: 'You choose the resource',
}
const bill: Record<Contract['billing'], string> = {
  none: 'No Lab charge',
  route: 'Depends on the selected route',
  metered: 'Metered API request',
}
const byId = (id: string) => catalogue.get(id)!
const useInventory = (id: string) => useLab().s.capabilities.find((c) => c.id === id)!
function Copy({ text, label }: { text: string; label: string }) {
  const { toast, s } = useLab()
  return (
    <Glyph
      icon={CopyIcon}
      label={label}
      disabled={!s.policy.clipboard}
      onClick={async () => {
        await call('copy', text)
        toast('Copied to clipboard')
      }}
    />
  )
}
const CopyIcon = CopySymbol
function Coding({ d }: { d: Contract }) {
  const typed = 'lab.' + d.path + signature(d)
  const { s } = useLab()
  return (
    <div className="ex-code">
      <div className="ex-head">
        <h3>TypeScript · v{d.version}</h3>
        <Copy text={typed} label="Copy signature" />
      </div>
      <pre>{typed}</pre>
      <div className="ex-head">
        <h3>Example</h3>
        <Copy text={exampleCode(d)} label="Copy example" />
      </div>
      <pre>{exampleCode(d)}</pre>
      <p>
        {d.restricted || d.access !== 'private' ? (
          <>
            Declare <code>{d.id}</code> in the app manifest. Declaring a capability gives the user a
            chance to review it.
          </>
        ) : (
          'No manifest entry needed for this operation.'
        )}
      </p>
      <dl className="ex-def">
        {[
          ['Implementation', d.implementations.join(', ')],
          ['Authentication', d.authentication],
          ['Sensitivity', d.sensitivity],
          ['Mode', d.modes.join(', ')],
          ['Streaming', d.stream ? 'Use onDelta for chunks' : 'Single response'],
          ['Cancellation', d.cancellable ? 'Pass an AbortSignal in options' : 'Unavailable'],
          ['Event', d.event || 'No event'],
          ['Limits', d.limits],
          [
            'Policy',
            d.policy
              ? d.policy + ' · ' + (s.policy[d.policy] ? 'Enabled' : 'Disabled')
              : 'Profile defaults',
          ],
          ['Preview', d.preview],
          ['Managed tasks', d.taskInput ? 'Can supply a reviewed input' : 'Unavailable as a task input'],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {[
        ['Input schema', d.input],
        ['Output schema', d.output],
        ['Typed errors and recovery', recovery],
      ].map(([k, v]) => {
        const text = JSON.stringify(v, null, 2)
        return (
          <details key={String(k)}>
            <summary>{String(k)}</summary>
            <div className="ex-head">
              <small>JSON</small>
              <Copy text={text} label={'Copy ' + k} />
            </div>
            <pre>{text}</pre>
          </details>
        )
      })}
    </div>
  )
}
function Playground({ d }: { d: Contract }) {
  const state = useInventory(d.id),
    [input, edit] = useState({ ...d.example }),
    [scenario, set] = useState('Connected'),
    [live, toggle] = useState(false),
    [busy, wait] = useState(false),
    [result, displayResult] = useState<TrialResult>(),
    [notice, alert] = useState(''),
    key = useRef(''),
    area = useRef<HTMLDivElement>(null)
  const available =
    state.available && !state.blocked && canReadHere(d.id) && d.effect === 'read' && d.billing === 'none'
  const choices = state.choices.filter((x) => x.connected),
    source = d.id === 'ai.usage.read' || d.id === 'ai.usage.history'
  const accountKey = source ? 'source' : 'connection'
  const picker = (d.input.properties || {})[accountKey]
  function clear() {
    displayResult(undefined)
    alert('')
  }
  function reset(real: boolean) {
    clear()
    toggle(real)
    const next = { ...d.example }
    if (real && picker) next[accountKey] = choices[0]?.id
    edit(next)
  }
  useEffect(
    () => () => {
      if (key.current) void call('cancelTrial', key.current)
    },
    [],
  )
  async function run() {
    clear()
    if (area.current?.querySelector('[role=alert]')) return alert('Finish editing the input first.')
    try {
      safeJSON(input)
      validate(d.input, input, 'Input')
      wait(true)
      const id = (key.current = crypto.randomUUID())
      const response = await call('trial', { id: d.id, input, scenario, live, key: id })
      if (id === key.current) displayResult(response)
    } catch (e) {
      alert((e as Error).message)
    } finally {
      wait(false)
      key.current = ''
    }
  }
  return (
    <div className="ex-trial">
      <div className="ex-head">
        <div className="ex-switch">
          <button aria-pressed={!live} onClick={() => reset(false)} disabled={busy}>
            <FlaskConical />
            Simulate
          </button>
          <button
            aria-pressed={live}
            disabled={busy || !available}
            title={
              available
                ? 'Approve one live read'
                : 'Available for selected connected, unmetered reads only'
            }
            onClick={() => reset(true)}
          >
            Live read
          </button>
        </div>
        {!live && (
          <select
            value={scenario}
            disabled={busy}
            aria-label="Example scenario"
            onChange={(e) => {
              clear()
              set(e.target.value)
            }}
          >
            {scenarios.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      <p className={live ? 'warn' : ''}>
        {live
          ? 'One real read. Review the source and request before continuing. Lab saves no permission or result.'
          : 'Sample response only. Lab checks your inputs locally. No connection, changes or charges.'}
      </p>
      {live && picker && (
        <label>
          Source
          <select
            aria-label="Source"
            disabled={busy}
            value={String(input[accountKey] || '')}
            onChange={(e) => {
              clear()
              edit({ ...input, [accountKey]: e.target.value })
            }}
          >
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {[a.name, a.account, a.billing].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ex-inputs" ref={area} inert={busy} key={String(live)}>
        <InputFields
          def={d}
          value={input}
          onChange={(v) => {
            edit(v)
            clear()
          }}
          hidden={live && picker ? [accountKey] : []}
        />
      </div>
      {notice && (
        <p role="alert" className="warn">
          {notice}
        </p>
      )}
      <div className="ex-head">
        {busy ? (
          <button className="secondary" onClick={() => call('cancelTrial', key.current)}>
            <Spin />
            Cancel
          </button>
        ) : (
          <button className="primary" disabled={live && !available} onClick={run}>
            <Play />
            {live ? 'Review live read' : 'Run example'}
          </button>
        )}
        <button disabled={busy} className="link" onClick={() => reset(live)}>
          Reset inputs
        </button>
      </div>
      <div role="status">
        {result && (
          <div className="ex-response">
            <div className="ex-head">
              <h3>
                {result.live ? 'Live read' : 'Simulated result'} · {result.code || 'Completed'}
              </h3>
              <small>{result.elapsed} ms</small>
            </div>
            {result.error ? (
              <p className="warn">
                {result.error}
                {result.recovery !== result.error ? ' ' + result.recovery : ''}
              </p>
            ) : (
              <pre>
                {JSON.stringify(result.value, null, 2)?.slice(0, 20000)}
                {(JSON.stringify(result.value)?.length || 0) > 20000
                  ? '\n… First 20,000 characters shown'
                  : ''}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
function Overview({ d }: { d: Contract }) {
  const { s, go, pop } = useLab(),
    state = useInventory(d.id)
  const granted = s.grants.filter((g) => g.capability === d.id)
  const users = s.projects.filter(
    (p) =>
      !p.archived &&
      (intents(p.installed?.manifest || p.manifest).some((x) => intentId(x) === d.id) ||
        granted.some((g) => g.appId === p.id)),
  )
  const recent = s.activity
    .filter((a) => a.detail === d.id || a.detail.startsWith(d.id + ' ·'))
    .slice(0, 5)
  const service =
    ['Productivity', 'Online services', 'Connected devices'].includes(d.domain) ||
    /^ai\.(images|audio|embeddings)/.test(d.id)
  const supported = state.choices.filter((v) => v.connected)
  const manage = () =>
    state.blocked ? go('Settings') : go('Connections', undefined, service ? 'services' : undefined)
  const words = state.blocked
    ? 'Blocked by profile policy'
    : supported.length
      ? 'Available to request'
      : 'Needs a compatible connection'
  const Status = state.blocked ? LockKeyhole : supported.length ? CircleCheck : CircleDashed
  return (
    <>
      <div className="ex-status">
        <div className="ex-head">
          <strong className={state.blocked ? 'warn' : supported.length ? 'ex-ready' : ''}>
            <Status />
            {words}
          </strong>
          <button className="link" onClick={manage}>
            {state.blocked ? 'Policy' : supported.length ? 'Manage' : 'Connect'}
            <ArrowUpRight />
          </button>
        </div>
        {state.blocked ? (
          <p>
            {s.policy.profile === 'Work'
              ? 'Only approved services can be used in Work.'
              : 'Review Local data & policy in Settings.'}
          </p>
        ) : state.choices.length ? (
          state.choices.map((c) => (
            <div className="ex-account" key={c.id}>
              <b>{c.name}</b>
              <span>{[c.account, c.billing, c.issue].filter(Boolean).join(' · ')}</span>
            </div>
          ))
        ) : (
          <p>{d.implementations.join(' · ')}</p>
        )}
      </div>
      <h3>What to expect</h3>
      <dl className="ex-def">
        {[
          ['Access', permission[d.access]],
          ['Scope', d.scope],
          ['Effect', risk[d.effect]],
          ['Billing', bill[d.billing]],
          [
            'Background',
            !d.background
              ? 'Foreground only'
              : s.policy.background
                ? 'Eligible with separate approval'
                : 'Disabled by policy',
          ],
          [
            'Offline',
            d.offline
              ? 'Available locally'
              : d.implementations.includes('Local snapshot')
                ? 'Imported snapshots only'
                : 'Requires a connection',
          ],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="ex-head">
        <h3>Apps and permissions</h3>
        <button className="link" onClick={() => go('Connections', undefined, 'permissionsList')}>
          Review all
          <ArrowUpRight />
        </button>
      </div>
      {!users.length ? (
        <p>No app has declared or saved access to this operation.</p>
      ) : (
        users.map((p) => {
          const permissions = granted.filter((g) => g.appId === p.id)
          return (
            <button className="ex-user" key={p.id} onClick={() => pop('permissions', p.id)}>
              <ShieldCheck />
              <b>{display(p).name}</b>
              <span>
                {permissions.length
                  ? permissions.length +
                    ' saved · ' +
                    (permissions.some((g) => g.background) ? 'Includes background' : 'Foreground')
                  : 'No saved grant'}
              </span>
              <ChevronRight />
            </button>
          )
        })
      )}
      <details>
        <summary>Recent activity{recent.length ? ' · ' + recent.length : ''}</summary>
        {recent.length ? (
          recent.map((a) => (
            <p key={a.id}>
              {date(a.at)} · {s.projects.find((p) => p.id === a.appId)?.manifest.name || 'Explorer'} ·{' '}
              {a.kind === 'done' ? 'Completed' : a.detail.split(' · ').pop()}
            </p>
          ))
        ) : (
          <p>No recent activity for this capability.</p>
        )}
      </details>
      <details>
        <summary>Troubleshooting</summary>
        <p>{d.limits}</p>
        <p>
          {state.blocked
            ? recovery.POLICY
            : !state.available
              ? recovery.UNAVAILABLE
              : 'Check the selected account and permission for this resource. A prior approval applies only within its original scope.'}
        </p>
        <button className="link" onClick={() => go('Activity')}>
          View activity
          <ArrowUpRight />
        </button>
      </details>
    </>
  )
}
function Detail({
  d,
  selected,
  toggle,
  build,
  busy,
}: {
  d: Contract
  selected: string[]
  toggle: (id: string) => void
  build: (ids: string[]) => void
  busy: boolean
}) {
  const Icon = icons[d.domain]
  const [tab, open] = useState('Overview')
  const chosen = selected.includes(d.id)
  return (
    <div className="ex-detail">
      <div className="ex-title">
        <div className="ex-mark">
          <Icon />
        </div>
        <div>
          <small>{d.domain}</small>
          <h2>{d.name}</h2>
        </div>
        <button
          className="secondary"
          disabled={!chosen && selected.length >= 12}
          aria-pressed={chosen}
          onClick={() => toggle(d.id)}
        >
          {chosen ? <Check /> : <Plus />}
          {chosen ? 'Selected' : 'Select'}
        </button>
      </div>
      <p className="ex-intro">{d.description}</p>
      <div className="ex-tabs">
        {['Overview', 'Playground', 'Reference'].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => open(t)}>
            {t}
          </button>
        ))}
      </div>
      <div key={tab} className="ex-scroll">
        {tab === 'Overview' ? (
          <Overview d={d} />
        ) : tab === 'Playground' ? (
          <Playground d={d} />
        ) : (
          <Coding d={d} />
        )}
      </div>
      <div className="ex-build">
        {!!selected.length && (
          <div className="ex-picks">
            {selected.map((id) => (
              <button key={id} onClick={() => toggle(id)} aria-label={'Remove ' + byId(id).name}>
                {byId(id).name}
                <X />
              </button>
            ))}
          </div>
        )}
        <button
          className="primary"
          disabled={busy}
          onClick={() => build(selected.length ? selected : [d.id])}
        >
          {busy ? <Spin /> : <WandSparkles />}
          {selected.length
            ? 'Build with ' + selected.length + ' selected'
            : 'Build an app using this capability'}
        </button>
        <small>Opens a draft in Studio for review.</small>
      </div>
    </div>
  )
}
export function Explorer() {
  const { s, go, refresh } = useLab()
  const [gallery, show] = useState(false),
    [query, filter] = useState(''),
    [domain, expand] = useState<Domain>('Productivity'),
    [id, pick] = useState('calendar.events.read'),
    [selected, set] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [ready, only] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const map = useMemo(() => new Map(s.capabilities.map((v) => [v.id, v])), [s.capabilities])
  const q = query.toLowerCase().trim()
  const visible = contracts.filter(
    (c) =>
      (!ready || map.get(c.id)?.available) &&
      (!q ||
        [c.domain, c.id, 'lab.' + c.path, c.name, c.description, ...c.implementations]
          .join(' ')
          .toLowerCase()
          .includes(q)),
  )
  const active =
    visible.find((v) => v.id === id) || visible.find((v) => v.domain === domain) || visible[0]
  const toggle = (id: string) =>
    set(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id].slice(0, 12))
  async function build(ids: string[]) {
    wait(true)
    try {
      const id = await call('exploreDraft', ids)
      await refresh()
      go('Studio', id)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!gallery && e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [gallery])
  return (
    <main className="explorer">
      <div className="explore-top">
        <h1>Capability Explorer</h1>
        <div className="ex-switch">
          <button aria-pressed={!gallery} onClick={() => show(false)}>
            <BookOpen />
            Capabilities
          </button>
          <button aria-pressed={gallery} onClick={() => show(true)}>
            <Blocks />
            Components
          </button>
        </div>
      </div>
      {gallery ? (
        <Gallery />
      ) : (
        <div className="explore-main">
          <div className="ex-index">
            <label className="ex-search">
              <Search />
              <input
                ref={input}
                aria-label="Search capabilities"
                placeholder="Search capabilities…"
                type="search"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
            <div className="ex-count">
              <span>{visible.length} operations</span>
              <label>
                <input type="checkbox" checked={ready} onChange={(e) => only(e.target.checked)} />
                Available
              </label>
            </div>
            <div className="ex-domains">
              {domains.map((group) => {
                const entries = visible.filter((c) => c.domain === group)
                if (!entries.length) return null
                const Icon = icons[group],
                  opened = q || domain === group
                return (
                  <section key={group}>
                    <button
                      className="ex-domain"
                      aria-expanded={!!opened}
                      onClick={() => {
                        expand(group)
                        pick(entries[0].id)
                        if (q) filter('')
                      }}
                    >
                      <Icon />
                      <b>{group}</b>
                      <ChevronRight />
                    </button>
                    {opened &&
                      entries.map((c) => (
                        <div key={c.id} className={'ex-entry ' + (active === c ? 'active' : '')}>
                          <button
                            className="ex-name"
                            aria-pressed={active === c}
                            onClick={() => {
                              expand(group)
                              pick(c.id)
                            }}
                          >
                            {c.name}
                          </button>
                          <Glyph
                            label={(selected.includes(c.id) ? 'Unselect ' : 'Select ') + c.name}
                            icon={selected.includes(c.id) ? Check : Plus}
                            className={selected.includes(c.id) ? 'picked' : ''}
                            onClick={() => toggle(c.id)}
                          />
                        </div>
                      ))}
                  </section>
                )
              })}
              {!visible.length && <p>No matches</p>}
            </div>
          </div>
          {active ? (
            <Detail
              key={active.id}
              d={active}
              selected={selected}
              toggle={toggle}
              build={build}
              busy={busy}
            />
          ) : (
            <div className="ex-detail">
              <h2>No matches</h2>
              <button
                className="link"
                onClick={() => {
                  only(false)
                  filter('')
                }}
              >
                Reset filters
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  )
}
