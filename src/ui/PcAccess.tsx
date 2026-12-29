import { useEffect, useState } from 'react'
import { ShieldAlert, Terminal, ChevronRight, MonitorCog } from 'lucide-react'
import type { Manifest, Source } from '../shared/project'
import type { Project, Approval } from '../shared/types'
import { intents, intentId } from '../contracts/manifest'
import { call, date, useLab } from './common'
export const hasPc = (m?: Manifest) =>
  !!m && intents(m).some((i) => ['pc.execute', 'pc.run'].includes(intentId(i)))
const modes = { read: 'Inspect', change: 'Make changes', remove: 'Remove items' }
function ParameterReview({ value }: { value: unknown }) {
  if (typeof value === 'string') return <pre>{value}</pre>
  if (Array.isArray(value) && value.length) {
    if (value.every((v) => typeof v === 'string' && !/[\r\n]/.test(v)))
      return <pre>{value.join('\n')}</pre>
    if (
      value.every(
        (v) => v && typeof v === 'object' && typeof v.path === 'string' && !/[\r\n]/.test(v.path),
      )
    ) {
      return (
        <div>
          <pre>{value.map((item) => item.path).join('\n')}</pre>
          <details>
            <summary>
              All fields · {value.length} {value.length === 1 ? 'item' : 'items'}
            </summary>
            <pre>{JSON.stringify(value, null, 2)}</pre>
          </details>
        </div>
      )
    }
  }
  return <pre>{JSON.stringify(value, null, 2)}</pre>
}
export function PcDetails({ a }: { a: Approval }) {
  const v = a.pc!
  const params = JSON.parse(v.parameters)
  const details = Object.entries(params)
  const [open, toggle] = useState(false)
  return (
    <div className="pcDetails">
      <div className="pcPurpose">
        <MonitorCog size={19} />
        <div>
          <b>{a.detail}</b>
          <small>
            {v.external ? 'Requested by ' + v.external + ' · ' : ''}
            {modes[v.access]} · {v.operation} · {v.runtime}
            {a.job ? ' · Background task' : ''}
          </small>
        </div>
      </div>
      {!!(details.length || v.directory || v.args.length || v.runtime === 'executable') && (
        <section className="pcScope">
          {v.runtime === 'executable' && (
            <div>
              <small>Program</small>
              {v.program}
            </div>
          )}
          {v.directory && (
            <div>
              <small>Working folder</small>
              {v.directory}
            </div>
          )}
          {details.map(([k, val]) => (
            <div key={k}>
              <small>{k}</small>
              <ParameterReview value={val} />
            </div>
          ))}
          {!!v.args.length && (
            <div>
              <small>Arguments</small>
              <pre>{JSON.stringify(v.args, null, 2)}</pre>
            </div>
          )}
        </section>
      )}
      <div className="pcWarning">
        <ShieldAlert size={18} />
        <div>
          <b>{v.elevated ? 'Administrator access requested' : 'Runs as your Windows account'}</b>
          <p>
            {v.elevated
              ? 'Windows will ask for approval. This program could make system-wide changes. '
              : 'This code can read or change files and use the network. '}
            {v.access === 'read'
              ? 'Windows does not enforce the app’s stated read-only intent.'
              : 'Only approve code you trust.'}
          </p>
          {v.external && <p>The declared result will also be shared with this client.</p>}
        </div>
      </div>
      <details onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>
          <Terminal size={15} />
          Review command and source
        </summary>
        {open && (
          <>
            <p>Windows program and arguments</p>
            <pre>{JSON.stringify(v.command, null, 2)}</pre>
            <p>Program SHA-256</p>
            <pre>{v.digest}</pre>
            <p>App build</p>
            <pre>{v.hash}</pre>
            <p>
              {v.directory || 'Temporary app folder'} · {Math.ceil(v.timeoutMs / 1000)} s limit
            </p>
            {Object.entries(v.sources).map(([file, text]) => (
              <div key={file}>
                <b>{file}</b>
                <pre>{text}</pre>
              </div>
            ))}
            <p>Standard input</p>
            <pre>{v.parameters}</pre>
          </>
        )}
      </details>
    </div>
  )
}
function Compare({ app }: { app: Project }) {
  const [view, set] = useState<{ now: Source; old?: Source }>()
  const [failed, problem] = useState(false)
  useEffect(() => {
    let live = true
    Promise.all([
      call('source', { id: app.id, hash: app.draftHash }),
      app.installed ? call('source', { id: app.id, hash: app.installed.hash }) : undefined,
    ])
      .then(([now, old]) => {
        if (live) set({ now, old })
      })
      .catch(() => {
        if (live) problem(true)
      })
    return () => {
      live = false
    }
  }, [app.id, app.draftHash, app.installed?.hash])
  if (failed) return <p>Couldn’t load both versions. Open the source in Studio.</p>
  if (!view) return <p>Reading source…</p>
  const files = (s: Source) =>
    ({ 'manifest.json': JSON.stringify(s.manifest, null, 2), 'app.tsx': s.tsx, ...s.native }) as Record<
      string,
      string
    >
  const a = files(view.now),
    b = view.old ? files(view.old) : {}
  return (
    <div className="pcCompare">
      {[...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => (
        <details key={k}>
          <summary>
            {k} · {a[k] === b[k] ? 'Unchanged' : !(k in a) ? 'Removed' : !(k in b) ? 'New' : 'Changed'}
          </summary>
          {b[k] && a[k] !== b[k] && (
            <>
              <small>Installed</small>
              <pre>{b[k]}</pre>
            </>
          )}
          {a[k] && (
            <>
              <small>Proposed</small>
              <pre>{a[k]}</pre>
            </>
          )}
        </details>
      ))}
    </div>
  )
}
export function PcInstall({ app }: { app: Project }) {
  const [open, set] = useState(false)
  if (!hasPc(app.manifest) && !hasPc(app.installed?.manifest)) return null
  return (
    <div className="well pcInstall">
      <b>
        <MonitorCog size={17} /> {hasPc(app.manifest) ? 'PC Access · Ask first' : 'PC Access removed'}
      </b>
      {hasPc(app.manifest) && (
        <p>
          Installing grants no PC access. A program you later approve can act as your Windows account.
        </p>
      )}
      {!!app.installed && <p>Changing this build clears its saved native approvals.</p>}
      {app.manifest.pc?.operations.map((o) => (
        <div className="pcOperation" key={o.id}>
          <div>
            {o.purpose}
            <small>
              {o.file || o.executable} · {o.runtime}
              {o.background ? ' · Background' : ''}
            </small>
          </div>
          <b>{o.elevated ? 'Administrator' : modes[o.access]}</b>
        </div>
      ))}
      {intents(app.manifest).some((i) => intentId(i) === 'pc.run') && (
        <p className="warn">May request custom scripts and executables at run time.</p>
      )}
      <details onToggle={(e) => set(e.currentTarget.open)}>
        <summary>Review source{app.installed ? ' and compare versions' : ''}</summary>
        {open && <Compare app={app} />}
      </details>
    </div>
  )
}
export function PcHistory({ id }: { id: string }) {
  const { s } = useLab(),
    history = s.pcAudit.filter((h) => h.app === id)
  const [open, expand] = useState(false)
  if (!history.length) return null
  return (
    <div className="well pcInstall">
      <button className="link" aria-expanded={open} onClick={() => expand(!open)}>
        Recent PC operations · {history.length}
        <ChevronRight size={14} />
      </button>
      {open && (
        <>
          <p>
            Lab keeps timing and outcomes. Commands, output and file contents stay out of this history.
          </p>
          {history.slice(0, 40).map((h, i) => (
            <div className="pcOperation" key={i}>
              <div>
                {h.operation}
                <small>
                  {date(h.at)} · {h.context} · {h.runtime}
                  {h.elevated ? ' · Administrator' : ''}
                </small>
              </div>
              <div>
                {h.outcome}
                <small>{(h.duration / 1000).toFixed(1)} s</small>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
