import { BrowserInstall } from './BrowserInstall'
import { PcHistory, hasPc } from './PcAccess'
import { ServiceHub } from './ServiceHub'
import { Published, FileAccess } from './Published'
import { useState } from 'react'
import {
  LockKeyhole,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  KeyRound,
  Clock3,
  Power,
  ArchiveRestore,
  Server,
  ExternalLink,
} from 'lucide-react'
import { developmentRoute, selectedModel, names, providers, type Provider } from '../shared/agent'
import type { Project, Job } from '../shared/types'
import {
  actionName,
  useLab,
  Art,
  call,
  AgentIcon,
  CopilotAction,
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
import './manage.css'
function Secret() {
  const { s } = useLab(),
    [open, show] = useState(false),
    [name, label] = useState('Personal API'),
    [model, choose] = useState(''),
    [error, fail] = useState(''),
    [remove, clear] = useState(false)
  if (s.policy.profile !== 'Personal')
    return s.key ? (
      <div className="well">
        <b>Copilot · OpenAI API · Studio only</b>
        <Route r={{ provider: 'copilot', keyId: s.key.id, model: s.key.model }} />
        <small>
          Metered separately. Select it in the agent picker. Stop the server to release the key.
        </small>
      </div>
    ) : null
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
function BrowserCopilot() {
  const { s } = useLab()
  const cli = s.localCopilot!
  const a = s.agents.find((x) => x.id === 'copilot')
  const [review, setReview] = useState<string>()
  return (
    <section className="group browserCli">
      <div className="line">
        <AgentIcon id="copilot" />
        <div className="grow">
          <h3>GitHub Copilot</h3>
          <small>
            {a?.identity || (cli.path ? 'Copilot CLI found on this PC' : 'Copilot CLI not found')}
          </small>
        </div>
        {s.discovering ? (
          <span className="inline">
            <Spin /> Checking Copilot…
          </span>
        ) : a?.available ? (
          <span className="tag good">
            Ready · {a.models.length} {a.models.length === 1 ? 'model' : 'models'}
          </span>
        ) : a?.identity && a.models.length ? (
          <span className="tag">
            Signed in · {a.models.length} {a.models.length === 1 ? 'model' : 'models'}
          </span>
        ) : cli.path && !cli.remembered ? (
          <CopilotAction action="connect" label="Use my Copilot CLI" primary />
        ) : null}
        {cli.remembered && <CopilotAction action="disconnect" label="Disconnect" />}
      </div>
      {!cli.path ? (
        <p>
          Install{' '}
          <a
            href="https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli"
            target="_blank"
            rel="noreferrer"
          >
            GitHub Copilot CLI
          </a>
          , run <code>copilot login</code> and choose Refresh. The desktop app uses a separate
          connection.
        </p>
      ) : !cli.remembered && !a?.issue ? (
        <p>
          Build and edit apps using your CLI sign-in. Lab checks your account and models and remembers
          this connection. Nothing is sent to a model until you submit a prompt.
        </p>
      ) : null}
      {!s.discovering && cli.path && a?.issue && (
        <p role="status" className="warn">
          {a.issue}
        </p>
      )}
      {a?.plan === 'review' &&
        (review !== a.identity ? (
          <button className="link" onClick={() => setReview(a.identity)}>
            Review Copilot billing
          </button>
        ) : (
          <div className="well">
            <b>Use the GitHub plan for {a.identity}?</b>
            <p>
              GitHub may bill additional usage to this account or its organization. This applies to
              Studio requests until you disconnect or stop Lab. No API key will be used.
            </p>
            <div className="line">
              <CopilotAction action="plan" label="Allow plan charges" primary />
              <button className="secondary" onClick={() => setReview(undefined)}>
                Cancel
              </button>
            </div>
          </div>
        ))}
      {a?.available && <Route r={developmentRoute(s.settings, 'copilot')} />}
      {cli.path && (
        <details>
          <summary>Connection details</summary>
          <small>
            {cli.path}
            {a?.version ? ' · ' + a.version : ''}
          </small>
          {a?.identity && (
            <small>
              {a.verified ? 'Verified by a Studio request' : 'No completed request this session'} ·
              Studio only
            </small>
          )}
          {a?.models.map((m) => (
            <div key={m.id} className="row">
              <b>{m.name}</b>
              <small>{m.images ? 'Images + text' : 'Text'}</small>
            </div>
          ))}
        </details>
      )}
    </section>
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
          <small>
            {a?.version ||
              (s.discovering
                ? 'Checking CLI…'
                : s.build === 'Work'
                  ? 'Refresh to check'
                  : 'CLI not detected')}
          </small>
        </div>
        <div>
          <b>{!allowed ? 'Disabled in this library' : a?.auth || 'Checking…'}</b>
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
                  : s.key
                    ? 'No allowance remains. You can select Copilot · OpenAI API to use the separately billed session key.'
                    : 'You are signed in. Check your organization’s allowance before trying again.'
                : 'Lab uses the Copilot CLI login for this profile. Each request starts a new session with tools disabled.'}
            </p>
          )}
          <div className="statusGrid">
            {[
              [
                'Installation',
                a?.version ? 'Detected' : s.build === 'Work' ? 'Not confirmed' : 'Not detected',
              ],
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
                    codex:
                      s.build === 'Work' ? 'Use the configured workspace and OS keyring' : 'codex login',
                    claude: 'claude auth login',
                    agy: 'agy login',
                    copilot:
                      s.policy.profile === 'Work'
                        ? 'Sign in to the configured Copilot account'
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
            ? 'Connected services appear here.'
            : 'Advanced access. A connector’s description and safety claims are supplied by its author. Review a mapping to make it available to apps.'}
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
                {s.build === 'Work'
                  ? server.enabled
                    ? 'Connected this session'
                    : 'Available · Disconnected'
                  : server.command === 'Built-in MCP'
                    ? 'Built in'
                    : server.command}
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
                    label={s.build === 'Work' && !server.enabled ? 'Connect this session' : 'Reconnect'}
                    onClick={() => call('server', { id: server.id, action: 'retry' })}
                  />
                  {(s.build !== 'Work' || server.enabled) && (
                    <Glyph
                      label={s.build === 'Work' ? 'Disconnect this session' : 'Remove server'}
                      icon={Trash2}
                      onClick={() => call('server', { id: server.id, action: 'remove' })}
                    />
                  )}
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
export function Permissions({ p }: { p: Project }) {
  const { s } = useLab(),
    id = p.id,
    on = s.yolo.includes(id)
  const [confirm, ask] = useState(false),
    grants = s.grants.filter((g) => g.appId === id && g.capability),
    native = hasPc(p.installed?.manifest),
    nativeOn = s.pcYolo.includes(id),
    pcPolicy = s.policy.pc,
    managedOff =
      s.policy.profile === 'Work' &&
      (!s.policy.managed ||
        !pcPolicy?.enabled ||
        !!pcPolicy.locations.length ||
        !pcPolicy.applications.some((rule) => rule.app === id && rule.hash === p.installed?.hash))
  const [includePc, trust] = useState(false)
  return (
    <div className="form">
      <div className="menuIntro">
        <Art m={display(p)} />
        <b>{display(p).name}</b>
      </div>
      <AppAccess p={p} />
      {native && (
        <div className="well">
          <h4>
            PC Access ·{' '}
            {managedOff
              ? 'Requires Desktop'
              : p.pcDisabled
                ? 'Off'
                : nativeOn
                  ? 'YOLO on'
                  : 'Review by operation'}
          </h4>
          {managedOff ? (
            <p>Use Artifacts Lab Desktop to run native operations.</p>
          ) : (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!p.pcDisabled}
                  onChange={(e) => {
                    trust(false)
                    ask(false)
                    void call('pcAccess', { id, enabled: e.target.checked })
                  }}
                />
                Allow this app to request PC Access
              </label>
              <p>
                {p.pcDisabled
                  ? 'Turning requests back on requires fresh approval for each operation.'
                  : 'Native code runs as your Windows account. Turning this off stops active PC operations and clears all saved PC approvals. Earlier changes cannot be undone here.'}
              </p>
            </>
          )}
        </div>
      )}
      <PcHistory id={id} />
      <div>
        <h4>Saved permissions</h4>
        {grants.map((g) => (
          <div className="row" key={g.id}>
            <div className="grow">
              <b>
                {g.pc
                  ? p.installed?.manifest.pc?.operations.find((o) => o.id === g.pc?.operation)
                      ?.purpose || 'PC · ' + g.pc.operation
                  : actionName(g.action)}
              </b>
              {g.pc?.scope && (
                <small>
                  {g.pc.scope} · {g.pc.runtime} · {g.background ? 'Background' : 'Foreground'}
                </small>
              )}
              {g.pc && (
                <details>
                  <summary>Approved scope</summary>
                  <small>Exact input fingerprint · {g.pc.parameters.slice(0, 12)}</small>
                  <small>
                    App {g.pc.hash.slice(0, 12)} · Program {g.pc.digest.slice(0, 12)}
                  </small>
                </details>
              )}
              {g.service && <small>{g.service}</small>}
              <small>
                {g.automatic ? 'Everyday access' : 'Always allowed'} · {g.metered ? 'Metered · ' : ''}
                {date(g.at)}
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
            Skip eligible prompts in this foreground window until it closes. Policy, publication, billing
            and background approvals still apply.
          </p>
          {native && !p.pcDisabled && !on && (
            <label className="check">
              <input
                type="checkbox"
                checked={includePc}
                onChange={(e) => {
                  trust(e.target.checked)
                  ask(false)
                }}
              />
              Include PC Access. This app can automatically run programs, read private files, delete data
              and access the network as your Windows user. Removal and administrator requests still ask.
            </label>
          )}
          {native && !p.pcDisabled && on && !nativeOn && (
            <small>PC Access still asks. Turn off YOLO before changing its scope.</small>
          )}
          <button
            className={on || confirm ? 'danger' : 'secondary'}
            disabled={!s.openIds.includes(id)}
            onClick={() => {
              if (!on && !confirm) ask(true)
              else {
                void call('yolo', { id, on: !on, pc: includePc && native && !p.pcDisabled })
                trust(false)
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
      <FileAccess appId={id} />
      <div>
        <h4>Published views</h4>
        <Published appId={id} />
      </div>
    </div>
  )
}
import { GatewayPanel } from './Gateway'
export function Connections({
  permissions,
  services,
  gateway,
}: {
  permissions: boolean
  services: boolean
  gateway?: string
}) {
  const { s, pop } = useLab(),
    [tab, pick] = useState(
      gateway ? 'Gateway' : permissions ? 'Permissions' : services ? 'Services' : 'Agents',
    )
  return (
    <main className="scroll">
      <div className="page manage">
        <Heading title="Connections">
          {tab !== 'Gateway' && (
            <button className="secondary" disabled={s.discovering} onClick={() => call('refresh', null)}>
              {s.discovering ? <Spin /> : <RefreshCw />}Refresh
            </button>
          )}
        </Heading>
        <div className="tabs">
          {['Agents', 'Services', 'Gateway', 'Permissions', 'Sharing'].map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => pick(t)}>
              {t}
            </button>
          ))}
        </div>
        {tab === 'Agents' ? (
          s.localCopilot ? (
            <BrowserCopilot />
          ) : (
            <>
              <p className="sectionHint">
                {s.build === 'Work'
                  ? s.policy.providers.length
                    ? 'Refresh to check your configured accounts and available models.'
                    : 'This library is set up for local editing. You can use Studio, install examples and open saved apps without an agent.'
                  : 'Local accounts for Personal. A successful turn verifies the selected route for this session. Quotas can change.'}
              </p>
              {providers
                .filter((id) => s.build !== 'Work' || s.policy.providers.includes(id))
                .map((id) => (
                  <AgentRow key={id} id={id} />
                ))}
            </>
          )
        ) : tab === 'Services' ? (
          <ServiceHub>
            <Servers />
          </ServiceHub>
        ) : tab === 'Gateway' ? (
          <GatewayPanel initial={gateway} />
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
        ) : (
          <Published />
        )}
      </div>
    </main>
  )
}
function PreviousSchedule({ j }: { j: Job }) {
  const { s, toast } = useLab(),
    [confirm, ask] = useState(false)
  const p = s.projects.find((x) => x.id === j.appId)
  return (
    <div className="row">
      <Clock3 size={17} />
      <div className="grow">
        <b>{j.name}</b>
        <small>{p ? display(p).name : 'Application'} · Paused</small>
        {confirm && (
          <p>Remove this schedule permanently? The app and its saved data will stay in place.</p>
        )}
      </div>
      {confirm ? (
        <div className="actions">
          <button onClick={() => ask(false)}>Cancel</button>
          <button
            className="danger"
            onClick={async () => {
              await call('job', { id: j.id, action: 'remove' })
              toast('Schedule removed.')
            }}
          >
            Remove permanently
          </button>
        </div>
      ) : (
        <button className="secondary" onClick={() => ask(true)}>
          <Trash2 />
          Remove schedule
        </button>
      )}
    </div>
  )
}
function Updates() {
  const { s } = useLab()
  const u = s.update
  if (s.distribution === 'npm') {
    const command =
      s.build === 'Work' ? 'npx artifacts-lab@latest' : 'npx artifacts-lab@3 --profile personal'
    return (
      <section className="group">
        <h2>Lab updates</h2>
        <div className="row">
          <div className="grow">
            <b>Artifacts Lab {s.version} · npm</b>
            <p>
              Check for updates with <code>npm view artifacts-lab version</code>.
            </p>
            <p>
              {s.build === 'Work'
                ? 'Save your work, press Ctrl+C in the launching terminal and run this command.'
                : 'Quit Lab from the tray, then run this command in the same npm environment.'}{' '}
            </p>
            <input
              aria-label="Update with npm"
              readOnly
              value={command}
              onFocus={(event) => event.currentTarget.select()}
              style={{ width: '100%', maxWidth: '32rem', fontFamily: 'monospace' }}
            />
          </div>
        </div>
      </section>
    )
  }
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
    available:
      'Version ' + u.version + ' is available. Lab will verify the update and reopen your library.',
    downloading:
      u.percent === 100 ? 'Verifying installer…' : 'Downloading ' + u.version + ' · ' + u.percent + '%',
    ready: 'Version ' + u.version + ' verified. Close any running apps before restarting Lab.',
    starting: 'Verifying the update and restarting Lab…',
    error: '',
  }[u.status]
  return (
    <section className="group">
      <h2>Lab updates</h2>
      <div className="row">
        <div className="grow" aria-live="polite">
          <b>Artifacts Lab {s.version} · GitHub Releases</b>
          <small>{message}</small>
          {u.error && <p className="warn">{u.error}</p>}
        </div>
        <button className="secondary" onClick={() => call('labUpdate', 'notes')}>
          Release notes
        </button>
        <button
          className={ready || available ? 'primary' : 'secondary'}
          disabled={working}
          onClick={() => call('labUpdate', ready || available ? 'update' : 'check')}
        >
          {ready || available ? 'Update & restart' : working ? 'Please wait…' : 'Check for updates'}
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
            {providers
              .filter((p) => s.build !== 'Work' || s.policy.providers.includes(p))
              .map((p) => (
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
function LegacyWork() {
  const { go, refresh } = useLab()
  const [rows, list] = useState<import('../shared/types').LegacyRow[]>()
  const [busy, working] = useState(false)
  const [error, fail] = useState('')
  const bridge = window.desktop.legacy
  if (!bridge) return null
  async function run(row?: import('../shared/types').LegacyRow) {
    working(true)
    fail('')
    try {
      if (!row) {
        list(undefined)
        list(await bridge!.review())
        return
      }
      const id = await bridge!.import({ id: row.id, hash: row.hash })
      await refresh()
      go('Studio', id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      working(false)
    }
  }
  return (
    <section className="group">
      <div className="row">
        <div>
          <h2>Bring in apps from an earlier version</h2>
          <small>
            Check this PC for an older library. Close its windows and quit the old host first.
          </small>
        </div>
        <button className="secondary" disabled={busy} onClick={() => run()}>
          Review old library
        </button>
      </div>
      {rows && (
        <>
          <p>
            {rows.length
              ? 'Choose a version to back up in Recovery and open as a new Studio draft. Review it before installation. Data, accounts, access and schedules stay in the original library.'
              : 'No apps found in the older library.'}
          </p>
          {rows.map((r) => (
            <div className="row" key={r.id + r.hash}>
              <div>
                <b>{r.name}</b>
                <small>
                  {r.build} · {r.hash.slice(0, 8)} ·{' '}
                  {r.issue || (r.convert ? 'Needs local SDK conversion' : 'Compatible with the browser')}
                </small>
              </div>
              {!r.issue && (
                <button className="secondary" disabled={busy} onClick={() => run(r)}>
                  {r.convert ? 'Convert and import' : 'Import draft'}
                </button>
              )}
            </div>
          ))}
        </>
      )}
      <div role="status">{busy ? 'Checking local source…' : error}</div>
    </section>
  )
}
export function Settings() {
  const { s, go } = useLab(),
    policy = s.policy
  const archived = s.projects.filter((x) => x.archived)
  return (
    <main className="scroll">
      <div className="page manage">
        <Heading title="Settings">
          <small>{s.build === 'Work' ? 'Browser · Local server' : 'Desktop · Personal'}</small>
        </Heading>
        {s.build !== 'Work' && <Updates />}
        {window.desktop.browser && <BrowserInstall />}
        <section className="group">
          <h2>{s.build === 'Work' ? 'Preferences' : policy.profile}</h2>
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
          {s.localCopilot && !s.policy.providers.length ? (
            <div className="row">
              <b>New apps in Studio</b>
              {s.localCopilot.path && !s.localCopilot.remembered ? (
                <CopilotAction action="connect" label="Use my Copilot CLI" />
              ) : (
                <button className="link" onClick={() => go('Connections')}>
                  Review Copilot
                </button>
              )}
            </div>
          ) : s.policy.providers.length ? (
            <DevelopmentPicker />
          ) : null}
          {s.build !== 'Work' && (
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
          )}
          {s.policy.externalAI && (
            <label className="row">
              <div className="grow">
                <b>If a runtime request fails</b>
                <small>Lab never switches accounts, models or billing automatically.</small>
              </div>
              <select
                value={s.settings.recovery || 'stop'}
                onChange={(e) => call('settings', { recovery: e.target.value as 'ask' | 'stop' })}
              >
                <option value="stop">Stop and show the error</option>
                <option value="ask">Offer to review the route</option>
              </select>
            </label>
          )}
          {s.build !== 'Work' && (
            <>
              <label className="row">
                <b>Desktop shortcut by default</b>
                <input
                  type="checkbox"
                  checked={s.settings.desktop}
                  onChange={(e) => call('settings', { desktop: e.target.checked })}
                />
              </label>
              <label className="row">
                <div className="grow">
                  <b>Windows notifications</b>
                  <small>New issues, approvals and permitted app notifications</small>
                </div>
                <input
                  type="checkbox"
                  checked={s.settings.notifications}
                  onChange={(e) => call('settings', { notifications: e.target.checked })}
                />
              </label>
            </>
          )}
        </section>
        <LocalSettings />
        {s.build === 'Work' && <Updates />}
        {s.build === 'Work' && policy.localPackages && <LegacyWork />}
        {s.jobs.some((j) => !j.enabled && !j.busy) && (
          <details className="group previousSchedules">
            <summary>Previous schedules</summary>
            <small>These schedules are paused. To run one again, recreate it in Automations.</small>
            {s.jobs
              .filter((j) => !j.enabled && !j.busy)
              .map((j) => (
                <PreviousSchedule key={j.id} j={j} />
              ))}
          </details>
        )}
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
              {s.build === 'Work'
                ? 'Closing this tab leaves the server running. Disconnect to revoke this browser session. Type stop in the terminal to stop Lab.'
                : 'Closing this window leaves jobs running in the tray. Quit stops this profile and its apps.'}
            </small>
          </div>
          <button className="secondary" onClick={() => call('quit', null)}>
            <Power />
            {s.build === 'Work' ? 'Disconnect browser' : 'Quit ' + policy.profile}
          </button>
        </div>
      </div>
    </main>
  )
}
