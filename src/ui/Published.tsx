import { useState } from 'react'
import { Database, Boxes } from 'lucide-react'
import { useLab, Art, call, date, display, Empty } from './common'
import { catalogue } from '../contracts/catalog'
import { intentId, intents } from '../contracts/manifest'
import type { Project } from '../shared/types'
export function InstallDisclosure({ p }: { p: Project }) {
  const { s } = useLab(),
    m = p.manifest
  const specs = intents(m)
  const items = specs.map((i) => catalogue.get(intentId(i))!).filter(Boolean)
  const usable = items.filter((d) => s.capabilities.some((c) => c.id === d.id && !c.blocked))
  const paid = usable.some((d) => d.billing !== 'none'),
    external = usable.filter((d) => ['transfer', 'external'].includes(d.effect))
  const published = m.publishes || []
  if (!specs.length && !published.length && !m.background)
    return <small>Private data stays with this app. No connected operations requested.</small>
  return (
    <section className="well disclosure">
      <b>What this app can request</b>
      {(['required', 'optional'] as const).map((key) =>
        m.capabilities?.[key].length ? (
          <div key={key}>
            <small>{key === 'required' ? 'Required' : 'Optional'}</small>
            {m.capabilities[key].map((intent) => {
              const id = intentId(intent),
                def = catalogue.get(id),
                status = s.capabilities.find((c) => c.id === id)
              const state =
                !status || status.blocked
                  ? s.build === 'Work' && id.startsWith('pc.')
                    ? 'Desktop only'
                    : 'Not available in this library'
                  : !status?.available
                    ? 'Needs a connection'
                    : def?.access === 'review' || def?.access === 'publish'
                      ? 'Asks first'
                      : 'Available'
              return (
                <div key={id} className="disclosureLine">
                  <span title={def?.description}>
                    {def?.name || id}
                    {typeof intent === 'object' && intent.resources
                      ? ' · ' + intent.resources.join(', ')
                      : ''}
                  </span>
                  <small>{state}</small>
                </div>
              )
            })}
          </div>
        ) : null,
      )}
      {m.capabilities?.alternatives?.map((group, i) => (
        <div key={i}>
          <small>Requires one of these options</small>
          {group.map((intent) => {
            const id = intentId(intent),
              def = catalogue.get(id),
              status = s.capabilities.find((c) => c.id === id)
            return (
              <div key={id} className="disclosureLine">
                <span title={def?.description}>
                  {def?.name || id}
                  {typeof intent === 'object' && intent.resources
                    ? ' · ' + intent.resources.join(', ')
                    : ''}
                </span>
                <small>
                  {!status || status.blocked
                    ? 'Unavailable'
                    : !status.available
                      ? 'Needs a connection'
                      : def?.access === 'review' || def?.access === 'publish'
                        ? 'Asks first'
                        : 'Available'}
                </small>
              </div>
            )
          })}
        </div>
      ))}
      {published.length > 0 && (
        <p>Can offer {published.map((q) => q.title).join(', ')} to other apps after approval.</p>
      )}
      {m.dependencies?.map((q) => (
        <small key={q.id}>
          {q.id} v{q.version} ·{' '}
          {s.publications.some((d) => d.id === q.id && d.version === q.version)
            ? 'Found'
            : q.optional
              ? 'Optional contributor'
              : 'Missing contributor'}
        </small>
      ))}
      {m.background && <p>Can request work while closed. Each workflow needs background approval.</p>}
      {external.length > 0 && (
        <p>
          Data may leave this device through {external.map((d) => d.name.toLowerCase()).join(', ')}.
          Review the destination before allowing access.
        </p>
      )}
      {paid && <p className="warn">AI or service use may cost money. You choose the billing route.</p>}
      <small>Installation grants no sensitive permissions.</small>
    </section>
  )
}
export function Published({ appId }: { appId?: string }) {
  const { s } = useLab()
  const [selected, choose] = useState('')
  const list = s.publications.filter((p) => !appId || p.owner === appId || p.consumers.includes(appId))
  if (!s.policy.sharing) return <p>Sharing is disabled in this profile.</p>
  if (!list.length)
    return appId ? (
      <small>No published actions or data for this app.</small>
    ) : (
      <Empty icon={Boxes} title="Nothing shared yet">
        Use a publishing app to share a view or action. Only apps you approve can read it.
      </Empty>
    )
  return (
    <>
      {!appId && (
        <p className="sectionHint">
          Each app supplies a snapshot of selected fields. You can use it with the original window
          closed. Withdrawing it stops future access for all consumers.
        </p>
      )}
      {list.map((x) => {
        const key = x.owner + x.id
        const p = s.projects.find((p) => p.id === x.owner)!
        const consumers = x.consumers
          .map((id) => s.projects.find((p) => p.id === id)?.installed?.manifest.name)
          .filter(Boolean)
        return (
          <div className="row publication" key={key}>
            {!appId && <Art m={display(p)} />}
            <div className="grow">
              <b>{x.title}</b>
              <small>
                {x.app} ·{' '}
                {x.kind === 'action'
                  ? 'Action'
                  : x.writable
                    ? 'Dataset with approved writes'
                    : 'Read-only dataset'}{' '}
                · v{x.version}
                {x.updated ? ' · ' + date(x.updated) : ''}
              </small>
              <small>
                {consumers.length ? 'Used by ' + consumers.join(', ') : 'No remembered access'}
              </small>
              <details>
                <summary>Fields and contract</summary>
                <p>{x.description}</p>
                <small>{x.fields.join(' · ')}</small>
                <code>{x.id}</code>
              </details>
            </div>
            {!appId && (
              <button className="secondary" onClick={() => call('launch', x.owner)}>
                Open
              </button>
            )}
            {(!appId || appId === x.owner) && (
              <button
                className={selected === key ? 'danger' : 'link'}
                onClick={() => {
                  if (selected !== key) choose(key)
                  else {
                    void call('withdraw', { owner: x.owner, name: x.id })
                    choose('')
                  }
                }}
              >
                {selected === key ? 'Confirm withdrawal' : 'Withdraw'}
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}
export function FileAccess({ appId }: { appId: string }) {
  const { s } = useLab(),
    items = s.handles.filter((h) => h.app === appId)
  if (!items.length) return null
  return (
    <section>
      <h4>
        <Database size={14} /> Files and folders
      </h4>
      {items.map((h) => (
        <div className="row" key={h.id}>
          <span className="grow">
            {h.name}
            <small>{h.folder ? 'Folder and its selected files' : 'File'}</small>
          </span>
          <button className="link" onClick={() => call('forgetHandle', { appId, id: h.id })}>
            Forget
          </button>
        </div>
      ))}
    </section>
  )
}
