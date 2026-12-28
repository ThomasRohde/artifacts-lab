import React, { lazy, Suspense, useDeferredValue, useState } from 'react'
import { Empty, ErrorState, Loading, Notice, type Props } from './controls'
import { Filter, Pagination, Timeline } from './widgets'
const Formatted = lazy(() => import('./rich'))
export function Markdown({ text, streaming, onLink }: Props<'Markdown'>) {
  const deferred = useDeferredValue(text)
  return (
    <div className="ui-md" aria-busy={!!streaming}>
      <Suspense fallback={<div className="ui-raw">{text}</div>}>
        <Formatted text={streaming ? deferred : text} onLink={onLink} />
      </Suspense>
      {streaming && <span aria-label="Streaming">▍</span>}
    </div>
  )
}
export function Code({ value, language, label = 'Code', onChange, rows = 12 }: Props<'Code'>) {
  if (onChange)
    return (
      <textarea
        className="ui-code"
        rows={rows}
        aria-label={label}
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  if (language && /^[\w-]{1,32}$/.test(language) && value.length < 50000) {
    const fence = '~'.repeat(1 + Math.max(3, ...(value.match(/~+/g) || []).map((s) => s.length)))
    return (
      <div className="ui-md" aria-label={label}>
        <Suspense
          fallback={
            <pre className="ui-code">
              <code>{value}</code>
            </pre>
          }
        >
          <Formatted text={fence + language + '\n' + value + '\n' + fence} />
        </Suspense>
      </div>
    )
  }
  return (
    <pre aria-label={label} className="ui-code">
      <code>{value}</code>
    </pre>
  )
}
function safeAsset(src: string, kind: 'image' | 'audio') {
  return (
    src.startsWith('blob:') ||
    (kind === 'image'
      ? /^data:image\/(?:jpeg|png|gif|webp|avif);base64,/i.test(src)
      : /^data:audio\/(?:mpeg|wav|webm|ogg|mp4|aac|flac);base64,/i.test(src))
  )
}
export function Image({ src, alt }: Props<'Image'>) {
  const [zoom, set] = useState(false)
  if (!safeAsset(src, 'image'))
    return <Empty title="Use a local image" detail="Choose a PNG, JPEG, GIF, AVIF or WebP." />
  return (
    <div className="ui-image">
      <button
        type="button"
        aria-label={zoom ? 'Fit image' : 'Show full size'}
        aria-pressed={zoom}
        onClick={() => set(!zoom)}
      >
        <img alt={alt} src={src} />
      </button>
    </div>
  )
}
export function Audio({ src, label = 'Audio' }: Props<'Audio'>) {
  return safeAsset(src, 'audio') ? (
    <audio controls preload="metadata" style={{ maxWidth: '100%' }} aria-label={label} src={src} />
  ) : (
    <Empty title="Choose local audio" />
  )
}
export function DocumentPreview({
  name,
  text,
  table,
  preview,
  page = 1,
  pages = 1,
  format,
  onPage,
  warnings,
}: Props<'DocumentPreview'>) {
  const [showText, mode] = useState(false)
  return (
    <section className="ui-doc">
      <header className="ui-line">
        <b>{name}</b>
        {preview && text && (
          <button type="button" onClick={() => mode(!showText)}>
            {showText ? 'Show page' : 'Read text'}
          </button>
        )}
        {pages > 1 && onPage && !showText && (
          <Pagination page={page} total={pages} size={1} onChange={onPage} />
        )}
      </header>
      {warnings?.map((w) => (
        <Notice title={w} kind="warning" key={w} />
      ))}
      {preview && !showText ? (
        <Image src={preview} alt={name + ' page ' + page} />
      ) : table?.length ? (
        <div className="ui-table">
          <table aria-label={name}>
            <tbody>
              {table.slice(0, 1000).map((r, i) => (
                <tr key={i}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {table.length > 1000 && <small>Showing the first 1,000 rows.</small>}
        </div>
      ) : format === 'md' && text ? (
        <Markdown text={text} />
      ) : text ? (
        <div className="ui-raw">{text}</div>
      ) : (
        <Empty title="No readable text" />
      )}
    </section>
  )
}
export function Result({ value, label = 'Result' }: Props<'Result'>) {
  function show(v: unknown, level: number): React.ReactNode {
    if (!v || typeof v !== 'object') return v == null ? <em>Unknown</em> : String(v)
    if (level >= 10) return <span>Further detail omitted</span>
    const entries = Object.entries(v)
    return (
      <dl>
        {entries.slice(0, 100).map(([field, data]) => (
          <div key={field}>
            <dt>{Array.isArray(v) ? Number(field) + 1 : field}</dt>
            <dd>
              {data && typeof data === 'object' ? (
                <details open={level < 1 && entries.length <= 5}>
                  <summary>
                    {Array.isArray(data) ? 'List' : 'Record'} · {Object.keys(data).length}
                  </summary>
                  {show(data, level + 1)}
                </details>
              ) : (
                show(data, level + 1)
              )}
            </dd>
          </div>
        ))}
        {entries.length > 100 && <small>First 100 shown</small>}
      </dl>
    )
  }
  return (
    <div aria-label={label} className="ui-result">
      {show(value, 0)}
    </div>
  )
}
export function Conversation({ messages, label = 'Conversation' }: Props<'Conversation'>) {
  return (
    <div className="ui-conversation" role="log" aria-label={label}>
      {messages.map((m, i) => (
        <article key={i} data-role={m.role.toLowerCase()}>
          <b>{m.role}</b>
          <Markdown text={m.text} streaming={m.pending} />
        </article>
      ))}
    </div>
  )
}
export function Attachments({ names, onAdd, onRemove }: Props<'Attachments'>) {
  return (
    <div className="ui-tools ui-files">
      {names.map((n, i) => (
        <span key={i}>
          {n}
          {onRemove && (
            <button
              className="ui-plain"
              type="button"
              aria-label={'Remove ' + n}
              onClick={() => onRemove(i)}
            >
              ×
            </button>
          )}
        </span>
      ))}
      {onAdd && (
        <button type="button" onClick={onAdd}>
          + Attach
        </button>
      )}
    </div>
  )
}
export function Composer({
  placeholder = 'Ask a question…',
  onSend,
  busy,
  onStop,
  attachments = [],
  onAttach,
  onRemove,
  children,
}: Props<'Composer'>) {
  const [text, set] = useState(''),
    [sending, wait] = useState(false),
    [error, fail] = useState<unknown>()
  const working = busy || sending
  async function send() {
    if (!text.trim() || working) return
    wait(true)
    fail(null)
    try {
      await onSend(text.trim())
      set((current) => (current === text ? '' : current))
    } catch (e) {
      fail(e)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="ui-composer">
      <textarea
        rows={2}
        placeholder={placeholder}
        aria-label={placeholder}
        value={text}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void send()
          }
        }}
      />
      <div className="ui-line">
        <Attachments names={attachments} onAdd={onAttach} onRemove={onRemove} />
        {children}
        {working && onStop ? (
          <button type="button" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button className="ui-primary" type="button" disabled={!text.trim() || working} onClick={send}>
            {working ? 'Sending…' : 'Send'}
          </button>
        )}
      </div>
      {!!error && <ErrorState error={error} />}
    </div>
  )
}
export function AccountPicker({ accounts, value, onChange, label = 'Account' }: Props<'AccountPicker'>) {
  return (
    <Filter
      label={label}
      items={[
        { id: '', label: 'Choose an account', disabled: true },
        ...accounts.map((a) => ({
          id: a.id,
          label: [a.name, a.account, a.billing, a.issue].filter(Boolean).join(' · '),
          disabled: a.connected === false,
        })),
      ]}
      value={value ?? ''}
      onChange={onChange}
    />
  )
}
export function RoutePicker({
  routes,
  value,
  onChange,
  label = 'AI model and billing',
}: Props<'RoutePicker'>) {
  return (
    <Filter
      label={label}
      items={[
        { id: '', label: 'Choose a model', disabled: true },
        ...routes.map((a) => ({
          id: a.id,
          label: [a.name || a.agent, a.provider, a.model, a.identity, a.billing || 'Billing unknown']
            .filter(Boolean)
            .join(' · '),
          disabled: a.available === false,
        })),
      ]}
      value={value ?? ''}
      onChange={onChange}
    />
  )
}
export function TaskActivity({ steps, state, progress, onCancel }: Props<'TaskActivity'>) {
  return (
    <section className="ui-task">
      <Timeline items={steps} />
      {onCancel || progress != null ? (
        <Loading label={state} value={progress} onCancel={onCancel} />
      ) : (
        <small role="status">{state}</small>
      )}
    </section>
  )
}
export function PermissionRequest({ action, detail, onRequest, disabled }: Props<'PermissionRequest'>) {
  const [busy, wait] = useState(false),
    [error, fail] = useState<unknown>()
  return (
    <div>
      <div className="ui-line">
        {detail && <small>{detail}</small>}
        <button
          type="button"
          disabled={disabled || busy}
          className="ui-primary"
          onClick={async () => {
            wait(true)
            fail(null)
            try {
              await onRequest()
            } catch (e) {
              fail(e)
            } finally {
              wait(false)
            }
          }}
        >
          {busy ? 'Waiting…' : action}
        </button>
      </div>
      {!!error && <ErrorState error={error} />}
    </div>
  )
}
export function ConnectButton({
  capability,
  label = 'Connect',
  onReady,
  onConnect,
}: Props<'ConnectButton'>) {
  return (
    <PermissionRequest
      action={label}
      detail=""
      disabled={!capability && !onConnect}
      onRequest={async () => {
        const api = (window as any).lab
        const account = onConnect ? await onConnect() : await api.connections.connect({ capability })
        if (account) onReady?.(account as UI.Account)
      }}
    />
  )
}
export function Availability({
  name,
  available,
  permitted,
  reason,
  recovery,
  onRecover,
}: Props<'Availability'>) {
  return (
    <div className="ui-line ui-availability">
      <div>
        <strong>{name}</strong>
        <small>
          {available
            ? permitted === false
              ? 'Approval needed'
              : 'Available'
            : recovery || reason || 'Unavailable'}
        </small>
      </div>
      {onRecover && (
        <button type="button" onClick={onRecover}>
          {available ? 'Review' : 'Reconnect'}
        </button>
      )}
    </div>
  )
}
