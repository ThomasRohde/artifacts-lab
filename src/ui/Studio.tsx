import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import {
  ArrowUp,
  Plus,
  MessagesSquare,
  PanelLeft,
  Camera,
  CodeXml,
  FlaskConical,
  MousePointer2,
  RotateCcw,
  Square,
  History,
  SlidersHorizontal,
  Bug,
  Ellipsis,
  Play,
  SquareDashedMousePointer,
  Monitor,
  FileCode2,
  Smartphone,
  Tablet,
  RefreshCw,
} from 'lucide-react'
import {
  emptyDraft,
  type Project,
  type RequestDraft,
  type ShellEvent,
  type Media,
  type ActionMap,
  type SessionChange,
} from '../shared/types'
import { selectedModel, billingLine, accountReview, names, type AgentSettings } from '../shared/agent'
import { useLab, billing, call, AgentPicker, AgentOptions, Route, Glyph, Spin, Empty } from './common'
import { Timeline, Queue } from './Timeline'
import { Attachments, FileButton, upload } from './Library'
import { Migration } from './Migration'
import { Handover } from './Dialogs'
import { SessionDialog } from './Sessions'
export function Studio({ p }: { p: Project }) {
  const { s, panel, pop, toast, go } = useLab(),
    id = p.id
  const [width, size] = useState(423),
    [collapsed, collapse] = useState(false),
    [pick, select] = useState(false),
    [target, resize] = useState(0),
    [dragging, drag] = useState(false)
  const [input, write] = useState(p.input),
    [config, options] = useState(false),
    [sending, send] = useState(false),
    [problem, report] = useState('')
  const current = useRef(input),
    box = useRef<HTMLDivElement>(null),
    line = useRef<HTMLTextAreaElement>(null),
    frame = useRef<HTMLDivElement>(null)
  const [backdrop, frameImage] = useState('')
  const session = p.sessionId ?? id
  const [sessionPanel, sessions] = useState<'history' | 'new' | 'retry' | 'draft'>()
  const [switching, switchBusy] = useState(false)
  const handover = !!p.handover && !p.active && !panel && !config && !sessionPanel
  const blocked = !!panel || config || handover || !!sessionPanel
  const legacy = !!p.upgrade && p.manifest.sdkVersion !== 2
  const ref = useRef<ActionMap['preview'][0]>({})
  const rt = p.runtime || s.settings.runtime
  const runtime = rt && billing(s, rt)
  const settings = p.settings
  const agent = s.agents.find((a) => a.id === settings.provider)
  const model = selectedModel(agent, settings.model)
  const reviewAccount = accountReview(settings, agent)
  const inFlight = !!(switching || sending || p.active || p.handover)
  const offline = settings.keyId
    ? settings.keyId !== s.key?.id
    : (!agent?.available || !model) && !s.discovering
  const save = useCallback(
    (input: RequestDraft) => {
      write(input)
      current.current = input
      void call('draft', { id, input, session })
    },
    [id, session],
  )
  function focus() {
    collapse(false)
    requestAnimationFrame(() => line.current?.focus())
  }
  const openSession = useRef(session)
  useLayoutEffect(() => {
    if (openSession.current === session) return
    openSession.current = session
    current.current = p.input
    write(p.input)
    select(false)
    sessions(undefined)
    options(false)
    focus()
  }, [session, p.input])
  async function changeSession(action: SessionChange) {
    if (inFlight) return
    switchBusy(true)
    try {
      await call('changeSession', action)
      sessions(undefined)
    } finally {
      switchBusy(false)
    }
  }
  function newSession() {
    if (inFlight) return
    if (reviewAccount) sessions('new')
    else void changeSession({ id, from: session, action: 'new' })
  }
  function setAgent(settings: AgentSettings) {
    void call('preferences', { id, settings, session })
  }
  function attach(media: Media[]) {
    if (openSession.current !== session) return toast('Session changed. Attach the files again.')
    const v = current.current
    if (v.media.length + media.length > 8) {
      toast('Attach up to eight files.')
      return
    }
    save({ ...v, media: [...v.media, ...media] })
    focus()
  }
  async function files(f: FileList) {
    if (!s.policy.attachments) {
      toast('Attachments are disabled by this profile.')
      return
    }
    attach(await upload(f))
  }
  const submit = async () => {
    if (!s.policy.attachments && input.media.length)
      return toast('Remove paused attachments or enable them in Settings first.')
    if (sending || (!input.text.trim() && !input.media.length && !input.selection)) return
    if (reviewAccount) return sessions('draft')
    if (s.localCopilot && offline) {
      save(input)
      toast('Draft saved. Connect Copilot and choose a model before sending.')
      return
    }
    if (s.discovering && (!agent || s.localCopilot)) {
      toast('Checking this agent. Your draft is saved.')
      return
    }
    send(true)
    try {
      await call('send', { id, input, session })
      if (input === current.current) {
        current.current = emptyDraft()
        write(current.current)
      }
      focus()
    } finally {
      send(false)
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked) return
      if (e.key === 'Escape') select(false)
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        collapse((v) => !v)
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        select((v) => !v)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [blocked])
  useEffect(() => {
    const sub = window.desktop.on((e: ShellEvent) => {
      if (e.kind === 'selection' && e.appId === id) {
        select(false)
        if (e.value) {
          save({ ...current.current, selection: e.value })
          focus()
        }
      }
      if (e.kind === 'backdrop' && e.appId === id && ref.current.hide) frameImage(e.url)
      if (e.kind === 'previewShortcut' && e.appId === id && !ref.current.hide) {
        if (e.key === 'toggle') collapse((v) => !v)
        else select((v) => !v)
      }
      if (e.kind === 'preview' && e.appId === id) report(e.state === 'ready' ? '' : e.state)
      if (e.kind === 'navigate' && e.appId === id)
        void call('snapshot', null).then((ss) => {
          const v = ss.projects.find((x) => x.id === id)?.input
          if (v) {
            current.current = v
            write(v)
            focus()
          }
        })
    })
    const attachMedia = (e: Event) => attach([(e as CustomEvent<Media>).detail])
    const reset = () => {
      report('')
      void call('preview', { ...ref.current, hide: false, reset: true, restart: true })
    }
    const scenario = () => {
      report('')
      void call('preview', { ...ref.current, hide: false, restart: true })
    }
    window.addEventListener('scenario-preview', scenario)
    window.addEventListener('reset-preview', reset)
    window.addEventListener('attach-media', attachMedia)
    return () => {
      sub()
      window.removeEventListener('scenario-preview', scenario)
      window.removeEventListener('reset-preview', reset)
      window.removeEventListener('attach-media', attachMedia)
    }
  }, [id, save])
  useEffect(
    () => () => {
      void call('preview', {})
    },
    [id],
  )
  useLayoutEffect(() => {
    const el = frame.current
    if (!el) return
    if (!p.draftHash) {
      report('')
      void call('preview', {})
      return
    }
    if (!blocked) frameImage('')
    const show = () => {
      const r = el.getBoundingClientRect()
      const bounds = {
        x: Math.max(r.left, 0),
        y: Math.max(r.top, 0),
        width: Math.max(1, r.width),
        height: Math.max(1, r.height),
      }
      const spec = (ref.current = { id, bounds, select: pick, hide: blocked })
      void call('preview', spec).catch((e) => report(e.message))
    }
    const observer = new ResizeObserver(show)
    observer.observe(el)
    show()
    return () => observer.disconnect()
  }, [id, blocked, pick, target, collapsed, p.draftHash, dragging, s.theme])
  function restart(reset = false) {
    report('')
    void call('preview', { ...ref.current, restart: true, reset })
  }
  return (
    <main className="studio" ref={box}>
      {!collapsed && (
        <>
          <aside
            className={'chat ' + (dragging ? 'dragging' : '')}
            style={{ width }}
            onDragOver={(e) => {
              e.preventDefault()
              drag(true)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) drag(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              drag(false)
              void files(e.dataTransfer.files)
            }}
          >
            <div className="chatHead">
              <h2>Studio</h2>
              {p.active && <Spin />}
              <div className="grow" />
              <button
                type="button"
                className="newSession"
                disabled={inFlight}
                title={
                  inFlight
                    ? 'Finish the current request or handover first'
                    : 'Start a fresh chat with the same app files'
                }
                onClick={newSession}
              >
                <Plus size={15} />
                New session
              </button>
              <Glyph
                label="Session history"
                icon={MessagesSquare}
                disabled={inFlight}
                onClick={() => sessions('history')}
              />
              <Glyph label="Version history" icon={History} onClick={() => pop('history', id)} />
            </div>
            <Timeline
              key={session}
              p={p}
              retrySession={
                reviewAccount && !inFlight && reviewAccount !== 'unconfirmed'
                  ? () => sessions('retry')
                  : undefined
              }
              reuse={(v) => {
                const old = current.current
                save({
                  ...v,
                  text: [old.text, v.text].filter(Boolean).join('\n'),
                  media: [...old.media, ...v.media].slice(0, 8),
                  selection: v.selection || old.selection,
                })
                focus()
              }}
            />
            <Queue key={'queue:' + session} p={p} />
            {reviewAccount && !s.discovering && (
              <div className="accountNotice" role="status">
                <span>
                  {reviewAccount === 'workspace'
                    ? 'Confirm your Codex workspace to continue.'
                    : reviewAccount === 'unconfirmed'
                      ? 'Check your sign-in before sending.'
                      : names[settings.provider] + ' is signed in to another account.'}
                </span>
                <button
                  className="link"
                  disabled={inFlight}
                  onClick={() => (reviewAccount === 'unconfirmed' ? go('Connections') : sessions('new'))}
                >
                  {reviewAccount === 'unconfirmed' ? 'Connections' : 'Review account'}
                </button>
              </div>
            )}
            {offline && (!s.localCopilot || agent?.issue || settings.keyId || agent?.available) && (
              <button className="statusLine warn" onClick={() => go('Connections')}>
                {settings.keyId
                  ? 'Key unavailable'
                  : agent?.available && !model
                    ? 'Model unavailable'
                    : agent?.status || 'Connection unavailable'}{' '}
                · Review or change agent
              </button>
            )}
            {input.media.some((m) => m.mime.startsWith('image/')) &&
              (settings.keyId || !model?.images) && (
                <small className="warn">Choose an image-capable model or remove the image.</small>
              )}
            <div className="composer">
              <Attachments input={input} write={save} />
              <textarea
                ref={line}
                aria-label="Studio prompt"
                rows={2}
                placeholder={
                  p.active ? 'Queue another request…' : 'Describe a change or paste an image…'
                }
                value={input.text}
                maxLength={50000}
                onChange={(e) => save({ ...input, text: e.target.value })}
                onPaste={(e) => {
                  if (e.clipboardData.files.length) {
                    e.preventDefault()
                    void files(e.clipboardData.files)
                  }
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.ctrlKey &&
                    !e.altKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault()
                    void submit()
                  }
                }}
              />
              <div className="composerTools">
                {s.policy.attachments && (
                  <>
                    <FileButton add={files} />
                    <Glyph
                      label={
                        s.build === 'Work'
                          ? 'Attach preview screenshot · Choose this tab in the browser'
                          : 'Attach preview screenshot'
                      }
                      icon={Camera}
                      disabled={!p.draftHash || legacy}
                      onClick={async () => {
                        try {
                          attach([await call('capture', id)])
                        } catch (error) {
                          toast((error as Error).message)
                        }
                      }}
                    />
                  </>
                )}
                <AgentPicker r={settings} onPick={setAgent} />
                <button
                  className="mode"
                  title="Model, effort and mode"
                  aria-label="Model, effort and mode"
                  onClick={() => options(true)}
                >
                  <SlidersHorizontal size={14} />
                  {settings.review ? 'Review' : 'Edit'}
                  {settings.effort ? ' · ' + settings.effort : ''}
                </button>
                <div className="grow" />
                {p.active && (
                  <Glyph
                    label="Stop request"
                    className="stop"
                    icon={Square}
                    size={14}
                    onClick={() => call('cancel', id)}
                  />
                )}
                <Glyph
                  label={p.active || p.paused ? 'Queue prompt' : 'Send prompt'}
                  icon={ArrowUp}
                  size={18}
                  className="primary"
                  disabled={
                    sending ||
                    (s.discovering && !agent) ||
                    !(input.text.trim() || input.media.length || input.selection)
                  }
                  onClick={submit}
                />
              </div>
              <Route compact r={settings} change={() => options(true)} />
            </div>
          </aside>
          <div
            role="separator"
            aria-label="Resize conversation"
            aria-orientation="vertical"
            aria-valuenow={width}
            tabIndex={0}
            className="splitHandle"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId) && box.current)
                size(
                  Math.max(
                    345,
                    Math.min(
                      box.current.clientWidth - 357,
                      e.clientX - box.current.getBoundingClientRect().x,
                    ),
                  ),
                )
            }}
            onKeyDown={(e) => {
              if (e.key.startsWith('Arrow'))
                size((w) =>
                  Math.max(
                    345,
                    Math.min(
                      (box.current?.clientWidth || 980) - 357,
                      w + (e.key === 'ArrowRight' ? 24 : -24),
                    ),
                  ),
                )
            }}
          />
        </>
      )}
      <div className="previewSide">
        <div className="toolbar">
          <Glyph
            label="Toggle conversation · Ctrl B"
            icon={PanelLeft}
            onClick={() => collapse(!collapsed)}
          />
          <button
            className={pick ? 'selected' : 'secondary'}
            aria-pressed={pick}
            disabled={!p.draftHash || legacy}
            onClick={() => select(!pick)}
          >
            <MousePointer2 />
            {pick ? 'Selecting' : 'Select'}
          </button>
          {p.installed?.manifest.sdkVersion === 2 && (
            <Glyph label="Open installed app" icon={Play} onClick={() => call('launch', id)} />
          )}
          <div className="grow" />
          <div className="sizes">
            {[Monitor, Tablet, Smartphone].map((Icon, i) => (
              <Glyph
                key={i}
                label={['Fit preview', 'Tablet preview', 'Phone preview'][i]}
                icon={Icon}
                size={16}
                className={target === i ? 'selected' : ''}
                onClick={() => resize(i)}
              />
            ))}
          </div>
          {p.manifest.gateway && (
            <Glyph label="Test Gateway" icon={FlaskConical} onClick={() => pop('trial', id)} />
          )}
          <Glyph label="Edit source" size={20} icon={CodeXml} onClick={() => pop('source', id)} />
          <Glyph label="Diagnostics" icon={Bug} onClick={() => pop('diagnostics', id)} />
          <Glyph
            label="Restart preview"
            icon={RotateCcw}
            disabled={!p.draftHash || legacy}
            onClick={() => restart()}
          />
          <Glyph label="Preview options" icon={Ellipsis} onClick={() => pop('preview', id)} />
        </div>
        {p.upgrade && !p.upgrade.accepted && !legacy && (
          <div className="statusLine converted">
            Test this preview before installing · Original preserved{' '}
            <button className="link" onClick={() => pop('original', id)}>
              Recovery
            </button>
          </div>
        )}
        {p.failed && !legacy && (
          <button className="statusLine warn" onClick={() => pop('diagnostics', id)}>
            Build failed · {p.draftHash ? 'Showing last working draft' : 'See diagnostics'}
          </button>
        )}
        {s.realPreview === id && (
          <button
            className="statusLine warn"
            onClick={() => call('reviewNative', { id, enabled: false })}
          >
            Review next eligible action · Cancel
          </button>
        )}
        {pick && (
          <div className="statusLine selected">
            <SquareDashedMousePointer size={15} />
            Click an element to add it to your prompt. Esc cancels.
          </div>
        )}
        <div className={'screen ' + (target === 2 ? 'phone' : target === 1 ? 'tablet' : '')}>
          <div ref={frame} className="guest">
            {blocked && backdrop && <img className="backdrop" alt="" src={backdrop} />}
            {legacy ? (
              <Migration
                p={p}
                assist={(text) => {
                  if (current.current.text.includes('Upgrade this app to Artifacts Lab SDK v2.')) {
                    focus()
                    return
                  }
                  const value = [current.current.text, text].filter(Boolean).join('\n\n')
                  if (value.length > 10000) {
                    toast('Keep the original prompt or shorten it before adding a request.')
                    return
                  }
                  save({ ...current.current, text: value })
                  focus()
                }}
              />
            ) : problem && p.draftHash ? (
              <Empty icon={RefreshCw} title="Preview unavailable">
                <p>{problem}</p>
                <button className="secondary" onClick={() => restart()}>
                  Restart
                </button>
              </Empty>
            ) : !p.draftHash ? (
              <Empty icon={FileCode2} title={p.active ? 'Building your app' : 'Ready for a first build'}>
                {p.active ? (
                  <>
                    <Spin />
                    <p>The preview will open here when the checks pass.</p>
                  </>
                ) : (
                  <button className="link" onClick={focus}>
                    Continue in Studio
                  </button>
                )}
              </Empty>
            ) : null}
          </div>
        </div>
        <div className="previewFoot">
          <button
            className="link"
            aria-label="Change simulation"
            onClick={() => pop('preview', id)}
            title="Preview data and simulation"
          >
            <span className="signal" />
            {legacy
              ? 'Upgrade review'
              : p.draftHash
                ? 'Simulation · ' + (s.scenarios[id] || 'Connected')
                : 'Draft · Isolated data'}
          </button>
          <button
            className={'link runtimeLabel ' + (rt?.keyId ? 'metered' : '')}
            title={runtime ? billingLine(runtime) : 'Configure runtime AI'}
            onClick={() => pop('appSettings', id)}
          >
            {runtime ? (
              <>
                <span>Runtime · {runtime.agent}</span>
                <span>
                  {runtime.provider} / {runtime.model} · {runtime.cost}
                </span>
              </>
            ) : (
              'Runtime · Off'
            )}
          </button>
        </div>
      </div>
      {config && <AgentOptions r={settings} save={setAgent} close={() => options(false)} />}
      {handover && <Handover p={p} />}
      {sessionPanel && !panel && (
        <SessionDialog
          p={p}
          mode={sessionPanel}
          close={() => sessions(undefined)}
          change={changeSession}
          handover={setAgent}
        />
      )}
    </main>
  )
}
