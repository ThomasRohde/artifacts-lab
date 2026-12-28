import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ChevronDown, X, ShieldCheck, CircleAlert, TriangleAlert } from 'lucide-react'
import type { FrameState, FrameApi } from '../shared/frame'
import { Art } from './common'
import { ApprovalTitle, Permission } from './Permission'
declare global {
  interface Window {
    frame: FrameApi
  }
}
export function Frame() {
  const [s, set] = useState<FrameState>()
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const off = window.frame.listen(set)
    window.frame.send({ kind: 'ready' })
    return off
  }, [])
  const approval = s?.approval
  useLayoutEffect(() => {
    if (s) document.documentElement.dataset.theme = s.theme
  }, [s])
  useEffect(() => {
    if (!approval || !box.current) return
    const el = box.current
    el.showModal()
    return () => el.close()
  }, [approval?.id])
  if (!s) return null
  const { style, manifest } = s
  return (
    <div className="frameRoot">
      <div
        className="appBar"
        style={{ background: style.color, color: style.symbolColor, height: style.height }}
      >
        <Art m={manifest} size={20} />
        <b title={manifest.name}>{manifest.name}</b>
        {s.profile === 'Work' && <span className="frameWork">Work</span>}
        <button
          title="Lab menu (Alt+L)"
          aria-label="Lab menu"
          onClick={() => window.frame.send({ kind: 'menu' })}
        >
          Lab <ChevronDown size={12} />
        </button>
        {s.yolo && (
          <button
            className="yoloOn"
            title="Turn off YOLO"
            aria-label="Turn off YOLO"
            onClick={() => window.frame.send({ kind: 'stopYolo' })}
          >
            YOLO <X size={12} />
          </button>
        )}
        {s.pick && (
          <button
            className="stopPick"
            title="Stop selecting"
            onClick={() => window.frame.send({ kind: 'stopPick' })}
          >
            Select an element <X size={12} />
          </button>
        )}
        {!!s.attention && !approval && (
          <button
            className={'frameAttention ' + s.attention.severity}
            aria-label={'Review ' + s.attention.title + ' · ' + s.attention.count + ' in Activity'}
            title={s.attention.title + ' · Open Activity'}
            onClick={() => window.frame.send({ kind: 'attention' })}
          >
            {s.attention.severity === 'approval' ? (
              <ShieldCheck />
            ) : s.attention.severity === 'error' ? (
              <CircleAlert />
            ) : (
              <TriangleAlert />
            )}
            <span>{s.attention.title}</span>
            {s.attention.count > 1 && <strong>{s.attention.count}</strong>}
          </button>
        )}
        <button
          className="windowAccess"
          aria-label="Review app permissions"
          title={'App permissions · ' + s.grants + ' saved'}
          onClick={() => window.frame.send({ kind: 'permissions' })}
        >
          <ShieldCheck />
          <span>Permissions{s.grants ? ' · ' + s.grants : ''}</span>
        </button>
      </div>
      {approval && (
        <>
          {s.backdrop && <img className="appStill" alt="" src={s.backdrop} />}
          <dialog
            className="appApproval"
            key={approval.id}
            ref={box}
            aria-label="Review request"
            onCancel={(e) => {
              e.preventDefault()
              window.frame.send({ kind: 'answer', choice: 'deny', id: approval.id })
            }}
          >
            <ApprovalTitle />
            <Permission
              a={approval}
              manifest={manifest}
              profile={s.profile}
              answer={(choice) => window.frame.send({ kind: 'answer', choice, id: approval.id })}
            />
          </dialog>
        </>
      )}
    </div>
  )
}
