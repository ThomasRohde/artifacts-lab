import { useEffect, useState } from 'react'
import { Check, ChevronRight, Plus } from 'lucide-react'
import { accountReview, names, type AgentSettings } from '../shared/agent'
import type { Project, SessionInfo, SessionChange } from '../shared/types'
import { AgentIcon, call, date, Modal, Route, Spin, useLab } from './common'

export function SessionDialog({
  p,
  mode,
  close,
  change,
  handover,
}: {
  p: Project
  mode: 'history' | 'new' | 'retry' | 'draft'
  close: () => void
  change: (change: SessionChange) => Promise<void>
  handover: (r: AgentSettings) => void
}) {
  const { s } = useLab()
  const [rows, set] = useState<SessionInfo[]>()
  const [restore, include] = useState(mode === 'retry' || mode === 'draft')
  const [problem, fail] = useState('')
  const [busy, working] = useState(false)
  const from = p.sessionId ?? p.id
  useEffect(() => {
    let live = true
    void call('sessions', p.id)
      .then((list) => {
        if (live && list[0]?.id === from) set(list)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [p.id, from])
  const agent = s.agents.find((a) => a.id === p.settings.provider)
  const review = accountReview(p.settings, agent)
  const next = review ? { ...p.settings, identity: agent?.identity } : p.settings
  const canChoose = !review || (!!agent?.identity && s.policy.handover)
  const last = mode === 'draft' ? 'draft' : rows?.[0]?.latestFailure
  async function apply(action: SessionChange) {
    if (busy) return
    working(true)
    try {
      await change(action)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      working(false)
    }
  }
  return (
    <Modal title={mode === 'history' ? 'Session history' : 'New session'} close={close}>
      <section className="form">
        {problem && (
          <div role="alert" className="errorText">
            {problem}
          </div>
        )}
        {mode === 'history' ? (
          <>
            <p>
              All sessions edit the latest version of {p.manifest.name}. Each keeps its own chat, draft
              and queue.
            </p>
            {!rows && !problem && <Spin />}
            <div className="sessionList">
              {rows?.map((row) => {
                const active = row.id === from
                return (
                  <button
                    key={row.id}
                    disabled={busy || active}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => apply({ action: 'resume', id: p.id, from, session: row.id })}
                  >
                    <AgentIcon id={row.provider} />
                    <span className="grow">
                      <b>{row.title}</b>
                      <small>
                        {[
                          names[row.provider],
                          date(row.at),
                          row.count + (row.count === 1 ? ' turn' : ' turns'),
                          row.draft && 'Draft',
                          !!row.queued && row.queued + ' queued',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    {active ? (
                      <span className="sessionCurrent">
                        <Check size={14} /> Current
                      </span>
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                )
              })}
            </div>
            {rows?.some((row) => row.queued > 0) && (
              <small>Saved queues stay paused until you resume them.</small>
            )}
          </>
        ) : (
          <>
            <p>
              Start a fresh chat with the current files for <strong>{p.manifest.name}</strong>. Earlier
              messages, drafts and queued work stay in Session history.
            </p>
            <div className="well sessionAccount">
              <b>
                {review === 'workspace' ? 'Confirm your Codex workspace' : 'Connection for this session'}
              </b>
              <Route r={next} />
              {review && (
                <small>
                  {review === 'workspace'
                    ? 'The previous session didn’t record a workspace.'
                    : 'Previous account · ' + p.settings.identity}
                </small>
              )}
            </div>
            {!canChoose && (
              <p className="warn">
                {!s.policy.handover
                  ? 'Your profile blocks account changes.'
                  : 'Refresh Connections to confirm your account.'}
              </p>
            )}
            {last && (
              <label className="check">
                <input type="checkbox" checked={restore} onChange={(e) => include(e.target.checked)} />
                {mode === 'draft'
                  ? 'Bring my unsent draft and its attachments'
                  : 'Keep the unfinished prompt and attachments as a draft'}
              </label>
            )}
            <small>Nothing is sent until you press Send.</small>
            <div className="actions">
              {review && canChoose && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => {
                    close()
                    handover(next)
                  }}
                >
                  Review handover instead
                </button>
              )}
              <button
                className="primary"
                disabled={!rows || busy || !canChoose || s.discovering}
                onClick={() =>
                  apply({
                    id: p.id,
                    action: 'new',
                    from,
                    account: review ? agent?.identity : undefined,
                    restore: restore ? last : undefined,
                  })
                }
              >
                <Plus size={16} />
                Start new session
              </button>
            </div>
          </>
        )}
      </section>
    </Modal>
  )
}
