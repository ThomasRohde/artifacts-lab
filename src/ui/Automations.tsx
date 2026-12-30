import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Clock3,
  Workflow,
  Plus,
  ChevronRight,
  Pause,
  Play,
  Square,
  Trash2,
  PencilLine,
  Check,
  CircleDot,
  ShieldCheck,
  ArrowLeft,
  RefreshCw,
  Split,
  Power,
} from 'lucide-react'
import {
  describeTrigger,
  supportsTrigger,
  nextTime,
  polled,
  type Condition,
  type Execution,
  type Flow,
  type Recipe,
  type Step,
  type Trigger,
  type Control,
} from '../shared/workflow'
import { operators, triggerKinds } from '../contracts/automation'
import { catalogue, contracts } from '../contracts/catalog'
import { declared } from '../contracts/manifest'
import { Art, Heading, Glyph, Empty, call, date, useLab, display } from './common'
import { Approve } from './Dialogs'
import { InputFields } from './Inputs'
import './automation.css'
const choices: Record<Trigger['type'], string> = {
  manual: 'On demand',
  once: 'On a date',
  daily: 'Daily or weekdays',
  interval: 'Time interval',
  startup: 'Lab starts',
  open: 'Application opens',
  login: 'Windows sign-in',
  resume: 'Windows wakes',
  unlock: 'PC unlocks',
  event: 'Application event',
  file: 'File contents change',
  folder: 'Folder changes',
  dataset: 'Shared data changes',
  newData: 'New service data',
  threshold: 'Threshold crossed',
}
const initial = (type: Trigger['type']): Trigger =>
  type === 'once'
    ? { type, at: '' }
    : type === 'daily'
      ? { type, at: '07:30', weekdays: true }
      : type === 'event'
        ? { type, event: 'updated' }
        : type === 'threshold'
          ? { type, path: 'value', above: 80, minutes: 15 }
          : type === 'interval' || polled({ type })
            ? { type, minutes: 15 }
            : { type }
const nameOf = (id: string) => catalogue.get(id)?.name || id
const running = (run?: Execution) => !!run && !run.end
const control = (id: string, action: Control) => call('automation', { id, action })
function Timing({ t, change }: { t: Trigger; change: (v: Trigger) => void }) {
  const { s } = useLab()
  let next, issue
  try {
    next = nextTime(t)
  } catch (e) {
    issue = (e as Error).message
  }
  return (
    <div className="timing">
      <div className="line">
        <Clock3 />
        <b>When</b>
      </div>
      <div className="line">
        <select
          aria-label="Trigger"
          value={t.type}
          onChange={(e) => change(initial(e.target.value as Trigger['type']))}
        >
          {triggerKinds
            .filter((k) => supportsTrigger(s.policy.profile, k))
            .map((k) => (
              <option key={k} value={k}>
                {choices[k]}
              </option>
            ))}
        </select>
        {t.type === 'once' && (
          <input
            aria-label="Date and time"
            type="datetime-local"
            value={t.at}
            onChange={(e) => change({ ...t, at: e.target.value })}
          />
        )}
        {t.type === 'daily' && (
          <>
            <input
              aria-label="Time"
              type="time"
              value={t.at}
              onChange={(e) => change({ ...t, at: e.target.value })}
            />
            <label>
              <input
                type="checkbox"
                checked={!!t.weekdays}
                onChange={(e) => change({ ...t, weekdays: e.target.checked })}
              />
              Weekdays only
            </label>
          </>
        )}
        {(polled(t) || t.type === 'interval') && (
          <label>
            Every{' '}
            <input
              type="number"
              min={1}
              value={t.minutes || 15}
              onChange={(e) => change({ ...t, minutes: Number(e.target.value) })}
            />{' '}
            min
          </label>
        )}
        {t.type === 'event' && (
          <input
            aria-label="Event name"
            value={t.event}
            onChange={(e) => change({ ...t, event: e.target.value })}
          />
        )}
      </div>
      {polled(t) && (
        <>
          <p>
            The first step checks for changes. Choose a free read
            {t.type === 'folder'
              ? ' such as List a folder'
              : t.type === 'dataset'
                ? ' such as Read a dataset'
                : ''}
            . Later steps run only after a change.
          </p>
          <div className="line">
            <input
              placeholder="Field path in first result"
              aria-label="Watched field"
              value={t.path || ''}
              onChange={(e) => change({ ...t, path: e.target.value })}
            />
            {t.type === 'threshold' && (
              <>
                <select
                  aria-label="Direction"
                  value={t.above != null ? 'above' : 'below'}
                  onChange={(e) => {
                    const v = t.above ?? t.below ?? 0
                    change({ type: t.type, path: t.path, minutes: t.minutes, [e.target.value]: v })
                  }}
                >
                  <option value="above">Rises above</option>
                  <option value="below">Drops below</option>
                </select>
                <input
                  type="number"
                  aria-label="Threshold"
                  value={t.above ?? t.below ?? 0}
                  onChange={(e) =>
                    change({ ...t, [t.above != null ? 'above' : 'below']: Number(e.target.value) })
                  }
                />
              </>
            )}
          </div>
        </>
      )}
      {next && (
        <>
          <small>Next · {new Date(next).toLocaleString()} · Local time</small>
          <label>
            If missed
            <select
              value={t.missed || 'latest'}
              onChange={(e) => change({ ...t, missed: e.target.value as Trigger['missed'] })}
            >
              <option value="latest">Run once on return</option>
              <option value="skip">Skip missed runs</option>
            </select>
          </label>
        </>
      )}
      {t.type === 'login' && !s.login.enabled && (
        <p className="warn">Enable start at sign-in to use this trigger.</p>
      )}
      {issue && <p className="warn">{issue}</p>}
    </div>
  )
}
function Branch({ step: s, change }: { step: Step; change: (x: Step) => void }) {
  const c = s.when || s.unless,
    mode = s.when ? 'when' : s.unless ? 'unless' : ''
  const set = (v: Condition) => change({ ...s, [mode]: v })
  return (
    <div className="line">
      <Split />
      <select
        aria-label="Condition"
        value={mode}
        onChange={(e) => {
          const v = e.target.value,
            x = { ...s }
          delete x.when
          delete x.unless
          change(v ? { ...x, [v]: c || { path: 'event.value', op: '>', value: 0 } } : x)
        }}
      >
        <option value="">Always run</option>
        <option value="when">Only when</option>
        <option value="unless">Unless</option>
      </select>
      {c && (
        <>
          <input
            aria-label="Result path"
            value={c.path}
            onChange={(e) => set({ ...c, path: e.target.value })}
          />
          <select
            aria-label="Comparison"
            value={c.op}
            onChange={(e) => set({ ...c, op: e.target.value as Condition['op'] })}
          >
            {operators.map((op) => (
              <option key={op}>{op}</option>
            ))}
          </select>
          {c.op !== 'exists' && (
            <input
              aria-label="Compare to"
              value={String(c.value ?? '')}
              onChange={(e) => {
                const value = e.target.value
                set({
                  ...c,
                  value: /^-?\d+(\.\d+)?$/.test(value)
                    ? Number(value)
                    : ['true', 'false'].includes(value)
                      ? value === 'true'
                      : value,
                })
              }}
            />
          )}
        </>
      )}
    </div>
  )
}
function Editor({ f, done }: { f?: Flow; done: (id?: string) => void }) {
  const { s, toast } = useLab()
  const apps = s.projects.filter(
    (p) => !p.archived && p.installed?.manifest.sdkVersion === 2 && p.installed.manifest.background,
  )
  const [app, setApp] = useState(f?.appId || apps[0]?.id || ''),
    [issue, setIssue] = useState(''),
    [active, select] = useState(0),
    [saving, busy] = useState(false)
  const [recipe, set] = useState<Recipe>(() =>
    f
      ? {
          name: f.name,
          trigger: f.trigger,
          steps: f.steps,
          budget: f.budget,
          timeout: f.timeout,
          meteredCalls: f.meteredCalls,
        }
      : { name: '', trigger: initial('daily'), steps: [] },
  )
  const manifest = apps.find((p) => p.id === app)?.installed?.manifest
  const ops = contracts
    .filter(
      (c) =>
        c.background &&
        manifest &&
        declared(manifest, c) &&
        !s.capabilities.find((x) => x.id === c.id)?.blocked,
    )
    .sort((a, b) => a.name.localeCompare(b.name))
  const steps = recipe.steps
  function replace(i: number, step: Step) {
    set({ ...recipe, steps: steps.map((v, j) => (j === i ? step : v)) })
  }
  function move(i: number, delta: number) {
    const next = [...steps]
    next.splice(i + delta, 0, next.splice(i, 1)[0])
    set({ ...recipe, steps: next })
    select(i + delta)
  }
  async function save() {
    if (document.querySelector('.labFields [role=alert]'))
      return setIssue('Check the input fields above.')
    busy(true)
    try {
      const clean = JSON.parse(JSON.stringify(recipe))
      const id = await call('saveFlow', { appId: app, recipe: clean, id: f?.id })
      toast('Automation saved. Sensitive steps ask in Activity.')
      done(id)
    } catch (e) {
      setIssue((e as Error).message)
    } finally {
      busy(false)
    }
  }
  return (
    <div className="flowEditor">
      <div className="line">
        <button onClick={() => done()}>
          <ArrowLeft />
          Cancel
        </button>
        <div className="grow" />
        <button
          className="primary"
          onClick={save}
          disabled={!manifest || !recipe.name.trim() || !steps.length || saving}
        >
          <Check />
          Save automation
        </button>
      </div>
      {issue && (
        <p className="warn" role="alert">
          {issue}
        </p>
      )}
      <div className="group">
        <div className="line">
          <input
            aria-label="Automation name"
            placeholder="Name this automation"
            className="grow flowName"
            value={recipe.name}
            maxLength={128}
            onChange={(e) => set({ ...recipe, name: e.target.value })}
          />
          <select
            aria-label="Run for app"
            disabled={!!f}
            value={app}
            onChange={(e) => {
              setApp(e.target.value)
              set({ ...recipe, steps: [] })
            }}
          >
            {apps.map((a) => (
              <option key={a.id} value={a.id}>
                {display(a).name}
              </option>
            ))}
          </select>
        </div>
        <Timing t={recipe.trigger} change={(trigger) => set({ ...recipe, trigger })} />
      </div>
      <div className="flowPath">
        {steps.map((step, i) => {
          const d = catalogue.get(step.capability)!,
            change = (v: Step) => replace(i, v)
          const refs = [
            'run.date',
            'run.at',
            'run.id',
            'event',
            ...steps
              .slice(0, i)
              .flatMap((prev) => [
                prev.id,
                ...Object.keys(catalogue.get(prev.capability)?.output.properties || {}).map(
                  (k) => prev.id + '.' + k,
                ),
              ]),
          ]
          return (
            <section className="flowStep" key={i + ':' + step.capability}>
              <div className="line">
                <span className="node">{i + 1}</span>
                <button
                  aria-expanded={active === i}
                  className="grow"
                  onClick={() => select(active === i ? -1 : i)}
                >
                  <b>{d.name}</b> <small>{step.id}</small>
                  <ChevronRight />
                </button>
                <Glyph icon={ArrowUp} disabled={!i} label="Move earlier" onClick={() => move(i, -1)} />
                <Glyph
                  icon={ArrowDown}
                  disabled={i === steps.length - 1}
                  label="Move later"
                  onClick={() => move(i, 1)}
                />
                <Glyph
                  icon={Trash2}
                  label="Remove step"
                  onClick={() => {
                    set({ ...recipe, steps: steps.filter((_, j) => j !== i) })
                    select(-1)
                  }}
                />
              </div>
              {active === i && (
                <div className="stepFields">
                  <p>
                    {d.description}{' '}
                    <b>
                      {d.access === 'private' ? 'Private to this app' : 'Separate background approval'}
                      {d.billing !== 'none' ? ' · Review billing' : ''}
                    </b>
                  </p>
                  <label>
                    Result name{' '}
                    <input value={step.id} onChange={(e) => change({ ...step, id: e.target.value })} />
                  </label>
                  <InputFields
                    def={d}
                    value={step.input || {}}
                    onChange={(input) => change({ ...step, input })}
                    refs={refs}
                  />
                  <Branch step={step} change={change} />
                  <div className="line">
                    <label>
                      <input
                        type="checkbox"
                        checked={!!step.confirm}
                        onChange={(e) => change({ ...step, confirm: e.target.checked })}
                      />
                      Ask every time
                    </label>
                    <label>
                      Timeout{' '}
                      <input
                        type="number"
                        min="1"
                        max="300"
                        value={step.timeout || 120}
                        onChange={(e) => change({ ...step, timeout: Number(e.target.value) })}
                      />
                      sec
                    </label>
                    {d.effect === 'read' && d.billing === 'none' && (
                      <>
                        <label>
                          Retries{' '}
                          <input
                            type="number"
                            min={0}
                            max={3}
                            value={step.retries || 0}
                            onChange={(e) => change({ ...step, retries: Number(e.target.value) })}
                          />
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={!!step.optional}
                            onChange={(e) => change({ ...step, optional: e.target.checked })}
                          />
                          Continue if unavailable
                        </label>
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
          )
        })}
      </div>
      <div className="line addStep">
        <Plus />
        <select
          aria-label="Add a step"
          value=""
          disabled={steps.length >= 16}
          onChange={(e) => {
            const d = catalogue.get(e.target.value)!
            let i = steps.length + 1
            while (steps.some((x) => x.id === 'step' + i)) i++
            select(steps.length)
            set({ ...recipe, steps: [...steps, { id: 'step' + i, capability: d.id, input: d.example }] })
          }}
        >
          <option value="" disabled>
            Add a step
          </option>
          {ops.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <small>Only operations declared by this app and allowed in the background.</small>
      </div>
      <details className="group">
        <summary>
          Run limits · {recipe.timeout || 300}s · {recipe.meteredCalls || 0} paid requests
        </summary>
        <div className="line">
          <label>
            Time{' '}
            <input
              type="number"
              min="1"
              max="600"
              value={recipe.timeout || 300}
              onChange={(e) => set({ ...recipe, timeout: Number(e.target.value) })}
            />
            sec
          </label>
          <label>
            Attempts{' '}
            <input
              type="number"
              min="1"
              max="48"
              value={recipe.budget || 32}
              onChange={(e) => set({ ...recipe, budget: Number(e.target.value) })}
            />
          </label>
          <label>
            Paid requests{' '}
            <input
              type="number"
              min="0"
              max="3"
              value={recipe.meteredCalls || 0}
              onChange={(e) => set({ ...recipe, meteredCalls: Number(e.target.value) })}
            />
          </label>
        </div>
      </details>
      {steps.length > 0 && (
        <button className="primary" disabled={!recipe.name.trim() || saving} onClick={save}>
          Save automation
        </button>
      )}
    </div>
  )
}

function Run({ r }: { r: Execution }) {
  return (
    <details className="past" open={!r.end || r.state === 'Failed' || r.state === 'Interrupted'}>
      <summary>
        <span className={'runTag ' + r.state}>{r.state}</span> {date(r.at)} · {r.trigger} ·{' '}
        {r.steps.length} steps {r.end ? ' · ' + ((r.end - r.at) / 1000).toFixed(1) + 's' : ''}
      </summary>
      {r.issue && <p>{r.issue}</p>}
      {r.steps.map((st) => (
        <div key={st.id} className="trace">
          <CircleDot />
          {nameOf(st.capability)}
          <small>
            {st.state} {st.issue} {st.attempts > 1 ? ' · ' + st.attempts + ' attempts' : ''}
          </small>
        </div>
      ))}
      {!!r.end &&
        ['Failed', 'Cancelled', 'Interrupted'].includes(r.state) &&
        !r.dispatched &&
        !r.retried &&
        r.trigger !== 'event' && (
          <button onClick={() => control(r.id, 'retry')}>
            <RefreshCw />
            Retry
          </button>
        )}
    </details>
  )
}
export function Automations({ initial }: { initial?: string }) {
  const { s, go } = useLab(),
    [selected, pick] = useState(initial || ''),
    [editing, edit] = useState(false),
    [remove, ask] = useState('')
  const f = s.flows.find((x) => x.id === selected) || (selected === 'new' ? undefined : s.flows[0])
  const app = s.projects.find((p) => p.id === f?.appId)
  const eligible = s.projects.filter((p) => !p.archived && p.installed?.manifest.background)
  const runs = s.executions.filter((e) => e.flow === f?.id),
    busy = running(runs[0]),
    work = s.policy.profile === 'Work',
    allowed = s.policy.background
  const proposals = s.approvals.filter((a) => a.job === f?.id && a.background)
  const incident = f && s.issues.find((i) => i.flow === f.id && i.severity !== 'approval')
  return (
    <main className="scroll">
      <div className="page manage automation">
        <Heading title={editing ? (f ? 'Edit automation' : 'New automation') : 'Automations'}>
          {!editing && !!eligible.length && allowed && (
            <button
              className="primary"
              onClick={() => {
                pick('new')
                edit(true)
              }}
            >
              <Plus />
              New automation
            </button>
          )}
        </Heading>
        {editing ? (
          <Editor
            f={f}
            done={(id) => {
              pick(id || f?.id || '')
              edit(false)
            }}
          />
        ) : (
          <>
            <div className="hostInfo">
              <Power />
              <div className="grow">
                <b>
                  {s.build === 'Work' ? 'Browser' : s.policy.profile} ·{' '}
                  {allowed
                    ? work
                      ? 'Local server running'
                      : 'Tray host running'
                    : 'Background work disabled'}
                </b>
                <small>
                  {allowed
                    ? work
                      ? 'Approved jobs continue after you close the tab. Press Ctrl+C in the terminal to stop Lab.'
                      : 'Close the window to keep running. Quit from the tray to stop.'
                    : 'This profile cannot schedule work.'}
                </small>
              </div>
              {s.login.available && (
                <label>
                  <input
                    type="checkbox"
                    checked={s.login.enabled}
                    onChange={(e) => call('startup', e.target.checked)}
                  />
                  Start at Windows sign-in
                </label>
              )}
            </div>
            {!s.flows.length ? (
              <div className="group">
                <Empty
                  icon={Workflow}
                  title={eligible.length ? 'Build a routine' : 'Start with a background-enabled app'}
                >
                  {eligible.length
                    ? 'Choose a trigger, add steps and review each permission on the first run.'
                    : 'Install an app with background access to schedule a task or respond to a change.'}
                </Empty>
                <div className="line">
                  <button
                    className="secondary"
                    onClick={() => go(eligible.length ? 'Activity' : 'Library')}
                  >
                    {eligible.length ? 'Open Activity' : 'Open Library'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flowGrid">
                <div className="flowList">
                  {s.flows.map((x) => (
                    <button
                      key={x.id}
                      aria-pressed={x === f}
                      onClick={() => {
                        pick(x.id)
                        ask('')
                      }}
                    >
                      <Art size={30} m={s.projects.find((p) => p.id === x.appId)?.installed?.manifest} />
                      <div>
                        <b>{x.name}</b>
                        <small>{x.enabled ? describeTrigger(x.trigger) : 'Paused'}</small>
                      </div>
                      <i
                        className={
                          s.issues.find((i) => i.flow === x.id)?.severity ?? (x.enabled ? 'on' : '')
                        }
                      />
                    </button>
                  ))}
                </div>
                {f && app && (
                  <div className="flowDetail">
                    {proposals.map((a) => (
                      <div key={a.id} className="group">
                        <Approve a={a} />
                      </div>
                    ))}
                    <section className="group">
                      <div className="line">
                        <Art size={38} m={display(app)} />
                        <div className="grow">
                          <small>
                            {display(app).name} · {f.enabled ? 'Enabled' : 'Paused'}
                          </small>
                          <h2>{f.name}</h2>
                        </div>
                        <Glyph
                          icon={PencilLine}
                          label="Edit automation"
                          disabled={busy || !allowed}
                          onClick={() => edit(true)}
                        />
                        <Glyph
                          icon={Trash2}
                          label="Remove automation"
                          disabled={busy}
                          onClick={() => ask(f.id)}
                        />
                      </div>
                      {remove === f.id && (
                        <div className="line">
                          <p>Delete this schedule and its background permissions?</p>
                          <button onClick={() => ask('')}>Cancel</button>
                          <button
                            className="danger"
                            onClick={async () => {
                              await control(f.id, 'remove')
                              ask('')
                              pick('')
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      {incident && (
                        <p className="warn">
                          {incident.impact} {incident.next}{' '}
                          <button
                            className="link"
                            onClick={() => go('Activity', f.appId, 'issue:' + incident.id)}
                          >
                            View issue
                          </button>
                        </p>
                      )}
                      <div className="flowPath">
                        <div className="pathRow">
                          <span className="node">
                            <CalendarClock />
                          </span>
                          <div>
                            <b>{describeTrigger(f.trigger)}</b>
                            <small>
                              {f.enabled && f.next
                                ? 'Next · ' + new Date(f.next).toLocaleString()
                                : f.enabled
                                  ? 'Waiting for trigger'
                                  : 'Run manually or resume'}
                            </small>
                          </div>
                        </div>
                        {f.steps.map((st, i) => {
                          const d = catalogue.get(st.capability)
                          return (
                            <div key={st.id} className="pathRow">
                              <span className="node">{i + 1}</span>
                              <div className="grow">
                                <b>{nameOf(st.capability)}</b>
                                <small>
                                  {st.when || st.unless ? 'Conditional · ' : ''}
                                  {st.confirm
                                    ? 'Ask every time'
                                    : d?.access === 'private'
                                      ? 'Private to ' + display(app).name
                                      : 'Background permission'}{' '}
                                  · {st.id}
                                </small>
                              </div>
                              {runs[0]?.steps[i]?.state === 'Done' ? (
                                <Check className="ok" />
                              ) : st.confirm ? (
                                <ShieldCheck />
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                      <div className="line">
                        <button
                          className="primary"
                          disabled={!allowed}
                          onClick={() => control(f.id, busy ? 'cancel' : 'run')}
                        >
                          {busy ? (
                            <>
                              <Square />
                              Stop
                            </>
                          ) : (
                            <>
                              <Play />
                              Run now
                            </>
                          )}
                        </button>
                        <button
                          className="secondary"
                          disabled={!allowed}
                          onClick={() => control(f.id, f.enabled ? 'pause' : 'resume')}
                        >
                          {f.enabled ? (
                            <>
                              <Pause />
                              Pause
                            </>
                          ) : (
                            <>
                              <Play />
                              Resume
                            </>
                          )}
                        </button>
                        <button onClick={() => go('Connections', undefined, 'permissionsList')}>
                          <ShieldCheck />
                          Access
                        </button>
                        <small>
                          {f.meteredCalls ? 'Up to ' + f.meteredCalls + ' paid calls' : 'No paid calls'}
                        </small>
                      </div>
                    </section>
                    <section className="group">
                      <div className="line">
                        <Clock3 />
                        <b>Run history</b>
                        <div className="grow" />
                        <small>{runs.length ? 'Latest ' + runs.length : 'No runs yet'}</small>
                      </div>
                      {runs.slice(0, 30).map((r) => (
                        <Run key={r.id} r={r} />
                      ))}
                    </section>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
