import { useState, type ReactNode } from 'react'
import {
  FileUp,
  CalendarDays,
  GitBranch,
  Sparkles,
  ShieldCheck,
  Trash2,
  Plus,
  Braces,
  Cable,
  KeyRound,
  ListChecks,
  RotateCw,
  Unplug,
} from 'lucide-react'
import { AccountGroup } from './Accounts'
import { Modal, useLab, call, Glyph, date, Spin } from './common'
import type { ServiceChange } from '../shared/services'
import type { Tool } from '../shared/types'
import './service.css'

function MappingForm({ close, tools }: { close: () => void; tools: Tool[] }) {
  const work = useLab().s.build === 'Work'
  const [index, select] = useState(0),
    [issue, fail] = useState(''),
    tool = tools[index]
  if (!tool) return null
  const schema = { ...tool.inputSchema, type: 'object', additionalProperties: false }
  return (
    <Modal title="Review a connector action" close={close} wide>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget),
            get = (name: string) => String(form.get(name) || '').trim()
          try {
            await call('service', {
              type: 'map',
              spec: {
                title: get('title'),
                description: get('description'),
                type: get('type') === 'service' ? 'service' : 'device',
                ...(get('type') === 'sensor' ? { reading: true } : {}),
                server: tool.server,
                operation: tool.tool,
                input: JSON.parse(get('input')),
                output: JSON.parse(get('output')),
              },
            })
            close()
          } catch (e) {
            fail(e instanceof SyntaxError ? 'Check the JSON in each schema.' : (e as Error).message)
          }
        }}
      >
        <p>
          Only expose an operation you trust. Actions require review each time.{' '}
          {!work &&
            'Choose a sensor only for a trusted local reader with no arguments. Apps can ask to remember sensor access.'}
        </p>
        <label>
          Operation
          <select value={index} onChange={(e) => select(Number(e.target.value))}>
            {tools.map((t, i) => (
              <option key={i} value={i}>
                {t.service} · {t.tool}
              </option>
            ))}
          </select>
        </label>
        <small>{tool.description}</small>
        <fieldset key={index} className="serviceFields">
          <label>
            Available to
            <select name="type">
              <option value="service">Services</option>
              {!work && <option value="device">Device command</option>}
              {!work &&
                tool.readOnly &&
                tool.source === 'local' &&
                (tool.inputSchema as { type?: string }).type === 'object' &&
                !Object.keys((tool.inputSchema as { properties?: object }).properties || {}).length && (
                  <option value="sensor">Device sensor · allow repeated reads</option>
                )}
            </select>
          </label>
          <label>
            Action name
            <input name="title" placeholder="Look up a journey" maxLength={100} required />
          </label>
          <label>
            What it does and where the data goes
            <input
              name="description"
              placeholder="Reads a timetable from my travel service"
              maxLength={400}
              required
            />
          </label>
          <div className="schemaPair">
            <label>
              Input schema
              <textarea
                name="input"
                rows={8}
                spellCheck={false}
                defaultValue={JSON.stringify(schema, null, 2)}
                required
              />
            </label>
            <label>
              Output schema
              <textarea
                name="output"
                rows={8}
                spellCheck={false}
                placeholder={'{\n  "type": "string"\n}'}
                required
              />
            </label>
          </div>
          <small>
            Use a closed object for inputs and specify the output type. Remove credentials, defaults and
            unsupported constraints. The connector must already match this contract.
          </small>
        </fieldset>
        {issue && (
          <p role="alert" className="warn">
            {issue}
          </p>
        )}
        <div className="actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Enable this action
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function ServiceHub({ children }: { children: ReactNode }) {
  const { s, toast } = useLab(),
    [busy, wait] = useState(''),
    [edit, show] = useState(false),
    [remove, choose] = useState<{ name: string; change: ServiceChange }>(),
    [issue, fail] = useState('')
  const svc = s.services,
    personal = s.policy.profile === 'Personal',
    enabled = personal && s.policy.serviceAccess
  const tools = s.tools.filter((t) => t.source === 'local' || t.source === 'codex')
  async function change(change: ServiceChange) {
    wait(change.type)
    fail('')
    try {
      await call('service', change)
      choose(undefined)
      if (change.type === 'remove' || ('on' in change && !change.on))
        toast('Disconnected. Pending access has stopped.')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait('')
    }
  }
  const google = svc.google || []
  return (
    <div className="services">
      <p className="sectionHint">
        Connect an account once. You decide which apps can read or change its data.
      </p>
      {enabled ? (
        <section className="group setupServices">
          <div className="row">
            <span className="serviceIcon">
              <CalendarDays />
            </span>
            <div className="grow">
              <b>Google Calendar &amp; Gmail</b>
              <small>
                {google.length
                  ? 'Read only · Using your Google sign-in'
                  : svc.gog
                    ? 'Existing Google CLI detected · Read only'
                    : 'Connect a Google account in Advanced or import a calendar below.'}
              </small>
              {google.map((a) => (
                <small key={a.id}>
                  {a.label} ·{' '}
                  {[
                    a.permissions.includes('calendar.events.read') ? 'Calendar' : '',
                    a.permissions.includes('mail.messages.search') ? 'Gmail' : '',
                  ]
                    .filter(Boolean)
                    .join(' & ')}
                </small>
              ))}
            </div>
            {!!(svc.gog || google.length) && (
              <>
                {google.length > 0 && (
                  <Glyph
                    icon={Unplug}
                    label="Disconnect Google"
                    onClick={() => choose({ name: 'Google', change: { type: 'google', on: false } })}
                  />
                )}
                <button
                  disabled={!!busy}
                  className={google.length ? 'secondary' : 'primary'}
                  onClick={() => change({ type: 'google', on: true })}
                >
                  {busy === 'google' ? <Spin /> : google.length ? <RotateCw /> : null}
                  {google.length ? 'Reconnect' : 'Use Google sign-in'}
                </button>
              </>
            )}
          </div>
          <div className="row">
            <span className="serviceIcon">
              <GitBranch />
            </span>
            <div className="grow">
              <b>GitHub</b>
              <small>
                {svc.github
                  ? 'Read issues · Account ' + svc.github
                  : svc.cli
                    ? 'Existing GitHub CLI detected · Read repository issues'
                    : 'Choose Add account in Advanced to connect a repository.'}
              </small>
            </div>
            {!!(svc.cli || svc.github) && (
              <>
                {svc.github && (
                  <Glyph
                    icon={Unplug}
                    label="Disconnect GitHub CLI"
                    onClick={() => choose({ name: 'GitHub CLI', change: { type: 'github', on: false } })}
                  />
                )}
                <button
                  disabled={!!busy}
                  className="secondary"
                  onClick={() => change({ type: 'github', on: true })}
                >
                  {busy === 'github' ? <Spin /> : svc.github ? <RotateCw /> : null}
                  {svc.github ? 'Reconnect' : 'Use GitHub sign-in'}
                </button>
              </>
            )}
          </div>
          <div className="row">
            <span className="serviceIcon">
              <FileUp />
            </span>
            <div className="grow">
              <b>Calendar, contacts &amp; tasks</b>
              <small>
                Import a private copy from Outlook, Google or a file. Supports ICS, vCard and Lab JSON.
              </small>
            </div>
            <button
              className="secondary"
              disabled={!!busy || !s.policy.nativeFiles}
              onClick={() => change({ type: 'import' })}
            >
              {busy === 'import' ? <Spin /> : <Plus />}Import file
            </button>
          </div>
          {svc.imports.map((v) => (
            <div className="row linkedSource" key={v.id}>
              <ListChecks size={18} />
              <div className="grow">
                <b>{v.name}</b>
                <small>
                  {Object.entries(v.counts)
                    .map(([k, n]) => n + ' ' + (n === 1 ? k.slice(0, -1) : k))
                    .join(' · ')}{' '}
                  · Snapshot from {date(v.at)}
                </small>
              </div>
              <Glyph
                icon={Trash2}
                label={'Remove ' + v.name}
                onClick={() => choose({ name: v.name, change: { type: 'remove', id: v.id } })}
              />
            </div>
          ))}
        </section>
      ) : (
        <p className="group">
          {personal
            ? 'Turn on service access in Settings to use connected accounts.'
            : 'Connected accounts in this profile are managed by Work policy.'}
        </p>
      )}
      {issue && (
        <p className="warn" role="alert">
          {issue}
        </p>
      )}
      <div className="serviceNote">
        <ShieldCheck size={17} />
        <span>
          Apps receive only the approved result. Remove a grant in Permissions to stop future access.
        </span>
      </div>
      {personal && (
        <details className="group serviceSection">
          <summary>
            <Sparkles />
            <span>
              Media &amp; embeddings<small>OpenAI API · Billed separately</small>
            </span>
          </summary>
          <AccountGroup kind="media" />
        </details>
      )}
      {enabled && (
        <details className="group serviceSection">
          <summary>
            <KeyRound />
            <span>
              Advanced account options
              <small>Microsoft 365, Google Workspace and GitHub access tokens</small>
            </span>
          </summary>
          <AccountGroup kind="graph" />
          <AccountGroup kind="google" />
          <AccountGroup kind="github" />
        </details>
      )}
      <details className="group serviceSection">
        <summary>
          <Cable />
          <span>
            Custom connectors<small>Review servers and map actions to services or devices</small>
          </span>
        </summary>
        {s.policy.serviceAccess && (
          <>
            <div className="row">
              <Braces />
              <div className="grow">
                <b>Reviewed actions</b>
                <small>
                  {tools.length
                    ? 'Only the mappings you enable are visible to apps.'
                    : 'Connect a compatible service below to add a mapping.'}
                </small>
              </div>
              <button disabled={!tools.length} className="secondary" onClick={() => show(true)}>
                <Plus />
                Map action
              </button>
            </div>
            {svc.mappings.map((m) => (
              <div className="row" key={m.id}>
                <div className="grow">
                  <b>{m.title}</b>
                  <small>
                    {m.reading ? 'Sensor' : m.type} · {m.operation} ·{' '}
                    {m.available
                      ? 'Ready for approval'
                      : 'Changed or unavailable. Review a new mapping.'}
                  </small>
                </div>
                <Glyph
                  label={'Remove ' + m.title}
                  icon={Trash2}
                  onClick={() => choose({ name: m.title, change: { type: 'remove', id: m.id } })}
                />
              </div>
            ))}
          </>
        )}
        {children}
      </details>
      {edit && <MappingForm tools={tools} close={() => show(false)} />}
      {remove && (
        <Modal title={'Disconnect ' + remove.name + '?'} close={() => choose(undefined)}>
          <div className="form">
            <p>
              Lab will remove this connection and interrupt pending requests. Apps may keep information
              already received. The original account or file will be unchanged.
            </p>
            {issue && (
              <p role="alert" className="warn">
                {issue}
              </p>
            )}
            <div className="actions">
              <button onClick={() => choose(undefined)}>Cancel</button>
              <button className="danger" disabled={!!busy} onClick={() => change(remove.change)}>
                Disconnect
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
