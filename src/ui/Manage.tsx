import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  LockKeyhole,
  Pause,
  Play,
  Square,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
  KeyRound,
  Clock3,
  Power,
  Activity as Pulse,
  ArchiveRestore,
  Server,
  ExternalLink,
} from 'lucide-react'
import { developmentRoute, selectedModel, names, providers, type Provider } from '../shared/agent'
import type { Project, Activity as Entry, Job, Share } from '../shared/types'
import {
  actionName,
  useLab,
  Art,
  call,
  AgentIcon,
  date,
  display,
  available,
  Empty,
  Glyph,
  Heading,
  Modal,
  Route,
  RuntimePicker,
  Spin,
} from './common'
import { everyday } from '../shared/capabilities'
import { LocalSettings, AppAccess } from './Access'
import { Approve } from './Dialogs'
import './manage.css'
function Secret() {
  const { s } = useLab(),
    [open, show] = useState(false),
    [name, label] = useState('Personal API'),
    [model, choose] = useState(''),
    [error, fail] = useState(''),
    [remove, clear] = useState(false)
  if (s.policy.profile !== 'Personal') return <p>Personal API keys are unavailable in Work.</p>
  return (
    <div className="keyline">
      <div className="line">
        <KeyRound size={17} />
        <div className="grow">
          <b>Copilot with OpenAI</b>
          {s.key ? (
            <Route r={{ provider: 'copilot', keyId: s.key.id, model: s.key.model }} />
          ) : (
            <small>Bring your own key · separately metered</small>
          )}
        </div>
        {s.key && (
          <>
            <span className="tag">{s.key.verified ? 'Verified' : 'Unverified'}</span>
            <Glyph icon={Trash2} label="Remove API key" onClick={() => clear(true)} />
          </>
        )}
        <button className="secondary" onClick={() => show(true)}>
          {s.key ? 'Replace key' : 'Add key'}
        </button>
      </div>
      {open && (
        <Modal title="OpenAI key for Copilot" close={() => show(false)}>
          <form
            className="form secret"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault()
              const el = e.currentTarget.elements.namedItem('secret') as HTMLInputElement
              const value = el.value
              el.value = ''
              try {
                await call('key', { command: 'save', value, label: name, model })
                show(false)
                fail('')
              } catch (e) {
                fail(String(e))
              }
            }}
          >
            <p>
              Copilot runs the session. OpenAI bills API usage to this key, separately from Copilot or
              ChatGPT. Saving does not make a model request.
            </p>
            <label>
              Local key label
              <input required value={name} onChange={(e) => label(e.target.value)} maxLength={32} />
            </label>
            <label>
              OpenAI model ID
              <input
                required
                value={model}
                placeholder="gpt-5.4"
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            <label>
              API key
              <input
                required
                type="password"
                autoComplete="new-password"
                name="secret"
                placeholder="sk-…"
                maxLength={480}
              />
            </label>
            <small>
              Encrypted by Windows for this Personal profile. Choose the paid route separately in Studio
              or Runtime AI. Replacing a key stops pending use of its old route.
            </small>
            {error && <p className="errorText">{error}</p>}
            <div className="actions">
              <button type="button" onClick={() => show(false)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Save key
              </button>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Remove key?" close={() => clear(false)}>
          <section className="form">
            <p>
              Existing requests already sent can still be billed. Future requests using this key will
              stop until you choose a new route.
            </p>
            <div className="actions">
              <button onClick={() => clear(false)}>Cancel</button>
              <button
                className="danger"
                onClick={async () => {
                  await call('key', { command: 'remove' })
                  clear(false)
                }}
              >
                Remove key
              </button>
            </div>
          </section>
        </Modal>
      )}
    </div>
  )
}
function AgentRow({ id }: { id: Provider }) {
  const { s } = useLab(),
    a = s.agents.find((x) => x.id === id),
    allowed = s.policy.providers.includes(id),
    ready = allowed && a?.available
  const [open, expand] = useState(id === 'copilot')
  return (
    <div className="agentRow">
      <button className="agentSummary" aria-expanded={open} onClick={() => expand(!open)}>
        <AgentIcon id={id} />
        <div>
          <h3>{names[id]}</h3>
          <small>{a?.version || (s.discovering ? 'Checking CLI…' : 'CLI not detected')}</small>
        </div>
        <div>
          <b>{!allowed ? 'Policy blocked' : a?.auth || 'Checking…'}</b>
          <small>
            {a?.identity || (!a?.available ? 'Identity unconfirmed' : 'Identity not disclosed')}
          </small>
        </div>
        <div>
          <span className={'tag ' + (ready ? 'good' : '')}>
            {ready
              ? 'Ready'
              : !allowed
                ? 'Blocked'
                : s.discovering
                  ? 'Checking'
                  : a?.status || 'Unavailable'}
          </span>
          <small>{a?.verified ? 'Turn verified' : 'No turn this session'}</small>
        </div>
        <div>
          <b>{a?.models.length || 0} models</b>
          <small>
            {!allowed
              ? 'No access'
              : a?.runtime
                ? 'Studio + runtime'
                : ready || a?.authorized
                  ? 'Studio only'
                  : 'Not active'}
          </small>
        </div>
        <Plus size={16} />
      </button>
      {open && (
        <div className="agentDetail">
          <p>{a?.detail}</p>
          {id === 'copilot' && allowed && (
            <p>
              {a?.status === 'Quota exhausted'
                ? s.policy.profile === 'Personal'
                  ? 'You are signed in. To use OpenAI separately, ' +
                    (s.key
                      ? 'select Copilot · OpenAI API in the agent picker.'
                      : 'add your key below, then select Copilot · OpenAI API. Lab cannot import a key from Copilot Desktop.')
                  : 'You are signed in. Check your organization’s allowance before trying again.'
                : 'Lab uses the Copilot CLI login for this profile. Each request starts a new session with tools disabled.'}
            </p>
          )}
          <div className="statusGrid">
            {[
              ['Installation', a?.version ? 'Detected' : 'Not detected'],
              [
                'Sign-in',
                !allowed ? 'Blocked' : a?.identity || a?.available ? 'Signed in' : 'Unconfirmed',
              ],
              ['Authorized', a?.authorized ? 'Yes' : !allowed ? 'Blocked' : 'Unconfirmed'],
              ['Verified', a?.verified ? 'Live turn' : 'No turn this session'],
            ].map(([label, v]) => (
              <div key={label}>
                <small>{label}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>
          {a?.issue && <p className="warn">{a.issue}</p>}
          {a?.models.length ? (
            <>
              <Route r={developmentRoute(s.settings, id)} />
              <details>
                <summary>Models & capabilities</summary>
                {a.models.map((m) => (
                  <div key={m.id} className="row">
                    <b>
                      {m.name}
                      {m.id === s.settings.developmentModels?.[id]
                        ? ' · Your default'
                        : m.default
                          ? ' · Agent default'
                          : ''}
                    </b>
                    <small>
                      {m.images ? 'Images + text' : 'Text'}{' '}
                      {m.efforts.length ? ' · ' + m.efforts.join(', ') : ''}
                    </small>
                  </div>
                ))}
              </details>
            </>
          ) : null}
          {allowed && !a?.identity && !a?.available && (
            <div className="line">
              <button className="link" onClick={() => call('providerHelp', id)}>
                Setup guide
                <ExternalLink />
              </button>
              <small>
                {
                  {
                    codex: 'codex login',
                    claude: 'claude auth login',
                    agy: 'agy login',
                    copilot:
                      s.policy.profile === 'Work'
                        ? 'Use the organization-managed account'
                        : 'copilot login',
                  }[id]
                }
              </small>
            </div>
          )}
          {id === 'copilot' && <Secret />}
        </div>
      )}
    </div>
  )
}
function Servers() {
  const { s } = useLab(),
    [add, show] = useState(false),
    [name, label] = useState(''),
    [args, write] = useState('')
  return (
    <>
      <div className="row">
        <p>
          {s.policy.profile === 'Work'
            ? 'Only services allowed by Work policy appear here.'
            : 'Apps can use the built-in services and supported connections below. Codex usage requires a signed-in ChatGPT account.'}
        </p>
        {s.policy.customMcp && (
          <button className="secondary" onClick={() => show(true)}>
            <Plus />
            Add server
          </button>
        )}
      </div>
      {s.servers.map((server) => (
        <div className="group" key={server.id}>
          <div className="row">
            <Server size={20} />
            <div className="grow">
              <h3>{server.name}</h3>
              <small>
                {server.command === 'Built-in MCP' ? 'Built in' : server.command}
                {server.id === 'lab-codex' &&
                  ' · ' +
                    (s.discovering
                      ? 'Checking sign-in'
                      : s.agents.find((a) => a.id === 'codex')?.available
                        ? 'Signed in · Usage checked on request'
                        : 'Sign in with Codex, then refresh')}
              </small>
            </div>
            {server.id !== 'lab-device' &&
              server.id !== 'lab-codex' &&
              !server.id.startsWith('codex.') && (
                <>
                  <Glyph
                    icon={RefreshCw}
                    label="Reconnect"
                    onClick={() => call('server', { id: server.id, action: 'retry' })}
                  />
                  <Glyph
                    label="Remove server"
                    icon={Trash2}
                    onClick={() => call('server', { id: server.id, action: 'remove' })}
                  />
                </>
              )}
          </div>
          {server.error && <p className="warn">{server.error}</p>}
          {s.tools
            .filter((t) => t.server === server.id)
            .map((t) => (
              <details key={t.tool} className="tool">
                <summary>{t.label || t.tool}</summary>
                <p>{t.description}</p>
                <small>
                  {t.server} / {t.tool}
                </small>
                {Object.keys(t.inputSchema).length > 1 && t.source !== 'built-in' && (
                  <pre className="log">{JSON.stringify(t.inputSchema, null, 2)}</pre>
                )}
              </details>
            ))}
        </div>
      ))}
      {!s.servers.length && (
        <Empty icon={LockKeyhole} title="No servers available">
          Review the tools permitted in this profile.
        </Empty>
      )}
      {add && (
        <Modal title="Add local MCP server" close={() => show(false)}>
          <section className="form">
            <p>
              Choose an executable you trust. It runs with your Windows account and starts when you open
              this profile. Use stdio servers only.
            </p>
            <label>
              Display name
              <input value={name} onChange={(e) => label(e.target.value)} />
            </label>
            <label>
              Arguments, one per line
              <textarea rows={4} value={args} onChange={(e) => write(e.target.value)} />
            </label>
            <small>Never enter passwords or keys here.</small>
            <button
              className="primary"
              disabled={!name.trim()}
              onClick={async () => {
                await call('server', { action: 'add', name, args: args.split('\n').filter(Boolean) })
                show(false)
              }}
            >
              Choose executable
            </button>
          </section>
        </Modal>
      )}
    </>
  )
}
function Sharing({ share }: { share: Share }) {
  const { s } = useLab(),
    [confirm, ask] = useState(false)
  const name = (id: string) => s.projects.find((p) => p.id === id)?.manifest.name
  return (
    <div className="row">
      <div className="grow">
        <b className="inline">
          {name(share.owner)} <ArrowRight size={13} /> {name(share.target)}
        </b>
        <small>
          {share.key} · {share.write ? 'Read and write' : 'Read only'}
        </small>
        {confirm && <p>Allow this app to change the owner’s live data?</p>}
      </div>
      <button
        className="link"
        onClick={() => {
          if (!confirm && !share.write) ask(true)
          else {
            void call('share', {
              owner: share.owner,
              target: share.target,
              key: share.key,
              write: !share.write,
            })
            ask(false)
          }
        }}
      >
        {confirm ? 'Confirm write' : share.write ? 'Read only' : 'Allow writes'}
      </button>
      <button className="link" onClick={() => call('unshare', share.id)}>
        Revoke
      </button>
    </div>
  )
}
export function Permissions({ p }: { p: Project }) {
  const { s } = useLab(),
    id = p.id,
    on = s.yolo.includes(id)
  const [confirm, ask] = useState(false),
    [keys, set] = useState<string[]>([]),
    [key, choose] = useState(''),
    [target, to] = useState('')
  const targets = available(s).filter((a) => a.id !== id && a.installed),
    grants = s.grants.filter((g) => g.appId === id)
  useEffect(() => {
    void call('studio', { id, limit: 1 }).then((d) => set(d.keys))
  }, [s, id])
  return (
    <div className="form">
      <div className="menuIntro">
        <Art m={display(p)} />
        <b>{display(p).name}</b>
      </div>
      <AppAccess p={p} />
      <div>
        <h4>Saved permissions</h4>
        {grants.map((g) => (
          <div className="row" key={g.id}>
            <div className="grow">
              <b>{actionName(g.action)}</b>
              {g.service && <small>{g.service}</small>}
              <small>
                {g.automatic ? 'Everyday access' : 'Always allowed'} · {date(g.at)}
              </small>
            </div>
            <button className="link" onClick={() => call('revoke', g.id)}>
              Revoke
            </button>
          </div>
        ))}
        {!grants.length && <p>This app has no saved permissions.</p>}
      </div>
      {s.policy.yolo && p.installed && (
        <div className="well">
          <h4>YOLO · {on ? 'On' : 'Off'}</h4>
          <p>
            Skip prompts for connected actions including writes, public websites, clipboard access and
            subscription AI while this window is in front. Expires on close. Jobs and metered requests
            stay separate.
          </p>
          <button
            className={on || confirm ? 'danger' : 'secondary'}
            disabled={!s.openIds.includes(id)}
            onClick={() => {
              if (!on && !confirm) ask(true)
              else {
                void call('yolo', { id, on: !on })
                ask(false)
              }
            }}
          >
            {!s.openIds.includes(id)
              ? 'Open app to enable'
              : on
                ? 'Turn off YOLO'
                : confirm
                  ? 'Confirm YOLO for this window'
                  : 'Enable YOLO'}
          </button>
        </div>
      )}
      <div>
        <h4>Live sharing</h4>
        {s.shares
          .filter((x) => x.owner === id || x.target === id)
          .map((x) => (
            <Sharing key={x.id} share={x} />
          ))}
      </div>
      {!s.policy.sharing ? (
        <small>Sharing is blocked in this profile.</small>
      ) : keys.length && targets.length ? (
        <div className="form">
          <label>
            Saved key
            <select value={key} onChange={(e) => choose(e.target.value)}>
              <option value="">Select a key</option>
              {keys.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Receiving app
            <select value={target} onChange={(e) => to(e.target.value)}>
              <option value="">Select an app</option>
              {targets.map((a) => (
                <option key={a.id} value={a.id}>
                  {display(a).name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={!key || !target}
            onClick={async () => {
              await call('share', { owner: id, target, key, write: false })
              to('')
              choose('')
            }}
          >
            Share read-only
          </button>
        </div>
      ) : (
        <small>Save data in this app and install another app to start sharing.</small>
      )}
    </div>
  )
}
export function Connections({ permissions }: { permissions: boolean }) {
  const { s, pop } = useLab(),
    [tab, pick] = useState(permissions ? 'Permissions' : 'Agents')
  return (
    <main className="scroll">
      <div className="page manage">
        <Heading title="Connections">
          <button className="secondary" disabled={s.discovering} onClick={() => call('refresh', null)}>
            {s.discovering ? <Spin /> : <RefreshCw />}Refresh
          </button>
        </Heading>
        <div className="tabs">
          {['Agents', 'Services', 'Permissions', 'Sharing'].map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => pick(t)}>
              {t}
            </button>
          ))}
        </div>
        {tab === 'Agents' ? (
          <>
            <p className="sectionHint">
              Local accounts for {s.policy.profile}. A successful turn verifies the selected route for
              this session. Quotas can change.
            </p>
            {providers.map((id) => (
              <AgentRow key={id} id={id} />
            ))}
          </>
        ) : tab === 'Services' ? (
          <Servers />
        ) : tab === 'Permissions' ? (
          available(s).length ? (
            available(s).map((p) => (
              <div className="row" key={p.id}>
                <Art m={display(p)} />
                <div className="grow">
                  <b>{display(p).name}</b>
                  <small>
                    {s.grants.filter((g) => g.appId === p.id).length} permissions ·{' '}
                    {s.yolo.includes(p.id)
                      ? 'YOLO on'
                      : everyday(p, s.policy)
                        ? 'Everyday access'
                        : 'Ask first'}
                  </small>
                </div>
                <button className="secondary" onClick={() => pop('permissions', p.id)}>
                  Manage
                </button>
              </div>
            ))
          ) : (
            <Empty icon={ShieldCheck} title="No permissions yet">
              Review access here after creating an app.
            </Empty>
          )
        ) : s.shares.length ? (
          s.shares.map((x) => <Sharing key={x.id} share={x} />)
        ) : (
          <Empty icon={ArrowRight} title="No shared data">
            Share individual storage keys from an app’s permissions.
          </Empty>
        )}
      </div>
    </main>
  )
}
function JobRow({ j }: { j: Job }) {
  const { s, go } = useLab(),
    app = s.projects.find((p) => p.id === j.appId)
  const run = (action: 'run' | 'cancel' | 'toggle' | 'remove') => call('job', { id: j.id, action })
  return (
    <div className="row">
      <Clock3 size={18} />
      <div className="grow">
        <b>{j.name}</b>{' '}
        <span className="tag">
          {j.blocked ? 'Needs approval' : j.busy ? 'Running' : j.enabled ? 'Enabled' : 'Paused'}
        </span>
        <small>
          {app?.manifest.name} · {actionName('tool/' + j.server + '/' + j.tool)} ·{' '}
          {j.trigger === 'interval' ? 'Every ' + j.minutes + ' min' : j.trigger}
          {j.last ? ' · Last ' + date(j.last) : ''}
        </small>
        {j.error && <p className="errorText">{j.error}</p>}
      </div>
      <div className="actions">
        <Glyph label="Open Studio" icon={ArrowUpRight} onClick={() => go('Studio', j.appId)} />
        {j.busy ? (
          <button onClick={() => run('cancel')}>
            <Square />
            Stop
          </button>
        ) : (
          !j.blocked && (
            <>
              <button className="secondary" onClick={() => run('run')}>
                <Play />
                {j.error ? 'Retry' : 'Run now'}
              </button>
              <Glyph
                icon={j.enabled ? Pause : Play}
                label={j.enabled ? 'Pause job' : 'Resume job'}
                onClick={() => run('toggle')}
              />
            </>
          )
        )}
        <Glyph icon={Trash2} label="Remove job" onClick={() => run('remove')} />
      </div>
    </div>
  )
}
function EventRow({ x }: { x: Entry }) {
  const { s, go } = useLab(),
    p = available(s).find((p) => p.id === x.appId)
  const active = x.kind === 'running',
    failed = x.kind === 'error'
  const retry = async () => {
    if (!p) return
    if (x.job && s.jobs.some((j) => j.id === x.job)) {
      await call('job', { id: x.job, action: 'run' })
      return
    }
    if (x.turn) {
      const m = (await call('studio', { id: p.id, limit: 500 })).messages.find((m) => m.id === x.turn)
      if (m && !p.input.text && !p.input.media.length && !p.input.selection)
        await call('draft', {
          id: p.id,
          input: { text: m.request.text, media: m.request.media, selection: m.request.selection },
        })
    }
    go('Studio', p.id)
  }
  return (
    <div className="row event">
      {active ? <Spin /> : p ? <Art m={display(p)} size={33} /> : <Pulse size={18} />}
      <div className="grow">
        <b>{x.title}</b>
        <small>
          {date(x.at)} {p ? ' · ' + p.manifest.name : ''}
        </small>
        {!!x.detail && (
          <details open={failed}>
            <summary>Details</summary>
            <pre className="log">{x.detail}</pre>
          </details>
        )}
      </div>
      {p && (
        <div className="actions">
          {active && x.turn && (
            <button className="secondary" onClick={() => call('cancel', p.id)}>
              <Square />
              Stop
            </button>
          )}
          {failed && (x.turn || x.job) && (
            <button className="secondary" onClick={retry}>
              {x.job ? 'Retry' : 'Review & retry'}
            </button>
          )}
          <Glyph icon={ArrowUpRight} label="Open in Studio" onClick={() => go('Studio', p.id)} />
        </div>
      )}
      {failed && <Glyph icon={X} label="Dismiss failure" onClick={() => call('dismiss', x.id)} />}
    </div>
  )
}
export function Activity() {
  const { s } = useLab()
  const failures = s.activity.filter((x) => x.kind === 'error'),
    active = s.activity.filter((x) => x.kind === 'running'),
    rest = s.activity.filter((x) => !['error', 'running'].includes(x.kind))
  return (
    <main className="scroll">
      <div className="page manage">
        <Heading title="Activity">
          <small>
            {s.policy.profile} · {active.length + s.jobs.filter((j) => j.busy).length} running
          </small>
        </Heading>
        {!!s.approvals.length && (
          <section className="group">
            <h2>Approvals</h2>
            {s.approvals.map((a) => (
              <Approve key={a.id} a={a} />
            ))}
          </section>
        )}
        {!!failures.length && (
          <section className="group">
            <h2>Needs attention</h2>
            {failures.map((x) => (
              <EventRow key={x.id} x={x} />
            ))}
          </section>
        )}
        {!!active.length && (
          <section className="group">
            <h2>Running</h2>
            {active.map((x) => (
              <EventRow key={x.id} x={x} />
            ))}
          </section>
        )}
        {!!s.jobs.length && (
          <section className="group">
            <h2>Background jobs</h2>
            {s.jobs.map((j) => (
              <JobRow key={j.id} j={j} />
            ))}
          </section>
        )}
        {rest.length ? (
          <section className="group">
            <h2>Recent activity</h2>
            {rest.map((x) => (
              <EventRow key={x.id} x={x} />
            ))}
          </section>
        ) : !s.approvals.length && !active.length && !failures.length && !s.jobs.length ? (
          <Empty icon={Check} title="All caught up">
            Requests, approvals and background jobs appear here.
          </Empty>
        ) : null}
      </div>
    </main>
  )
}
function Updates() {
  const { s } = useLab()
  const u = s.update
  if (!u) return null
  const working = ['checking', 'downloading', 'starting'].includes(u.status)
  const ready = u.status === 'ready'
  const available = u.status === 'available'
  const message = {
    idle: s.settings.updateCheckedAt
      ? 'Last checked ' + new Date(s.settings.updateCheckedAt).toLocaleString()
      : 'Stable releases from GitHub',
    checking: 'Checking GitHub…',
    current: 'You’re up to date.',
    available: 'Version ' + u.version + ' is available. You can keep working during the download.',
    downloading:
      u.percent === 100 ? 'Verifying installer…' : 'Downloading ' + u.version + ' · ' + u.percent + '%',
    ready:
      'Version ' +
      u.version +
      ' verified. Save your work and quit Work if open. Choose Update in setup, then Open Lab.',
    starting: 'Verifying and opening setup…',
    error: '',
  }[u.status]
  return (
    <section className="group">
      <h2>Lab updates</h2>
      <div className="row">
        <div className="grow" aria-live="polite">
          <b>Artifacts Lab {s.version}</b>
          <small>{message}</small>
          {u.error && <p className="warn">{u.error}</p>}
        </div>
        <button className="secondary" onClick={() => call('labUpdate', 'notes')}>
          Release notes
        </button>
        <button
          className={ready || available ? 'primary' : 'secondary'}
          disabled={working}
          onClick={() => call('labUpdate', ready ? 'install' : available ? 'download' : 'check')}
        >
          {ready
            ? 'Quit & open setup'
            : available
              ? 'Download update'
              : working
                ? 'Please wait…'
                : 'Check for updates'}
        </button>
      </div>
      <label className="row">
        <div className="grow">
          <b>Check automatically</b>
          <small>Check GitHub daily. You decide when to download and install.</small>
        </div>
        <input
          type="checkbox"
          checked={s.settings.autoUpdates !== false}
          onChange={(e) => call('settings', { autoUpdates: e.target.checked })}
        />
      </label>
    </section>
  )
}
function DevelopmentPicker() {
  const { s } = useLab()
  const id = s.settings.preferred,
    agent = s.agents.find((a) => a.id === id)
  const models = agent?.models || [],
    saved = s.settings.developmentModels?.[id]
  const current = selectedModel(agent, saved)
  const fallback = selectedModel(agent)
  return (
    <div className="row development">
      <div className="grow">
        <b>New apps in Studio</b>
        <small>Each agent remembers its model. Existing projects keep their choices.</small>
      </div>
      <div className="form">
        <label>
          Development agent
          <select
            aria-label="Default agent"
            disabled={!s.policy.providers.length}
            value={id}
            onChange={(e) => call('settings', { preferred: e.target.value as Provider })}
          >
            {providers.map((p) => (
              <option disabled={!s.policy.providers.includes(p)} value={p} key={p}>
                {names[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Development model
          <select
            aria-label="Development model"
            disabled={!s.policy.providers.includes(id) || (!models.length && !saved)}
            value={saved || ''}
            onChange={(e) => call('settings', { developmentModels: { [id]: e.target.value } })}
          >
            <option value="">
              {fallback
                ? 'Default · ' + fallback.name
                : s.discovering
                  ? 'Checking models…'
                  : 'No models available'}
            </option>
            {saved && !current && (
              <option value={saved} disabled>
                {saved} · Unavailable
              </option>
            )}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        {current && <Route r={developmentRoute(s.settings)} />}
        {saved && !current && !s.discovering && (
          <small className="warn">Choose a new model before sending.</small>
        )}
        {agent?.issue && <small className="warn">{agent.issue}</small>}
      </div>
    </div>
  )
}
export function Settings() {
  const { s, pop } = useLab(),
    policy = s.policy
  const archived = s.projects.filter((x) => x.archived)
  return (
    <main className="scroll">
      <div className="page manage">
        <Heading title="Settings">
          <button className="secondary" onClick={() => pop('profile')}>
            Switch profile
          </button>
        </Heading>
        <Updates />
        <section className="group">
          <h2>{policy.profile}</h2>
          <div className="row">
            <div>
              <b>Appearance</b>
              <small>Lab and installed apps</small>
            </div>
            <div className="segments">
              {(['System', 'Light', 'Dark'] as const).map((x) => (
                <button
                  key={x}
                  aria-pressed={s.settings.theme === x}
                  className={s.settings.theme === x ? 'selected' : ''}
                  onClick={() => call('settings', { theme: x })}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
          <DevelopmentPicker />
          <div className="row">
            <div className="grow">
              <b>AI inside installed apps</b>
              <small>
                Separate from the development agent. Only connections that support runtime AI appear
                here.
              </small>
            </div>
            <RuntimePicker />
          </div>
          <label className="row">
            <b>Desktop shortcut by default</b>
            <input
              type="checkbox"
              checked={s.settings.desktop}
              onChange={(e) => call('settings', { desktop: e.target.checked })}
            />
          </label>
          <label className="row">
            <b>Notify on failure or approval</b>
            <input
              type="checkbox"
              checked={s.settings.notifications}
              onChange={(e) => call('settings', { notifications: e.target.checked })}
            />
          </label>
        </section>
        <LocalSettings />
        {!!archived.length && (
          <section className="group">
            <h2>Archived apps</h2>
            {archived.map((p) => (
              <div key={p.id} className="row">
                <Art m={display(p)} />
                <b className="grow">{display(p).name}</b>
                <button className="secondary" onClick={() => call('recover', p.id)}>
                  <ArchiveRestore />
                  Restore
                </button>
                <Glyph
                  icon={Trash2}
                  label="Delete permanently"
                  onClick={() => call('remove', { id: p.id, erase: true })}
                />
              </div>
            ))}
          </section>
        )}
        <div className="row">
          <div className="grow">
            <b>
              Artifacts Lab {s.version} · {s.build}
            </b>
            <small>
              Closing this window leaves jobs running in the tray. Quit stops this profile and its apps.
            </small>
          </div>
          <button className="secondary" onClick={() => call('quit', null)}>
            <Power />
            Quit {policy.profile}
          </button>
        </div>
      </div>
    </main>
  )
}
