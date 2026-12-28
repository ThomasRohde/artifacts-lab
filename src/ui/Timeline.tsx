import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import highlight from 'rehype-highlight'
import {
  ArrowDown,
  ArrowUp,
  ArrowRightLeft,
  ChevronDown,
  Check,
  Pause,
  Play,
  PencilLine,
  RotateCcw,
  FileCode2,
  TriangleAlert,
  X,
  Columns2,
} from 'lucide-react'
import { names, billingLine } from '../shared/agent'
import type { RequestDraft, Message, Project, RequestItem, StudioData } from '../shared/types'
import { useLab, call, Thumb, AgentIcon, Glyph, date, Route, Spin } from './common'
const Rich = memo(function Rich({ text }: { text: string }) {
  return (
    <div className="md">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[highlight]}
        disallowedElements={['img', 'input', 'video', 'audio', 'iframe', 'source', 'script', 'style']}
        components={{ a: ({ children }) => <span className="reference">{children}</span> }}
      >
        {text}
      </Markdown>
    </div>
  )
})
function Steps({ m }: { m: Message }) {
  const { pop } = useLab(),
    [expanded, set] = useState<boolean>()
  const active = m.stage === 'running'
  const count = m.events.length
  if (!count && !m.changed) return null
  return (
    <div className="steps">
      <button
        className="disclosure"
        aria-expanded={expanded ?? active}
        onClick={() => set(!(expanded ?? active))}
      >
        <ChevronDown size={14} />
        {count} {count === 1 ? 'step' : 'steps'}
        {m.changed?.length ? ' · ' + m.changed.length + ' changed' : ''}{' '}
        {active && <small>{m.events.at(-1)?.title}</small>}
      </button>
      {(expanded ?? active) && (
        <div className="stepsList">
          {m.events.map((e, i) => (
            <div className={'step ' + (e.error ? 'errorText' : '')} key={i}>
              {e.error ? (
                <TriangleAlert size={13} />
              ) : active && i === count - 1 ? (
                <Spin />
              ) : (
                <Check size={14} className="good" />
              )}
              {e.detail ? (
                <details>
                  <summary title={date(e.time)}>{e.title}</summary>
                  <pre>{e.detail}</pre>
                </details>
              ) : (
                <span>{e.title}</span>
              )}
            </div>
          ))}
          {!!m.changed?.length && (
            <div className="files">
              {m.changed.map((name) => (
                <button key={name} onClick={() => pop('source', m.appId, { version: m.hash })}>
                  <FileCode2 size={13} />
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
function Turn({
  m,
  reuse,
  retrySession,
}: {
  m: Message
  reuse: (input: RequestDraft) => void
  retrySession?: () => void
}) {
  const { pop, s } = useLab()
  if (m.stage === 'handover')
    return (
      <details className="handoverMarker">
        <summary>
          <ArrowRightLeft size={15} /> Handed over to {names[m.provider]}
        </summary>
        <div>
          {m.billing && <small>{billingLine(m.billing)}</small>}
          <Rich text={m.response} />
        </div>
      </details>
    )
  const active = m.stage === 'running'
  return (
    <article className={'turn ' + m.stage} data-stage={m.stage} data-turn={m.id}>
      <div className="user">
        <Glyph
          label="Reuse prompt"
          icon={RotateCcw}
          size={14}
          onClick={() =>
            reuse({ text: m.request.text, media: m.request.media, selection: m.request.selection })
          }
        />
        <div className="bubble">
          {m.request.selection && (
            <small>
              {m.request.selection.tag} · {m.request.selection.text}
            </small>
          )}
          <p>{m.request.text}</p>
          {s.policy.attachments && !!m.request.media.length && (
            <div className="pictures">
              {m.request.media.map((x, i) => (
                <Thumb appId={m.appId} key={i} m={x} />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="agentHeading">
        <AgentIcon id={m.provider} />
        <b>{names[m.provider]}</b>
        {m.review && <span className="tag">Review</span>}
        <div className="grow" />
        {active && <Spin />}
        <small title={date(m.at)}>
          {{ running: 'Working', complete: 'Completed', stopped: 'Stopped', failure: 'Failed' }[m.stage]}
        </small>
      </div>
      {m.billing && (
        <div className="turnRoute" title={billingLine(m.billing)}>
          {m.billing.provider} / {m.model || m.billing.model} · {m.billing.cost}
        </div>
      )}
      <Steps m={m} />
      {m.response && (
        <Rich
          text={
            m.stage === 'failure' &&
            m.response === 'The active account changed. Select the connection again.'
              ? 'This conversation needs account confirmation. Your prompt is saved.'
              : m.response
          }
        />
      )}
      {s.policy.attachments && m.after && (
        <div className="pictures">
          {m.before && <Thumb appId={m.appId} m={m.before} caption="Before" />}
          <Thumb appId={m.appId} m={m.after} caption={m.before ? 'After' : 'Live preview'} />
          {m.before && (
            <button
              className="compare"
              onClick={() => pop('compare', m.appId, { before: m.before, media: m.after })}
            >
              <Columns2 size={15} />
              Compare
            </button>
          )}
        </div>
      )}
      {m.context && (
        <small className="tokens">
          {m.context.tokens.toLocaleString()}
          {m.context.limit ? ' / ' + m.context.limit.toLocaleString() : ''} tokens reported
        </small>
      )}
      {['failure', 'stopped'].includes(m.stage) && (
        <button
          className="link"
          onClick={
            retrySession ??
            (() =>
              reuse({ text: m.request.text, media: m.request.media, selection: m.request.selection }))
          }
        >
          <RotateCcw />
          {retrySession ? 'Open prompt in new session' : 'Review & retry'}
        </button>
      )}
    </article>
  )
}
export function Timeline({
  p,
  reuse,
  retrySession,
}: {
  p: Project
  reuse: (input: RequestDraft) => void
  retrySession?: () => void
}) {
  const { s } = useLab()
  const [data, set] = useState<StudioData>(),
    [limit, more] = useState(24),
    [follow, auto] = useState(true)
  const box = useRef<HTMLDivElement>(null),
    version = useRef(0),
    lastHeight = useRef(0),
    lastStream = useRef<Message>(undefined)
  useEffect(() => {
    let alive = true
    const load = () => {
      const v = ++version.current
      void call('studio', { id: p.id, limit }).then((d) => {
        if (!alive || version.current !== v) return
        const live = lastStream.current
        if (live && live.id === d.messages.at(-1)?.id && d.messages.at(-1)?.stage === 'running')
          d.messages[d.messages.length - 1] = live
        set(d)
      })
    }
    load()
    const off = window.desktop.on((e) => {
      if (e.kind === 'message' && e.message.appId === p.id && e.message.sessionId === p.sessionId) {
        const m = (lastStream.current = e.message)
        set((old) => {
          if (!old) return old
          const rows = old.messages.slice(),
            i = rows.findIndex((x) => x.id === m.id)
          if (i < 0) rows.push(m)
          else rows[i] = m
          return { ...old, messages: rows }
        })
      }
    })
    return () => {
      alive = false
      off()
    }
  }, [p.id, p.active, limit, s.activity.length, p.handover?.provider])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    if (lastHeight.current) {
      el.scrollTop = el.scrollHeight - lastHeight.current
      lastHeight.current = 0
    } else if (follow) el.scrollTop = el.scrollHeight
  }, [data, follow])
  return (
    <div className="timelineWrap">
      <div
        className="timeline"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget
          auto(el.scrollHeight - el.scrollTop - el.clientHeight < 48)
        }}
      >
        {data && data.count > data.messages.length && data.messages.length < 500 && (
          <button
            className="link older"
            onClick={() => {
              lastHeight.current = box.current!.scrollHeight - box.current!.scrollTop
              auto(false)
              more(limit + 35)
            }}
          >
            Load earlier messages
          </button>
        )}
        {data && !data.messages.length && (
          <div className="empty">
            <FileCode2 />
            <h3>{p.manifest.name}</h3>
            <span>
              {p.sessionId
                ? 'Fresh chat with the current app files. Ask for a change or select something in the preview.'
                : 'Ask for a change or select something in the preview.'}
            </span>
          </div>
        )}
        {data?.messages.map((m) => {
          const earlier = m.stage === 'failure' && !!p.installed && (m.finished ?? m.at) < p.installed.at
          const row = (
            <Turn
              key={m.id}
              m={m}
              reuse={reuse}
              retrySession={
                !earlier && m === data.messages.at(-1) && m.stage === 'failure'
                  ? retrySession
                  : undefined
              }
            />
          )
          return earlier ? (
            <details className="handoverMarker" key={m.id}>
              <summary>
                <TriangleAlert size={14} /> Earlier attempt · {date(m.at)}
              </summary>
              {row}
            </details>
          ) : (
            row
          )
        })}
      </div>
      {!follow && (
        <button className="latest secondary" onClick={() => auto(true)}>
          <ArrowDown />
          Latest
        </button>
      )}
    </div>
  )
}
export function Queue({ p }: { p: Project }) {
  const [edit, set] = useState(''),
    [text, write] = useState(''),
    [open, show] = useState(true)
  if (!p.queue.length && !p.handover) return null
  function action(action: 'remove' | 'edit' | 'up' | 'down' | 'pause' | 'resume', item?: RequestItem) {
    void call('queue', {
      action,
      id: p.id,
      session: p.sessionId,
      item: item?.id,
      text: action === 'edit' ? text : undefined,
    })
  }
  return (
    <div className="queue">
      {p.handover && (
        <div className="transfer">
          <ArrowRightLeft size={15} />
          <span>
            {p.active ? 'Switch after this request' : 'Waiting for review'} ·{' '}
            {names[p.handover.provider]}
          </span>
          <div className="grow" />
          <Glyph
            icon={X}
            label="Cancel switch"
            onClick={() => call('handover', { id: p.id, session: p.sessionId, cancel: true })}
          />
        </div>
      )}
      {!!p.queue.length && (
        <>
          <div className="line">
            <button className="disclosure" aria-expanded={open} onClick={() => show(!open)}>
              <ChevronDown size={14} />
              {p.queue.length} queued {p.paused ? '· Paused' : ''}
            </button>
            <div className="grow" />
            <Glyph
              label={p.paused ? 'Resume queue' : 'Pause queue'}
              icon={p.paused ? Play : Pause}
              onClick={() => action(p.paused ? 'resume' : 'pause')}
            />
          </div>
          {open && (
            <ol>
              {p.queue.map((item, i) => (
                <li key={item.id}>
                  {edit === item.id ? (
                    <div className="line">
                      <textarea
                        aria-label="Queued text"
                        value={text}
                        onChange={(e) => write(e.target.value)}
                      />
                      <Glyph
                        label="Save prompt"
                        disabled={!text.trim()}
                        icon={Check}
                        onClick={() => {
                          action('edit', item)
                          set('')
                        }}
                      />
                      <Glyph icon={X} label="Cancel edit" onClick={() => set('')} />
                    </div>
                  ) : (
                    <>
                      <div className="queueLine">
                        <span title={item.text}>
                          {i + 1}. {item.text || 'Attachments'}{' '}
                          {item.media.length ? ' · ' + item.media.length + ' files' : ''}
                        </span>
                        <Glyph
                          label="Move earlier"
                          disabled={!i}
                          icon={ArrowUp}
                          size={14}
                          onClick={() => action('up', item)}
                        />
                        <Glyph
                          label="Move later"
                          disabled={i === p.queue.length - 1}
                          icon={ArrowDown}
                          size={14}
                          onClick={() => action('down', item)}
                        />
                        <Glyph
                          label="Edit queued prompt"
                          icon={PencilLine}
                          size={14}
                          onClick={() => {
                            set(item.id)
                            write(item.text)
                          }}
                        />
                        <Glyph
                          label="Remove queued prompt"
                          icon={X}
                          size={14}
                          onClick={() => action('remove', item)}
                        />
                      </div>
                      <Route r={item.route || p.settings} />
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  )
}
