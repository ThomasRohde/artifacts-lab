import { useState } from 'react'
import { KeyRound, Trash2, Plus, ShieldCheck, Square, CircleDot, ImagePlus } from 'lucide-react'
import { Modal, useLab, call, Glyph, date, display } from './common'
import { serviceNames, type ServiceType, type Credential } from '../shared/credentials'
const hints: Record<ServiceType, string> = {
  media:
    'Generate and edit images, transcribe recordings or create embeddings. Each request is billed separately to this OpenAI API key. Lab never uses the Copilot key here.',
  graph:
    'Microsoft Graph delegated access token. Request only the permissions you plan to use, such as Calendars.Read, Mail.Read, Tasks.Read or Contacts.Read. Reconnect at expiry.',
  google:
    'Google OAuth access token for Calendar, Gmail, Contacts or Tasks. Use only the scopes you need. Reconnect at expiry.',
  github:
    'Fine-grained GitHub token restricted to your repositories. Read-only Issues permission is sufficient to view issues.',
}
export function AccountGroup({ kind }: { kind: ServiceType }) {
  const { s } = useLab(),
    [add, show] = useState(false),
    [remove, clear] = useState<Credential>(),
    [issue, fail] = useState(''),
    [busy, wait] = useState(false)
  const media = kind === 'media',
    enabled = s.policy.profile === 'Personal' && (media ? s.policy.externalAI : s.policy.serviceAccess),
    name = serviceNames[kind]
  const entries = s.credentials.filter((k) => k.kind === kind)
  return (
    <section className="group accountGroup">
      <div className="row">
        <div>{media ? <ImagePlus /> : <KeyRound />}</div>
        <div className="grow">
          <b>{name}</b>
          <small>
            {media
              ? 'Separately metered · Windows encrypted storage'
              : 'Personal account · Windows encrypted storage'}
          </small>
        </div>
        {enabled ? (
          <button
            className="secondary"
            onClick={() => {
              fail('')
              show(true)
            }}
          >
            <Plus />
            {media ? 'Connect media' : 'Add account'}
          </button>
        ) : (
          <span className="tag">Disabled</span>
        )}
      </div>
      <p>{hints[kind]}</p>
      {entries.map((c) => (
        <div key={c.id} className="row">
          <ShieldCheck size={18} />
          <div className="grow">
            <b>{c.label}</b>
            <small>
              {c.verified
                ? 'Used successfully this session'
                : 'Saved · waiting for a successful request'}
            </small>
          </div>
          <Glyph icon={Trash2} label={'Disconnect ' + c.label} onClick={() => clear(c)} />
        </div>
      ))}
      {remove && (
        <Modal title={'Disconnect ' + remove.label + '?'} close={() => clear(undefined)}>
          <section className="form">
            <p>
              Lab will remove the saved credential and stop pending access. Requests already sent may
              complete. You can also revoke access at the service.
            </p>
            <div className="actions">
              <button onClick={() => clear(undefined)}>Cancel</button>
              <button
                className="danger"
                onClick={async () => {
                  await call('credential', { command: 'remove', kind, id: remove.id })
                  clear(undefined)
                }}
              >
                Disconnect
              </button>
            </div>
          </section>
        </Modal>
      )}
      {add && (
        <Modal title={'Connect ' + name} close={() => show(false)}>
          <form
            className="form secret"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget,
                el = form.elements.namedItem('secret') as HTMLInputElement
              const label = (form.elements.namedItem('label') as HTMLInputElement).value
              const value = el.value
              el.value = ''
              wait(true)
              try {
                await call('credential', { command: 'save', kind, value, label })
                show(false)
              } catch (e) {
                fail((e as Error).message)
              } finally {
                wait(false)
              }
            }}
          >
            <p>{hints[kind]}</p>
            <label>
              Account label
              <input name="label" maxLength={44} placeholder="Personal" required />
            </label>
            <label>
              {media ? 'OpenAI API key' : kind === 'github' ? 'GitHub token' : 'Access token'}
              <input
                type="password"
                name="secret"
                autoComplete="new-password"
                maxLength={8192}
                required
              />
            </label>
            <small>
              Use a name you recognize. Only the host can use this credential. Saving makes no requests.
              Review the destination and billing before first use.
            </small>
            {issue && (
              <p className="warn" role="alert">
                {issue}
              </p>
            )}
            <div className="actions">
              <button type="button" onClick={() => show(false)}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={busy}>
                Save connection
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
export function RuntimeActivity() {
  const { s } = useLab()
  if (!s.tasks.length) return null
  return (
    <section className="group">
      <h2>Runtime AI</h2>
      {s.tasks.slice(0, 30).map((task) => {
        const p = s.projects.find((x) => x.id === task.appId)
        return (
          <details className="past" key={task.id}>
            <summary>
              <span className={'runTag ' + (task.status === 'Complete' ? 'Completed' : task.status)}>
                {task.status}
              </span>{' '}
              {p ? display(p).name : 'Application'} · {date(task.at)} · {task.calls}{' '}
              {task.calls === 1 ? 'request' : 'requests'}
            </summary>
            <p>{task.route}</p>
            {task.timeline.map((item, k) => (
              <div key={k} className="trace">
                <CircleDot />
                {item.event}
                <small>{new Date(item.at).toLocaleTimeString()}</small>
              </div>
            ))}
            {task.issue && <p className="warn">{task.issue}</p>}
            {!task.end && (
              <button onClick={() => call('cancelTask', task.id)}>
                <Square />
                Stop task
              </button>
            )}
          </details>
        )
      })}
    </section>
  )
}
