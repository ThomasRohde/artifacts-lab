import { catalogue } from '../contracts/catalog'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
} from 'react'
import {
  Bot,
  CodeXml,
  Orbit,
  Sun,
  LoaderCircle,
  X,
  type LucideIcon,
  Check,
  LockKeyhole,
} from 'lucide-react'
import type { Project, Snapshot, Shell, Media, ShellEvent } from '../shared/types'
import type { Manifest } from '../shared/project'
import { builtin, pretty } from '../shared/capabilities'
import { artwork, logo } from '../shared/art'
import {
  developmentRoute,
  selectedModel,
  describe,
  names,
  providers,
  type AgentSettings,
  type Provider,
} from '../shared/agent'
declare global {
  interface Window {
    desktop: Shell
  }
}
export type Page = Extract<ShellEvent, { kind: 'navigate' }>['page']
export type Panel = { name: string; id?: string; media?: Media; before?: Media; version?: string }
type UI = {
  s: Snapshot
  go: (page: Page, id?: string, panel?: string) => void
  panel?: Panel
  pop: (name?: string, id?: string, extra?: Partial<Panel>) => void
  toast: (t: string) => void
  refresh: () => Promise<Snapshot>
}
export const Context = createContext<UI>(null!)
export const useLab = () => useContext(Context)
export const call: Shell['call'] = (k, v) => window.desktop.call(k, v)
export function Glyph({
  label,
  icon: Icon,
  size = 17,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; size?: number }) {
  return (
    <button className={'glyph ' + className} title={label} aria-label={label} {...rest}>
      <Icon size={size} />
    </button>
  )
}
export function Art({ m, size = 40 }: { m?: Manifest; size?: number }) {
  return (
    <img
      draggable="false"
      alt=""
      className={m ? 'iconArt' : 'logo'}
      width={size}
      height={size}
      src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(m ? artwork(m.icon, m.tone) : logo)}
    />
  )
}
export function AgentIcon({ id }: { id: Provider }) {
  const Icon = { codex: CodeXml, claude: Sun, agy: Orbit, copilot: Bot }[id]
  return (
    <span className={'agentMark ' + id}>
      <Icon size={16} />
    </span>
  )
}
export function Spin() {
  return <LoaderCircle aria-label="Working" className="spin" size={16} />
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <Icon size={28} />
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="heading">
      <h1>{title}</h1>
      {children}
    </div>
  )
}
export function Modal({
  title,
  children,
  wide = false,
  close,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  close?: () => void
}) {
  const { pop } = useLab(),
    d = useRef<HTMLDialogElement>(null),
    [error, fail] = useState('')
  useEffect(() => {
    const onError = (e: PromiseRejectionEvent) => fail(e.reason?.message || 'Please try again.')
    window.addEventListener('unhandledrejection', onError)
    return () => window.removeEventListener('unhandledrejection', onError)
  }, [])
  useEffect(() => {
    const el = d.current!
    el.showModal()
    return () => el.close()
  }, [])
  const dismiss = close || (() => pop())
  return (
    <dialog
      ref={d}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (
          e.target === d.current &&
          !(
            e.clientX > d.current.getBoundingClientRect().left &&
            e.clientX < d.current.getBoundingClientRect().right &&
            e.clientY > d.current.getBoundingClientRect().top &&
            e.clientY < d.current.getBoundingClientRect().bottom
          )
        )
          dismiss()
      }}
    >
      <div className="dialogHead">
        <h2>{title}</h2>
        <Glyph label="Close" icon={X} onClick={dismiss} />
      </div>
      {error && (
        <div className="dialogError" role="alert">
          {error}
        </div>
      )}
      {children}
    </dialog>
  )
}
export function date(t: number) {
  return new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export const available = (s: Snapshot) => s.projects.filter((p) => !p.archived)
export const display = (p: Project) => p.installed?.manifest || p.manifest
export const changed = (p: Project) => !!p.installed && p.draftHash !== p.installed.hash
export function useMedia(media?: Media) {
  const enabled = useLab().s.policy.attachments
  const [url, set] = useState<string>()
  useEffect(() => {
    let mounted = true
    set(undefined)
    if (enabled && media?.mime.startsWith('image/'))
      void call('media', media.hash).then((url) => {
        if (mounted) set(url)
      })
    return () => {
      mounted = false
    }
  }, [media?.hash, enabled])
  return enabled ? url : undefined
}
export function Thumb({ m, caption, appId }: { m: Media; caption?: string; appId?: string }) {
  const { pop } = useLab(),
    url = useMedia(m)
  if (m.mime === 'text/plain') return <small className="tag">{m.name}</small>
  return (
    <button
      className="thumb"
      onClick={() => pop('image', appId, { media: m })}
      title={'Enlarge ' + m.name}
    >
      {url && <img alt={m.name} src={url} />}
      <span>{caption || m.name}</span>
    </button>
  )
}
export const billing = (s: Snapshot, r: AgentSettings) =>
  describe(r, s.agents, s.key, s.policy.profile === 'Work')
export function actionName(action: string) {
  const [kind, subject, ...rest] = action.split('/')
  if (kind === 'cap' || kind === 'bg')
    return (kind === 'bg' ? 'Background · ' : '') + (catalogue.get(subject)?.name || subject)
  if (kind === 'web') return 'Read public data from ' + subject
  if (kind === 'ai')
    return 'Runtime AI · ' + (subject === 'copilot' ? 'GitHub Copilot' : 'Codex') + ' / ' + rest.at(-1)
  if (kind === 'tool' || kind === 'refresh') {
    const label =
      builtin(subject, rest[0])?.label ||
      pretty(rest[0]) + (subject?.startsWith('codex.') ? ' · ' + pretty(subject) : '')
    return (kind === 'refresh' ? 'Background refresh · ' : '') + label
  }
  const names: Record<string, string> = {
    copy: 'Write to clipboard',
    paste: 'Read clipboard',
    open: 'Choose a text file to open',
    save: 'Choose where to save a text file',
    schedule: 'Schedule background work',
    notify: 'Windows notifications',
  }
  return names[action] || action
}
export function Route({
  r,
  compact = false,
  change,
}: {
  r: AgentSettings
  compact?: boolean
  change?: () => void
}) {
  const { s } = useLab(),
    b = billing(s, r)
  if (
    s.build === 'Work' &&
    !r.keyId &&
    !r.identity &&
    !s.agents.find((x) => x.id === r.provider)?.identity
  )
    return null
  return (
    <span
      className={'route ' + (r.keyId ? 'metered' : '')}
      title={[b.agent, b.provider, b.model, b.cost, b.identity].join(' · ')}
    >
      {!compact && <b>{b.agent}</b>}
      {change ? (
        <button className="modelLink" title="Change model and effort" onClick={change}>
          {b.provider} / {b.model}
        </button>
      ) : (
        <span>
          {b.provider} / {b.model}
        </span>
      )}
      <span>
        {b.cost} · {b.identity}
      </span>
    </span>
  )
}
export function CopilotAction({
  action,
  label,
  primary,
}: {
  action: 'connect' | 'disconnect' | 'plan'
  label: string
  primary?: boolean
}) {
  const { s, refresh, toast } = useLab()
  const [pending, setPending] = useState(false)
  const checking = action !== 'disconnect' && (pending || s.discovering)
  return (
    <button
      className={primary ? 'primary' : 'link'}
      disabled={pending || checking}
      title={
        action === 'connect'
          ? 'Check the account and models in your installed GitHub Copilot CLI. Lab remembers this choice.'
          : undefined
      }
      onClick={async () => {
        if (!window.desktop.copilot) return
        setPending(true)
        try {
          const identity = s.agents.find((a) => a.id === 'copilot')?.identity
          if (action === 'plan' && !identity)
            throw Error('Review your GitHub account in Connections first.')
          await window.desktop.copilot(action === 'plan' ? { plan: identity! } : action)
          const state = await refresh()
          const agent = state.agents.find((x) => x.id === 'copilot')
          if (action === 'disconnect') toast('Disconnected. Your CLI stays signed in.')
          else if (agent?.available)
            toast('Connected to ' + agent.identity + ' · ' + agent.models.length + ' models')
        } catch (e) {
          toast((e as Error).message)
        } finally {
          setPending(false)
        }
      }}
    >
      {checking ? (
        <>
          <Spin />
          Checking Copilot…
        </>
      ) : (
        label
      )}
    </button>
  )
}
export function AgentPicker({ r, onPick }: { r: AgentSettings; onPick: (r: AgentSettings) => void }) {
  const { s, go } = useLab()
  if (s.localCopilot && r.provider === 'copilot' && !r.keyId && !s.localCopilot.remembered)
    return s.localCopilot.path ? (
      <CopilotAction action="connect" label="Use my Copilot CLI" />
    ) : (
      <button className="link" onClick={() => go('Connections')}>
        Set up Copilot
      </button>
    )
  if (s.build === 'Work' && !s.policy.providers.length)
    return (
      <button className="link" onClick={() => go('Connections')}>
        Connections
      </button>
    )
  return (
    <select
      className="agentPicker"
      aria-label="Choose agent"
      title="Choose agent and billing"
      value={r.keyId ? 'key' : r.provider}
      onChange={(e) => {
        const id = e.target.value as Provider | 'key'
        onPick(
          id === 'key'
            ? { provider: 'copilot', keyId: s.key!.id, model: s.key!.model, review: r.review }
            : developmentRoute(s.settings, id, r.review),
        )
      }}
    >
      {providers
        .filter((id) => s.build !== 'Work' || s.policy.providers.includes(id) || id === r.provider)
        .map((id) => {
          const permitted = s.policy.providers.includes(id),
            a = s.agents.find((x) => x.id === id)
          return (
            <option key={id} disabled={!permitted} value={id}>
              {names[id]}
              {!permitted
                ? s.build === 'Work'
                  ? ' · Not connected'
                  : ' · Blocked'
                : a && !a.available
                  ? ' · ' + (a.status ? 'Paused' : 'Unavailable')
                  : ''}
            </option>
          )
        })}
      {(s.key || r.keyId) && (
        <option value="key" disabled={!s.key}>
          Copilot · {s.key ? 'OpenAI API' : 'Key missing'}
        </option>
      )}
    </select>
  )
}
export function AgentOptions({
  r,
  save,
  close,
}: {
  r: AgentSettings
  save: (v: AgentSettings) => void
  close: () => void
}) {
  const { s, go } = useLab()
  const [value, set] = useState(r)
  const a = s.agents.find((x) => x.id === value.provider),
    models = value.keyId ? [] : a?.models || []
  const selected = value.keyId ? undefined : selectedModel(a, value.model)
  return (
    <Modal title="Agent & model" close={close}>
      <section className="form">
        <label>
          Development agent
          <AgentPicker r={value} onPick={set} />
        </label>
        {!value.keyId && !!models.length && (
          <div className="spread">
            <label>
              Model
              <select
                value={selected?.id || ''}
                onChange={(e) =>
                  set({ ...value, model: e.target.value, effort: undefined, identity: a?.identity })
                }
              >
                {!selected && (
                  <option disabled value="">
                    {value.model} · Unavailable
                  </option>
                )}
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {!!selected?.efforts.length && (
              <label>
                Effort
                <select
                  value={value.effort || ''}
                  onChange={(e) => set({ ...value, effort: e.target.value || undefined })}
                >
                  <option value="">Default</option>
                  {selected.efforts.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        <label>
          Mode
          <select
            value={value.review ? 'Review' : 'Edit'}
            onChange={(e) => set({ ...value, review: e.target.value === 'Review' })}
          >
            <option>Edit</option>
            <option>Review</option>
          </select>
        </label>
        <div className="well">
          <Route r={value} />
          <p>
            {value.keyId
              ? 'Uses your separately billed OpenAI key. Each request can cost money. No automatic repair.'
              : a?.issue || a?.detail || 'Checking local connections…'}
          </p>
          <small>
            {value.review
              ? 'Discussion only. No draft changes.'
              : 'Can update your draft. Installation is always a separate action.'}{' '}
            {!value.keyId && selected?.images ? 'Images supported.' : 'Text files only.'}
          </small>
        </div>
        <div className="actions">
          <button
            onClick={() => {
              close()
              go('Connections')
            }}
          >
            Connections
          </button>
          <button
            className="primary"
            disabled={!value.keyId && !!value.model && !selected}
            onClick={() => {
              save({
                ...value,
                identity: value.keyId ? undefined : a?.identity,
                model: value.keyId ? value.model : selected?.id,
                effort: selected?.efforts.includes(value.effort || '') ? value.effort : undefined,
              })
              close()
            }}
          >
            <Check />
            Apply
          </button>
        </div>
      </section>
    </Modal>
  )
}
export function RuntimePicker({ p }: { p?: Project }) {
  const { s } = useLab(),
    selected = p ? p.runtime : s.settings.runtime
  const a = s.agents.find((x) => x.id === 'codex'),
    list: AgentSettings[] = []
  if (a?.runtime)
    for (const m of a.models) list.push({ provider: 'codex', model: m.id, identity: a.identity })
  if (s.policy.profile === 'Personal' && s.key)
    list.push({ provider: 'copilot', model: s.key.model, keyId: s.key.id })
  const active = selected || (p ? s.settings.runtime : undefined)
  const i = selected
    ? list.findIndex(
        (x) =>
          x.keyId === selected.keyId &&
          x.provider === selected.provider &&
          (!selected.model ? billing(s, selected).model === x.model : selected.model === x.model) &&
          (!selected.identity || selected.identity === x.identity),
      )
    : -1
  return (
    <div className="form">
      <label>
        Runtime AI
        <select
          aria-label="Runtime AI"
          value={selected && i === -1 ? 'missing' : i}
          disabled={!s.policy.externalAI}
          onChange={(e) => {
            const route = list[Number(e.target.value)]
            if (p) void call('runtime', { id: p.id, route })
            else void call('settings', { runtime: route })
          }}
        >
          <option value="-1">{p ? 'Use Lab default' : 'Off'}</option>
          {selected && i === -1 && (
            <option value="missing" disabled>
              Review connection
            </option>
          )}
          {list.map((x, j) => (
            <option value={j} key={j}>
              {x.keyId ? 'Copilot · Metered API' : 'Codex · ChatGPT'} / {x.model}
            </option>
          ))}
        </select>
      </label>
      {active ? (
        <Route r={active} />
      ) : (
        <small>
          <LockKeyhole size={13} /> Runtime AI is off
        </small>
      )}
    </div>
  )
}
