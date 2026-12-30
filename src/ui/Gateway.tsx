import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Blocks,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  FlaskConical,
  FolderGit2,
  Globe2,
  Link2,
  Plug,
  Power,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Unplug,
} from 'lucide-react'
import type { Project } from '../shared/types'
import type { GatewayState, Managed, Management } from '../shared/gateway'
import type { Schema } from '../contracts/schema'
import { description, inputOf, type Capability } from '../contracts/surface'
import { Art, call, Glyph, Modal, Spin, useLab } from './common'
import './gateway.css'
type Service = GatewayState['services'][number]
type Client = GatewayState['clients'][number]
type Apply = (q: Management) => Promise<Managed | undefined>
const date = (v?: number | null) =>
  v
    ? new Date(v).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'No activity yet'
const print = (value: unknown) => JSON.stringify(value, null, 2)
const label = (e: unknown) => (e instanceof Error ? e.message : 'Review these settings and try again.')
const kind = { event: 'Receive', topic: 'Follow', action: 'Change', query: 'Read', resource: 'Read' }
const labelOf = {
  repository: 'Codex hooks',
  cli: 'Command line',
  mcp: 'MCP',
  http: 'Local HTTP',
  artifact: 'Installed app',
}
import type { ExampleName } from '../shared/examples'
const examples = [
  {
    key: 'pulse',
    name: 'Developer Pulse',
    icon: 'trace',
    tone: 'charcoal',
    desc: 'Follow a coding session, compare tools and spot failed tests on your activity calendar.',
    cap: 'You choose which repositories to connect.',
  },
  {
    key: 'journal',
    name: 'Build Journal',
    icon: 'notebook',
    tone: 'copper',
    desc: 'Keep build results with release notes. Try a sample build or follow Developer Pulse.',
    cap: 'Gateway queries, actions and events',
  },
  {
    key: 'documents',
    name: 'Document Intelligence',
    icon: 'lens',
    tone: 'cobalt',
    desc: 'Search local documents, compare versions and trace answers to their sources.',
    cap: 'Choose individual files · Local search · Optional AI',
  },
  {
    key: 'brief',
    name: 'Morning Brief',
    icon: 'sun',
    tone: 'copper',
    desc: 'Prepare for meetings and review your day with documents and available connections.',
    cap: 'Optional calendar, tasks, mail and AI connections',
  },
  {
    key: 'dashboard',
    name: 'Personal Dashboard',
    icon: 'planet',
    tone: 'plum',
    desc: 'Organize a dashboard around data published by your other installed apps.',
    cap: 'Shared datasets · Optional Windows readings',
  },
  {
    key: 'quota',
    name: 'Quota',
    icon: 'bars',
    tone: 'pine',
    desc: 'Follow account usage and reset windows reported by connected providers.',
    cap: 'Needs a supported usage connection',
  },
  {
    key: 'tune',
    name: 'Tune my PC',
    icon: 'pulse',
    tone: 'cobalt',
    desc: 'Find large folders, review cleanup options and check Windows performance, startup and Wi-Fi.',
    cap: 'PC Access · Each cleanup requires your approval.',
  },
  {
    key: 'processes',
    name: 'Process Lens',
    icon: 'bars',
    tone: 'plum',
    desc: 'See the busiest processes and compare their memory footprints in a local snapshot.',
    cap: 'PC Access · A separate PowerShell operation.',
  },
  {
    key: 'toolbox',
    name: 'Toolbox',
    icon: 'cube',
    tone: 'pine',
    desc: 'Check the exact versions of development tools available to Windows.',
    cap: 'PC Access · Fixed version checks',
  },
] as const
type Example = (typeof examples)[number]
function ExampleArt({ app, size = 40 }: { app: Example; size?: number }) {
  return (
    <Art
      m={{
        name: app.name,
        description: app.desc,
        tone: app.tone,
        icon: app.icon,
        dataVersion: 1,
        checks: [],
      }}
      size={size}
    />
  )
}

function useExamples() {
  const { go, refresh, pop } = useLab(),
    [busy, set] = useState<{ name: ExampleName; install: boolean }>(),
    [error, fail] = useState('')
  async function add(name: ExampleName, install: boolean) {
    if (busy) return
    set({ name, install })
    fail('')
    try {
      const id = await call('example', { name, install })
      await refresh()
      pop()
      if (install) {
        go('Library')
        await call('launch', id)
      } else go('Studio', id)
    } catch (e) {
      fail(label(e))
    } finally {
      set(undefined)
    }
  }
  return { busy, error, fail, add }
}
export function ExampleStart() {
  const { s, go } = useLab()
  const { busy, error, add } = useExamples()
  return (
    <section className="exampleStart">
      <div className="line">
        <h2 className="grow">Try an example</h2>
        <button
          className="link"
          onClick={async () => {
            const id = await call('importApp', null)
            if (id) go('Studio', id)
          }}
        >
          Import an app
        </button>
      </div>
      <p>Open a copy in Studio and make it your own. No sign-in needed.</p>
      <div className="starters">
        {examples
          .filter(
            (x) =>
              x.key === 'pulse' ||
              x.key === 'journal' ||
              (x.key === 'documents' && s.policy.attachments),
          )
          .map((x) => (
            <button
              key={x.key}
              disabled={!!busy}
              onClick={() => add(x.key, false)}
              aria-label={'Try ' + x.name + ' in Studio'}
            >
              <ExampleArt app={x} size={44} />
              <div>
                <b>{x.name}</b>
                <small>
                  {x.key === 'pulse'
                    ? 'Explore a coding session'
                    : x.key === 'journal'
                      ? 'Track builds and releases'
                      : 'Search and compare files'}
                </small>
              </div>
              {busy?.name === x.key ? <Spin /> : <ChevronRight size={16} />}
            </button>
          ))}
      </div>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
export function ExampleShelf() {
  const { s } = useLab(),
    { busy, error, fail, add } = useExamples()
  const [copies, identify] = useState<Partial<Record<ExampleName, string>>>({})
  useEffect(() => {
    void call('exampleCopies', null)
      .then(identify)
      .catch((e) => fail(label(e)))
  }, [])
  const desktopOnly = (app: Example) =>
    s.build === 'Work' && ['processes', 'tune', 'toolbox', 'quota'].includes(app.key)
  const desktop = examples.filter(desktopOnly)
  return (
    <Modal title="Examples">
      <section className="gw exampleShelf">
        <p>
          Start with your own copy. Edit the source in Studio or install the app and choose what to
          connect.
        </p>
        <div className="exampleGrid" aria-busy={!!busy}>
          {examples
            .filter((x) => !desktopOnly(x))
            .map((x) => {
              const installed = copies[x.key]
              const filesDisabled = s.build === 'Work' && x.key === 'documents' && !s.policy.attachments
              return (
                <article className="gw-example" key={x.key} aria-labelledby={'example-' + x.key}>
                  <div className="exampleHeading">
                    <ExampleArt app={x} />
                    <h3 id={'example-' + x.key}>{x.name}</h3>
                  </div>
                  <p>{x.desc}</p>
                  <small>{x.cap}</small>
                  {filesDisabled ? (
                    <small>File selection is disabled in this library.</small>
                  ) : (
                    <div className="exampleActions">
                      <button
                        className="secondary"
                        aria-describedby={'example-' + x.key}
                        disabled={!!busy}
                        onClick={() => add(x.key, false)}
                      >
                        {busy?.name === x.key && !busy.install ? <Spin /> : 'Create in Studio'}
                      </button>
                      {s.policy.installation === false && !installed ? (
                        <small>Editing only</small>
                      ) : (
                        <button
                          className="exampleLaunch"
                          aria-describedby={'example-' + x.key}
                          disabled={!!busy}
                          onClick={() => add(x.key, true)}
                        >
                          {busy?.name === x.key && busy.install ? (
                            <Spin />
                          ) : installed ? (
                            'Open installed copy'
                          ) : (
                            'Install & open'
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          {desktop.length > 0 && (
            <aside className="exampleDesktop">
              <h3>Only on Desktop</h3>
              <p>These apps use Windows tools or account usage connections.</p>
              <ul>
                {desktop.map((app) => (
                  <li key={app.key}>
                    <ExampleArt app={app} size={26} />
                    {app.name}
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
      </section>
    </Modal>
  )
}
export function ServiceReview({ p }: { p: Project }) {
  const s = p.manifest.gateway
  if (!s) return null
  const previous = p.installed?.manifest.gateway
  const changed =
    previous &&
    (JSON.stringify(previous) !== JSON.stringify(s) ||
      (p.draftHash !== p.installed?.hash && previous.capabilities.some((c) => c.handler === 'pc')))
  return (
    <div className="well gw">
      <b>
        {s.capabilities.length} Gateway capabilities ·{' '}
        {s.background ? 'Available while Lab runs' : 'App window required'}
      </b>
      <p>
        {changed
          ? 'This changes the service. Existing clients and hooks must be connected again.'
          : 'External clients need your permission. Installing alone never connects a repository or shares data.'}
      </p>
      <details>
        <summary>Review capabilities</summary>
        {s.capabilities.map((c) => (
          <div className="gw-rule" key={c.name}>
            <span>{kind[c.kind]}</span>
            <div>
              <b>{c.title}</b>
              <small>
                {c.description} · v{c.version}
                {c.handler === 'pc' && ' · Separate PC approval per client'}
              </small>
            </div>
          </div>
        ))}
      </details>
    </div>
  )
}
function exampleValue(s: Schema): unknown {
  if (s.enum?.length) return s.enum[0]
  if (s.type === 'object')
    return Object.fromEntries((s.required || []).map((k) => [k, exampleValue(s.properties?.[k] || {})]))
  if (s.type === 'array')
    return Array.from({ length: Math.min(8, s.minItems || 0) }, () => exampleValue(s.items || {}))
  if (s.type === 'string') return 'Example'.padEnd(s.minLength || 0, 'x').slice(0, s.maxLength ?? 32)
  if (s.type === 'number' || s.type === 'integer')
    return Math.min(s.maximum ?? Infinity, Math.max(1, s.minimum || 0))
  if (s.type === 'boolean') return true
  return null
}
function sample(c: Capability) {
  if (c.preset === 'development')
    return {
      agent: 'Codex',
      session: 'studio-example',
      phase: 'PostToolUse',
      tool: 'Shell',
      category: 'Tests',
      durationMs: 742,
      outcome: 'failure',
      tests: 3,
      failedTests: 1,
      evidence: 'Test summary',
    }
  return exampleValue(inputOf(c))
}
const ops = { action: 'invoke', query: 'query', topic: 'subscribe', event: 'emit', resource: 'resource' }
export function Trial({ p }: { p: Project }) {
  const { go } = useLab()
  const spec = p.manifest.gateway!
  const [c, pick] = useState(spec.capabilities[0]),
    [input, edit] = useState(print(sample(c))),
    [denied, deny] = useState(false)
  const [out, result] = useState(''),
    [message, tell] = useState(''),
    [busy, wait] = useState(false),
    [cursor, mark] = useState(0)
  const [saved, save] = useState<{ name: string; input: string; op: string }[]>([])
  const safe = (c: Capability) =>
    c.preset === 'development' || !['event', 'topic', 'action'].includes(c.kind)
  function choose(cap: Capability) {
    pick(cap)
    edit(print(sample(cap)))
    tell('')
    result('')
    mark(0)
  }
  async function run(op: string, body = input) {
    wait(true)
    tell('')
    result('')
    try {
      const q =
        op === 'clear'
          ? null
          : {
              op,
              name: c.name,
              version: c.version,
              ...(op === 'subscribe' ? { cursor } : { input: JSON.parse(body) }),
            }
      const data = await call('gatewayTrial', { id: p.id, input: q, denied: op !== 'clear' && denied })
      result(print(data))
      tell(
        op === 'clear'
          ? 'Preview records cleared'
          : c.handler === 'pc'
            ? 'Valid input · No program started'
            : 'Validated response',
      )
      if (op === 'clear') {
        save([])
        mark(0)
      }
      if (op === 'subscribe') mark((data as { cursor: number }).cursor)
      // Keep only in-memory, synthetic fixtures generated by this editor.
      if (
        q &&
        safe(c) &&
        body === print(sample(c)) &&
        !saved.some((v) => v.name === c.name && v.op === op)
      )
        save((v) => [{ name: c.name, input: body, op }, ...v].slice(0, 8))
    } catch (e) {
      tell(e instanceof SyntaxError ? 'The input is not valid JSON.' : label(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal wide title="Test Gateway">
      <section className="gw">
        <div className="gw-note">
          <FlaskConical />
          <div>
            <b>Isolated preview · {p.manifest.name}</b>
            <small>
              These records live in this draft’s test service. No installed data, clients or repository
              hooks are used.
            </small>
          </div>
        </div>
        <div className="gw-line">
          <label className="gw-fill">
            Capability
            <select
              aria-label="Capability"
              value={c.name}
              onChange={(e) => choose(spec.capabilities.find((x) => x.name === e.target.value)!)}
            >
              {spec.capabilities.map((x) => (
                <option key={x.name} value={x.name}>
                  {x.kind} · {x.name} v{x.version}
                </option>
              ))}
            </select>
          </label>
          <label>
            Simulated client
            <select
              aria-label="Simulated client"
              value={denied ? 'deny' : 'allow'}
              onChange={(e) => deny(e.target.value === 'deny')}
            >
              <option value="allow">Approved</option>
              <option value="deny">Denied</option>
            </select>
          </label>
        </div>
        <div>
          <b>{c.title}</b>
          <p>{c.description}</p>
          {c.handler === 'pc' && (
            <small>
              PC Access · This checks the contract only. To run the program, use a real preview test in
              the app.
            </small>
          )}
        </div>
        <div className="gw-pair">
          <label>
            Input · JSON
            <textarea
              aria-label="Test input"
              spellCheck={false}
              rows={10}
              value={input}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <div className="gw-result">
            <b>Response</b>
            <pre aria-live="polite">{out || message || 'Run this capability to see the result.'}</pre>
          </div>
        </div>
        <div className="gw-line">
          <button className="primary" disabled={busy} onClick={() => run(ops[c.kind])}>
            {busy ? (
              <Spin />
            ) : c.kind === 'event' ? (
              'Send test event'
            ) : c.kind === 'topic' ? (
              'Read changes'
            ) : c.handler === 'pc' ? (
              'Check contract'
            ) : c.kind === 'action' ? (
              'Run action'
            ) : (
              'Read result'
            )}
          </button>
          {c.kind === 'topic' && (
            <button className="secondary" disabled={busy} onClick={() => run('publish')}>
              Publish sample
            </button>
          )}
          <button className="link" onClick={() => edit(print(sample(c)))}>
            Sample
          </button>
          <button className="link" onClick={() => edit('{"unexpected":true}')}>
            Malformed input
          </button>
          <button className="link" onClick={() => run('clear')}>
            Clear test data
          </button>
        </div>
        {out && <small>{message}</small>}
        {!!saved.length && (
          <div className="gw-line">
            <small>Replay samples</small>
            {saved.map((t) => (
              <button
                className="secondary"
                key={t.op + t.name}
                onClick={() => {
                  choose(spec.capabilities.find((x) => x.name === t.name)!)
                  edit(t.input)
                }}
              >
                {t.name}
              </button>
            ))}
          </div>
        )}
        <details>
          <summary>Versioned contract</summary>
          <pre>{print(description(c, spec))}</pre>
        </details>
        {p.installed?.manifest.gateway && (
          <button className="link" onClick={() => go('Connections', p.id, 'gateway')}>
            Manage installed access <ArrowRight />
          </button>
        )}
      </section>
    </Modal>
  )
}

function CopyBlock({ text }: { text: string }) {
  const { s, toast } = useLab()
  return (
    <div className="gw-code">
      <pre>{text}</pre>
      {s.policy.clipboard && (
        <Glyph
          icon={Copy}
          label="Copy setup"
          onClick={async () => {
            await call('copy', text)
            toast('Copied setup instructions')
          }}
        />
      )}
    </div>
  )
}
const quoted = (s: string) => "'" + s.replaceAll("'", "''") + "'"
function ClientSetup({ state, client, apply }: { state: GatewayState; client: Client; apply: Apply }) {
  const [format, pick] = useState(
      client.label === 'Codex'
        ? 'Codex'
        : client.label === 'ChatGPT Desktop'
          ? 'ChatGPT Desktop'
          : 'MCP JSON',
    ),
    [path, set] = useState('')
  const profile = state.profile.toLowerCase(),
    name = 'lab_' + profile + '_' + client.id.slice(0, 8)
  const args = ['mcp', '--stdio', '--profile', profile, '--client', client.id]
  const flags = ' --profile ' + profile + ' --client ' + client.id
  if (state.profile === 'Work' && state.helper.endsWith('.cjs')) {
    const base = 'node ' + quoted(state.helper) + ' --client ' + client.id
    return (
      <div className="gw-setup">
        <b>{client.type === 'mcp' ? 'MCP over standard input' : 'Node client'}</b>
        <CopyBlock
          text={
            client.type === 'mcp'
              ? print({ mcpServers: { [name]: { command: 'node', args: [state.helper, ...args] } } })
              : base + ' apps --json'
          }
        />
        <small>
          Use the approved Node installation. Supply this client’s key through ARTIFACTS_LAB_WORK_KEY in
          the calling process only. Keep keys out of client configuration.
        </small>
      </div>
    )
  }
  const config = print({ mcpServers: { [name]: { command: state.helper, args } } })
  if (client.type === 'mcp')
    return (
      <div className="gw-setup">
        <div className="gw-line">
          <b>Use this connection</b>
          <div className="grow" />
          <select aria-label="Client format" value={format} onChange={(e) => pick(e.target.value)}>
            {['MCP JSON', 'Codex', 'Claude Code', 'ChatGPT Desktop'].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        {format === 'ChatGPT Desktop' ? (
          <>
            <small>
              Only use this on a desktop client that supports local marketplace plugins and local
              threads. These commands configure the Codex plugin loader. ChatGPT Desktop availability
              depends on your build and workspace. No public server is created.
            </small>
            {path ? (
              <CopyBlock
                text={
                  'codex plugin marketplace add ' +
                  quoted(path) +
                  '\n' +
                  'codex plugin add ' +
                  [1, 2].map(() => 'lab-' + profile + '-' + client.id.slice(0, 8)).join('@')
                }
              />
            ) : (
              <button
                className="secondary"
                onClick={async () => set((await apply({ op: 'plugin', client: client.id }))?.path || '')}
              >
                Prepare local plugin
              </button>
            )}
          </>
        ) : (
          <>
            <small>
              {format === 'MCP JSON'
                ? 'Merge the server entry in a compatible desktop client. Keep other servers and settings.'
                : 'Run this command once in PowerShell, then reopen the client.'}
            </small>
            <CopyBlock
              text={
                format === 'MCP JSON'
                  ? config
                  : (format === 'Codex'
                      ? 'codex mcp add '
                      : 'claude mcp add --transport stdio --scope local ') +
                    name +
                    ' -- ' +
                    quoted(state.helper) +
                    ' ' +
                    args.join(' ')
              }
            />
          </>
        )}
        <small>
          Client setup identifies this registration. Invitations are local to this Windows user. Review
          tool output before sharing it with an online agent.
        </small>
      </div>
    )
  const query = client.grants.find(
    (g) =>
      state.services
        .find((v) => v.id === g.app)
        ?.capabilities.some((c) => c.name === g.name && c.kind === 'query') && g.mode !== 'deny',
  )
  const native = client.grants.find(
    (g) =>
      g.mode !== 'deny' &&
      state.services
        .find((v) => v.id === g.app)
        ?.capabilities.some((c) => c.name === g.name && c.nativeOperation && c.allowed),
  )
  const base = '& ' + quoted(state.helper) + flags + (client.type === 'http' ? ' --http' : '')
  return (
    <div className="gw-setup">
      <b>{client.type === 'http' ? 'Signed local request' : 'PowerShell'}</b>
      <CopyBlock
        text={
          base +
          ' apps --json' +
          (client.type === 'http' ? '\n' + base + ' gateway openapi --json' : '') +
          (query ? '\n' + base + ' query ' + query.app + ' ' + query.name + ' --json' : '') +
          (native
            ? '\n' + base + ' invoke ' + native.app + ' ' + native.name + ' --json --timeout 60000'
            : '')
        }
      />
      {native && (
        <small>
          Invoke requests a Windows program. Check the client, the code and the data to be shared in Lab
          before allowing it.
        </small>
      )}
      {client.type === 'http' && (
        <small>
          HTTP accepts authenticated requests on this PC only. The Windows helper signs each request
          without printing a key. Endpoint metadata lives beside the helper.
        </small>
      )}
      {!client.preferred && (
        <button className="link" onClick={() => apply({ op: 'default', client: client.id })}>
          Use by default for {labelOf[client.type]} in this library
        </button>
      )}
    </div>
  )
}
function AddClient({
  state,
  service,
  apply,
  close,
}: {
  state: GatewayState
  service: Service
  apply: Apply
  close: () => void
}) {
  const { s } = useLab()
  const [type, choose] = useState<'mcp' | 'cli' | 'http' | 'repository'>(
    state.allowed.includes('mcp')
      ? 'mcp'
      : state.allowed.includes('cli')
        ? 'cli'
        : state.allowed.includes('http')
          ? 'http'
          : 'repository',
  )
  const [label, name] = useState(
      type === 'mcp' ? 'Codex' : type === 'cli' ? 'PowerShell' : 'Local script',
    ),
    [step, next] = useState(1)
  const [scope, setScope] = useState<Record<string, 'always' | 'ask'>>({}),
    [hours, ttl] = useState(''),
    [repository, pick] = useState(''),
    [busy, wait] = useState(false)
  const [client, set] = useState(''),
    [issue, tell] = useState('')
  const routes = [
    { id: 'mcp', title: 'AI assistant', icon: Plug, detail: 'Codex and MCP clients' },
    { id: 'cli', title: 'Command line', icon: Terminal, detail: 'PowerShell and scripts' },
    { id: 'http', title: 'Local HTTP', icon: Globe2, detail: 'Signed API on this PC' },
    { id: 'repository', title: 'Codex hooks', icon: FolderGit2, detail: 'Observe one checkout' },
  ] as const
  const choices = service.capabilities.filter(
    (c) =>
      c.allowed &&
      c.discoverable &&
      (type !== 'mcp' || c.kind !== 'topic') &&
      (!repository || c.readOnly),
  )
  const allowed = Object.entries(scope).filter(([k]) => choices.some((c) => c.name === k))
  const current = state.clients.find((c) => c.id === client)
  const detected = (['codex', 'claude', 'copilot', 'agy'] as const).map((id, i) => ({
    name: ['Codex', 'Claude Code', 'GitHub Copilot', 'Antigravity'][i],
    present: !!s.agents.find((e) => e.id === id)?.version,
  }))
  const connect = async () => {
    if (busy) return
    wait(true)
    tell('')
    try {
      if (type === 'repository') {
        const res = await apply({
          op: 'integration',
          app: service.id,
          request: { command: 'connect', name: service.capabilities.find((c) => c.development)?.name },
        })
        if (res && !res.cancelled) close()
        return
      }
      if (!state.enabled || (type === 'http' && !state.port)) {
        const on = await apply({
          op: 'settings',
          enabled: true,
          ...(type === 'http' ? { http: true } : {}),
        })
        if (!on) return
      }
      const result = await apply({
        op: 'approve',
        app: service.id,
        revision: service.revision,
        type,
        label: label.trim(),
        grants: allowed.map(([name, mode]) => ({ name, mode })),
        ...(repository ? { repository } : {}),
        ...(hours ? { hours: Number(hours) } : {}),
      })
      if (result?.client) {
        set(result.client)
        next(3)
      } else tell('Could not create this connection. Review permissions and try again.')
    } catch (e) {
      tell(labelForError(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title={step === 3 ? 'Connection ready' : step === 2 ? 'Choose access' : 'Connect a client'}
      close={close}
    >
      <section className="gw">
        <div className="gw-note">
          <ShieldCheck />
          <div>
            <b>{service.name}</b>
            <small>
              {state.profile === 'Work' ? 'Browser' : state.profile} · {service.id.slice(0, 8)} ·{' '}
              {step === 1 ? 'Choose one connection' : step === 2 ? label : labelOf[type]}
            </small>
          </div>
        </div>
        {step === 1 && (
          <>
            <div className="gw-tiles">
              {routes
                .filter(
                  (t) =>
                    state.allowed.includes(t.id) &&
                    (t.id !== 'repository' ||
                      (service.capabilities.some((c) => c.development && c.allowed) &&
                        state.background &&
                        service.background)),
                )
                .map((t) => (
                  <button
                    key={t.id}
                    aria-pressed={type === t.id}
                    onClick={() => {
                      choose(t.id)
                      name(t.id === 'cli' ? 'PowerShell' : t.id === 'http' ? 'Local script' : 'Codex')
                      setScope({})
                      pick('')
                    }}
                  >
                    <t.icon />
                    <b>{t.title}</b>
                    <small>{t.detail}</small>
                  </button>
                ))}
            </div>
            {type === 'repository' ? (
              <p>
                Choose a project and review the local metadata to share. Lab preserves existing hooks and
                saves a backup before adding its own.
              </p>
            ) : (
              <>
                {type === 'mcp' && (
                  <div className="gw-line">
                    {detected.map((t) => (
                      <button
                        key={t.name}
                        className="secondary"
                        aria-pressed={t.name === label}
                        onClick={() => name(t.name)}
                      >
                        {t.name}
                        {t.present && <Check size={14} />}
                      </button>
                    ))}
                    <button
                      className="secondary"
                      aria-pressed={label === 'ChatGPT Desktop'}
                      onClick={() => name('ChatGPT Desktop')}
                    >
                      ChatGPT Desktop
                    </button>
                    <small>
                      Check marks indicate installed tools. Support and sign-in depend on the client.
                    </small>
                  </div>
                )}
                <label>
                  Connection name
                  <input value={label} maxLength={64} onChange={(e) => name(e.target.value)} />
                </label>
                <small>
                  Use a separate connection for each client. The name is a label, not a verified program
                  identity.
                </small>
              </>
            )}
            <div className="actions">
              <button onClick={close}>Cancel</button>
              <button
                disabled={busy || !label.trim()}
                className="primary"
                onClick={() => (type === 'repository' ? connect() : next(2))}
              >
                {type === 'repository' ? 'Choose repository' : 'Choose access'} <ArrowRight />
              </button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <p>
              Only selected operations are visible. Choose <b>Ask each time</b> for a one-time decision,
              or keep access until it expires or you revoke it.
            </p>
            <div className="gw-pair">
              <label>
                Access duration
                <select value={hours} onChange={(e) => ttl(e.target.value)}>
                  <option value="">Until revoked</option>
                  <option value="1">One hour</option>
                  <option value="24">One day</option>
                  <option value="168">One week</option>
                </select>
              </label>
              {!!service.repositories.length && (
                <label>
                  Read scope
                  <select
                    value={repository}
                    onChange={(e) => {
                      pick(e.target.value)
                      setScope({})
                    }}
                  >
                    <option value="">All repositories</option>
                    {service.repositories.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.id?.slice(0, 6)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="gw-grants">
              {choices.map((c) => (
                <div key={c.name} className="gw-line">
                  <label className="gw-fill gw-choice">
                    <input
                      type="checkbox"
                      checked={!!scope[c.name]}
                      onChange={(e) => {
                        const values = { ...scope }
                        if (e.target.checked)
                          values[c.name] =
                            c.kind === 'topic' || (c.readOnly && c.sensitivity !== 'sensitive')
                              ? 'always'
                              : 'ask'
                        else delete values[c.name]
                        setScope(values)
                      }}
                    />
                    <span>
                      <b>{c.title}</b>
                      <small>
                        {kind[c.kind]} · {c.name} · v{c.version}
                      </small>
                      <small>{c.description}</small>
                      {c.nativeOperation && (
                        <small>
                          <b>PC Access</b> · Runs a fixed Windows operation. You’ll approve this client’s
                          program separately.
                        </small>
                      )}
                    </span>
                  </label>
                  {scope[c.name] && (
                    <select
                      aria-label={'Permission for ' + c.name}
                      value={scope[c.name]}
                      onChange={(e) =>
                        setScope({ ...scope, [c.name]: e.target.value as 'ask' | 'always' })
                      }
                    >
                      {c.kind !== 'topic' && <option value="ask">Ask each time</option>}
                      <option value="always">Always allow</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
            {!state.enabled && (
              <small>
                Approving enables Gateway for this library. No Windows startup settings change.
              </small>
            )}
            {type === 'http' && !state.port && (
              <small>Local HTTP will start on a random loopback port, bound to this profile.</small>
            )}
            <div className="actions">
              <button onClick={() => next(1)}>Back</button>
              <button className="primary" onClick={connect} disabled={busy || !allowed.length}>
                {busy ? <Spin /> : <ShieldCheck />}Approve {allowed.length}{' '}
                {allowed.length === 1 ? 'operation' : 'operations'}
              </button>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            {current && <ClientSetup state={state} client={current} apply={apply} />}
            <div className="actions">
              <button className="primary" onClick={close}>
                Done
              </button>
            </div>
          </>
        )}
        {issue && (
          <p role="alert" className="warn">
            {issue}
          </p>
        )}
      </section>
    </Modal>
  )
}
const labelForError = label

function Connected({
  state,
  service,
  client,
  apply,
}: {
  state: GatewayState
  service: Service
  client: Client
  apply: Apply
}) {
  const invalid = client.grants.some((g) => !g.valid)
  return (
    <details className="gw-client">
      <summary>
        <span>
          <b>{client.label}</b>
          <small>
            {labelOf[client.type]} · {client.id.slice(0, 8)}
            {client.preferred ? ' · Default' : ''}
          </small>
        </span>
        <small>
          {client.grants.filter((g) => g.mode !== 'deny').length} allowed ·{' '}
          {!client.enabled ? 'Inactive' : client.connected ? 'Connected' : date(client.last)}
        </small>
        <ChevronRight size={16} />
      </summary>
      <p>
        {client.expires ? 'Expires ' + date(client.expires) : 'Until revoked'} ·{' '}
        {client.grants[0]?.repository
          ? 'Filtered to checkout ' + client.grants[0].repository.slice(0, 8)
          : 'All approved records'}
      </p>
      {client.subscriptions.length > 0 && <p>Following {client.subscriptions.join(', ')}</p>}
      {(invalid || client.error) && (
        <p className="warn">
          {client.error || 'Access changed. Review these permissions before reconnecting.'}
        </p>
      )}
      {client.grants.map((g) => (
        <label key={g.name} className="gw-line gw-access">
          <span className="gw-fill">
            <b>{service.capabilities.find((c) => c.name === g.name)?.title || g.name}</b>
            <small>
              {g.name} · v{g.version}
            </small>
          </span>
          <select
            aria-label={'Access to ' + g.name}
            value={g.mode}
            onChange={(e) =>
              apply({
                op: 'access',
                client: client.id,
                name: g.name,
                revision: service.revision,
                mode: e.target.value as 'always' | 'ask' | 'deny',
              })
            }
          >
            <option value="deny">Deny</option>
            {service.capabilities.find((c) => c.name === g.name)?.kind !== 'topic' && (
              <option value="ask">Ask each time</option>
            )}
            <option value="always">Always allow</option>
          </select>
        </label>
      ))}
      <ClientSetup state={state} client={client} apply={apply} />
      {state.allowYolo && (
        <details>
          <summary>Advanced approvals</summary>
          <label className="check">
            <input
              type="checkbox"
              checked={client.yolo}
              onChange={(e) => apply({ op: 'yolo', client: client.id, on: e.target.checked })}
            />
            YOLO for approved routine requests only
          </label>
          <small>Does not grant new access or skip sensitive approvals.</small>
        </details>
      )}
      <button className="secondary gw-danger" onClick={() => apply({ op: 'revoke', client: client.id })}>
        <Unplug />
        Revoke access
      </button>
    </details>
  )
}
function ServicePanel({
  state,
  service,
  apply,
}: {
  state: GatewayState
  service: Service
  apply: Apply
}) {
  const { s, pop, go } = useLab(),
    [adding, add] = useState(false)
  const clients = state.clients.filter(
    (c) => c.grants.some((g) => g.app === service.id) && c.type !== 'repository',
  )
  const canConnect = state.allowed.some(
    (t) =>
      t !== 'artifact' &&
      (t !== 'repository' ||
        (state.background &&
          service.background &&
          service.capabilities.some((c) => c.development && c.allowed))),
  )
  const p = s.projects.find((p) => p.id === service.id)
  const configure = (command: 'pause' | 'resume' | 'test' | 'repair' | 'remove', repository?: string) =>
    apply({ op: 'integration', app: service.id, request: { command, repository } })
  return (
    <>
      <section className="gw-panel">
        <div className="gw-line">
          <Art m={p?.installed?.manifest} size={42} />
          <div className="gw-fill">
            <h3>{service.name}</h3>
            <small>
              {service.id.slice(0, 8)} · {service.open ? 'Window open' : 'Window closed'} ·{' '}
              {service.background && state.background
                ? 'Available in the background'
                : 'Requires an open window'}
            </small>
          </div>
          {state.enabled && (
            <button
              className="secondary"
              onClick={() => configure(service.state === 'suspended' ? 'resume' : 'pause')}
            >
              {service.state === 'suspended' ? 'Resume service' : 'Suspend'}
            </button>
          )}
          {p?.manifest.gateway && (
            <button className="secondary" onClick={() => pop('trial', service.id)}>
              <FlaskConical />
              Test in preview
            </button>
          )}
        </div>
        <div className="gw-stats">
          {Object.entries({
            Service: service.state,
            'Client requests': service.calls,
            'Events delivered': service.delivered,
            'Pending events': service.repositories.reduce((n, r) => n + r.queued, 0),
          }).map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{v.toLocaleString()}</b>
            </div>
          ))}
        </div>
        <details>
          <summary>Capabilities and schemas · {service.capabilities.length}</summary>
          <p>
            Installation ID · <code>{service.id}</code>
          </p>
          {service.capabilities.map((c) => (
            <details key={c.name} className="gw-rule">
              <summary>
                <span>{kind[c.kind]}</span>
                {c.title}
                <code>v{c.version}</code>
                {c.nativeOperation && <small>PC Access · {c.nativeOperation}</small>}
                {!c.allowed && (
                  <small>
                    {c.nativeOperation
                      ? 'Check PC Access and background policy'
                      : 'Unavailable in this library'}
                  </small>
                )}
              </summary>
              <p>
                {c.description} · {c.sensitivity} ·{' '}
                {c.discoverable ? 'Listed after approval' : 'Hidden from discovery'}
              </p>
              <pre>{print(c)}</pre>
            </details>
          ))}
        </details>
      </section>
      <section className="gw-panel">
        <div className="gw-line">
          <h3 className="gw-fill">Connections</h3>
          {canConnect && (
            <button className="primary" onClick={() => add(true)}>
              <Link2 />
              Connect a client
            </button>
          )}
        </div>
        {!clients.length && !service.repositories.length && (
          <p>
            No outside clients have access.{' '}
            {canConnect
              ? 'Choose a client and the operations it may use.'
              : 'This library limits external connections.'}
          </p>
        )}
        {service.repositories.map((r) => {
          const c = state.clients.find((c) => c.repository === r.id)
          return (
            <div key={r.id} className="gw-repo">
              <div className="gw-line">
                <FolderGit2 />
                <div className="gw-fill">
                  <b>{r.name}</b>
                  <small>
                    {r.agent} · {r.status} · {date(r.last)}
                  </small>
                </div>
                <button className="secondary" onClick={() => configure('test', r.id)}>
                  Test
                </button>
                <button
                  className="secondary"
                  onClick={() => configure(r.enabled ? 'pause' : 'resume', r.id)}
                >
                  {r.enabled ? 'Pause' : 'Resume'}
                </button>
                <button className="secondary" onClick={() => configure('repair', r.id)}>
                  Repair
                </button>
                <Glyph
                  label={'Remove ' + r.name}
                  icon={Trash2}
                  onClick={() => configure('remove', r.id)}
                />
              </div>
              <small>
                {c?.directory} · {r.files ? 'Includes selected file names' : 'Metadata only'}
              </small>
              {!!(c && (r.full || r.queued || r.dead)) && (
                <div className="gw-line">
                  <span>
                    {r.queued} pending · {r.dead} rejected{r.full ? ' · Queue limit reached' : ''}
                  </span>
                  <button className="link" onClick={() => apply({ op: 'discard', client: c!.id })}>
                    Review queue cleanup
                  </button>
                </div>
              )}
            </div>
          )
        })}
        {clients.map((c) => (
          <Connected key={c.id} service={service} state={state} client={c} apply={apply} />
        ))}
        <small>
          Manage access between installed apps in{' '}
          <button className="link" onClick={() => go('Connections', undefined, 'permissionsList')}>
            Permissions
          </button>
          .
        </small>
      </section>
      <details className="gw-panel">
        <summary>Delivery and diagnostics</summary>
        <div className="gw-stats">
          {Object.entries({
            Received: service.received,
            Duplicates: service.duplicates,
            Discarded: service.dropped,
            'Failed calls': service.failed,
            Records: service.rows,
            'Stored data': (service.bytes / 1048576).toFixed(2) + ' MB',
            'Last call': service.latency + ' ms',
            Retention: service.days + ' days',
          }).map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{v.toLocaleString()}</b>
            </div>
          ))}
        </div>
        <p>
          Last successful call · {date(service.last)}. Up to {service.maxEvents.toLocaleString()}{' '}
          retained records, including outgoing changes.
        </p>
        {state.recent
          .filter((x) => x.app === service.id)
          .slice(0, 10)
          .map((a, i) => (
            <div className="gw-line gw-access" key={i}>
              <small>{date(a.at)}</small>
              <span>{state.clients.find((c) => c.id === a.client)?.label || a.client.slice(0, 8)}</span>
              <code className="gw-fill">{a.name}</code>
              <span>×{a.count}</span>
              <b>{a.result}</b>
            </div>
          ))}
      </details>
      {adding && <AddClient service={service} state={state} apply={apply} close={() => add(false)} />}
    </>
  )
}
export function GatewayPanel({ initial }: { initial?: string }) {
  const { s, pop, toast } = useLab(),
    [state, set] = useState<GatewayState>(),
    [chosen, select] = useState(initial || ''),
    [issue, warn] = useState(''),
    [days, retention] = useState(0)
  const pending = useRef(false)
  async function refresh() {
    try {
      const state = await call('gatewayStatus', null)
      set(state)
      warn(state.problem || '')
    } catch (e) {
      warn(label(e))
    }
  }
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden && !pending.current) void refresh()
    }, 8000)
    return () => clearInterval(timer)
  }, [])
  const apply: Apply = async (req) => {
    if (pending.current) return
    pending.current = true
    try {
      const result = await call('gatewayManage', req)
      await refresh()
      if (!result.cancelled) toast(result.message)
      return result
    } catch (e) {
      const error = label(e)
      warn(error)
      toast(error)
    } finally {
      pending.current = false
    }
  }
  const active = state?.services.find((v) => v.id === chosen) || state?.services[0]
  if (!state) return <div className="gw">{issue || <Spin />}</div>
  return (
    <div className="gw gw-home">
      <section className="gw-panel">
        <div className="gw-line">
          <div className={'gw-mark ' + (state.enabled ? 'on' : '')}>
            <Activity />
          </div>
          <div className="gw-fill">
            <h3>
              {state.profile === 'Work' ? 'Browser' : state.profile} Gateway ·{' '}
              {state.enabled ? 'On' : 'Off'}
            </h3>
            <p>
              {state.enabled
                ? 'Only approved connections can use your apps.'
                : 'Choose an app to connect a tool or script. No clients have access while Gateway is off.'}
            </p>
          </div>
          <Glyph label="Refresh Gateway" icon={RefreshCw} onClick={refresh} />
          <button
            className="secondary"
            disabled={!state.allowed.length}
            onClick={() => apply({ op: 'settings', enabled: !state.enabled })}
          >
            <Power />
            {state.enabled ? 'Turn off' : 'Enable Gateway'}
          </button>
        </div>
        {issue && (
          <p role="alert" className="warn">
            {issue}
          </p>
        )}
        {!state.allowed.length && (
          <div className="gw-note">No external clients are configured for this library.</div>
        )}
        <details>
          <summary>Interfaces and retention</summary>
          <div className="gw-line gw-access">
            <Terminal />
            <div className="gw-fill">
              <b>CLI & MCP</b>
              <small>
                Windows helper ·{' '}
                {state.allowed
                  .filter((t) => t === 'cli' || t === 'mcp')
                  .map((t) => labelOf[t])
                  .join(', ') || 'Unavailable in this library'}
              </small>
            </div>
          </div>
          {state.enabled && <CopyBlock text={state.helper} />}
          <label className="gw-line gw-access">
            <Globe2 />
            <div className="gw-fill">
              <b>Local HTTP</b>
              <small>
                {!state.allowed.includes('http')
                  ? 'Unavailable in this library'
                  : state.port
                    ? '127.0.0.1 · port ' + state.port + ' · ' + state.streams + ' open responses'
                    : 'Off by default. Requires a separate approved client.'}
              </small>
            </div>
            <input
              type="checkbox"
              checked={!!state.settings.http}
              disabled={!state.allowed.includes('http') || !state.enabled}
              onChange={(e) => apply({ op: 'settings', http: e.target.checked })}
            />
          </label>
          {state.canWake && (
            <label className="gw-line gw-access">
              <Power />
              <div className="gw-fill">
                <b>Let approved CLI and MCP clients start Lab in the tray</b>
                <small>Off by default. Repository hooks never launch Lab.</small>
              </div>
              <input
                type="checkbox"
                checked={state.settings.wake}
                disabled={!state.enabled}
                onChange={(e) => apply({ op: 'settings', wake: e.target.checked })}
              />
            </label>
          )}
          <div className="gw-line gw-access">
            <label className="gw-fill">
              Default record retention in days<small>Apps and policy can set a shorter limit.</small>
            </label>
            <input
              aria-label="Record retention in days"
              type="number"
              min="1"
              max={state.retention}
              value={days || state.settings.retention}
              onChange={(e) => retention(Number(e.target.value))}
            />
            <button
              className="secondary"
              onClick={() => apply({ op: 'settings', retention: days })}
              disabled={
                !Number.isInteger(days) ||
                days === state.settings.retention ||
                days < 1 ||
                days > state.retention
              }
            >
              Apply
            </button>
          </div>
        </details>
      </section>
      {active ? (
        <>
          <div className="gw-line gw-select">
            <label className="gw-fill">
              Installed service
              <select
                aria-label="Installed service"
                value={active.id}
                onChange={(e) => select(e.target.value)}
              >
                {state.services.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary" onClick={() => call('launch', active.id)}>
              <ExternalLink />
              Open app
            </button>
          </div>
          <ServicePanel key={active.id} service={active} state={state} apply={apply} />
        </>
      ) : (
        <section className="gw-panel gw-empty">
          <Blocks />
          <h3>No programmable apps yet</h3>
          <p>Start with Developer Pulse or describe a service in Studio.</p>
          {s.policy.localPackages && (
            <button className="secondary" onClick={() => pop('examples')}>
              Browse examples
            </button>
          )}
        </section>
      )}
    </div>
  )
}
