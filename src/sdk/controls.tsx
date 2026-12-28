import React, { useRef, useState, useEffect, useId } from 'react'
export type Props<K extends keyof typeof UI> = Parameters<(typeof UI)[K]>[0]
export const options = (items: UI.Option[]) =>
  items.map((v) => (typeof v === 'string' ? { id: v, label: v } : v))
export function useValue<T>(value: T | undefined, initial: T, change?: (v: T) => void) {
  const [internal, set] = useState(value ?? initial)
  useEffect(() => {
    if (value !== undefined) set(value)
  }, [value])
  return [
    value !== undefined && change ? value : internal,
    (v: T) => {
      set(v)
      change?.(v)
    },
  ] as const
}
export function Panel({ title, actions, children, className = '' }: Props<'Panel'>) {
  return (
    <section className={'ui-panel ' + className}>
      {(title || actions) && (
        <header className="ui-line">
          <h2>{title}</h2>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
export function Toolbar({ label = 'Tools', children, className = '' }: Props<'Toolbar'>) {
  return (
    <div role="group" aria-label={label} className={'ui-toolbar ' + className}>
      {children}
    </div>
  )
}
export function Navigation({ label = 'Navigation', items, value, onChange }: Props<'Navigation'>) {
  const choices = options(items),
    [current, set] = useValue(value, choices.find((i) => !i.disabled)?.id || '', onChange)
  return (
    <nav className="ui-nav" aria-label={label}>
      {choices.map((i) => (
        <button
          type="button"
          disabled={i.disabled}
          key={i.id}
          aria-current={i.id === current ? 'page' : undefined}
          onClick={() => set(i.id)}
        >
          {i.label}
          {i.note && <small>{i.note}</small>}
        </button>
      ))}
    </nav>
  )
}
export function Sidebar({ children, title, ...props }: Props<'Sidebar'>) {
  return (
    <aside className="ui-side">
      {title && <strong>{title}</strong>}
      <Navigation {...props} />
      {children}
    </aside>
  )
}
function next(e: React.KeyboardEvent, all: HTMLElement[], current: number, select: (i: number) => void) {
  const n = all.length
  if (!n) return
  const i =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? n - 1
        : ['ArrowDown', 'ArrowRight'].includes(e.key)
          ? (current + 1) % n
          : ['ArrowUp', 'ArrowLeft'].includes(e.key)
            ? (current + n - 1) % n
            : -1
  if (i < 0) return
  e.preventDefault()
  all[i]?.focus()
  select(i)
}
export function Tabs({ label = 'Tabs', items, value, onChange, panels }: Props<'Tabs'>) {
  const choices = options(items),
    [current, set] = useValue(value, choices.find((i) => !i.disabled)?.id || '', onChange),
    id = useId()
  const selected = choices.findIndex((i) => i.id === current && !i.disabled),
    active = selected < 0 ? choices.findIndex((i) => !i.disabled) : selected
  return (
    <div className="ui-tabs">
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={(e) => {
          const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')]
          next(e, buttons, buttons.indexOf(e.target as HTMLButtonElement), (i) => buttons[i]?.click())
        }}
      >
        {choices.map((i, n) => (
          <button
            type="button"
            role="tab"
            id={id + n}
            disabled={i.disabled}
            tabIndex={active === n ? 0 : -1}
            key={i.id}
            aria-selected={n === active}
            aria-controls={panels ? id + 'content' : undefined}
            onClick={() => set(i.id)}
          >
            {i.label}
          </button>
        ))}
      </div>
      {panels && active >= 0 && (
        <div role="tabpanel" id={id + 'content'} tabIndex={0} aria-labelledby={id + active}>
          {panels[choices[active].id]}
        </div>
      )}
    </div>
  )
}
export function Split({
  first,
  children,
  initial = 35,
  onResize,
  label = 'Resize panes',
}: Props<'Split'>) {
  const container = useRef<HTMLDivElement>(null)
  const bound = (v: number) => Math.min(83, Math.max(17, Math.round(v)))
  const [width, set] = useState(bound(initial))
  const update = (v: number) => {
    const w = bound(v)
    set(w)
    onResize?.(w)
  }
  return (
    <div className="ui-split" ref={container}>
      <div style={{ gridTemplateColumns: width + '% 14px minmax(0,1fr)' }}>
        <div>{first}</div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={label}
          aria-valuenow={width}
          aria-valuemin={17}
          aria-valuemax={83}
          tabIndex={0}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
            const b = container.current!.getBoundingClientRect()
            update((100 * (e.clientX - b.left - 7)) / b.width)
          }}
          onDoubleClick={() => update(initial)}
          onKeyDown={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
              e.preventDefault()
              update(
                e.key === 'Home' ? 17 : e.key === 'End' ? 83 : width + (e.key === 'ArrowRight' ? 3 : -3),
              )
            }
          }}
        />
        <div>{children}</div>
      </div>
    </div>
  )
}
export function Dialog({ open, title, onClose, children, actions, className = '' }: Props<'Dialog'>) {
  const box = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const d = box.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
    return () => {
      if (d.open) d.close()
    }
  }, [open])
  return (
    <dialog
      ref={box}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={'ui-dialog ' + className}
    >
      {open && (
        <>
          <header className="ui-line">
            <h2 id={id}>{title}</h2>
            <button className="ui-plain" type="button" onClick={onClose} aria-label="Close">
              ×
            </button>
          </header>
          {children}
          {actions && <footer className="ui-tools">{actions}</footer>}
        </>
      )}
    </dialog>
  )
}
export function CommandPalette({
  actions,
  label = 'Commands',
  open,
  onOpenChange,
  shortcut = true,
}: Props<'CommandPalette'>) {
  const [show, toggle] = useValue(open, false, onOpenChange),
    [q, set] = useState(''),
    [active, mark] = useState(0),
    id = useId(),
    field = useRef<HTMLInputElement>(null)
  const len = actions.length
  const results = actions
    .filter(
      (a) =>
        !a.disabled &&
        (a.label + ' ' + (a.note || '')).toLocaleLowerCase().includes(q.toLocaleLowerCase()),
    )
    .slice(0, 60)
  const index = Math.min(active, Math.max(0, results.length - 1))
  useEffect(() => {
    if (show) {
      set('')
      mark(0)
      field.current?.focus()
    }
  }, [show])
  useEffect(() => {
    if (show) document.getElementById(id + index)?.scrollIntoView({ block: 'nearest' })
  }, [index, show, id, len])
  useEffect(() => {
    if (!shortcut) return
    const hotkey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        toggle(!show)
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  }, [shortcut, toggle, show])
  const run = (i: number) => {
    if (!results[i]) return
    toggle(false)
    results[i].onSelect()
  }
  return (
    <>
      {open === undefined && (
        <button type="button" className="ui-choice" onClick={() => toggle(true)}>
          {label}
          {shortcut && <kbd>Ctrl K</kbd>}
        </button>
      )}
      <Dialog open={show} onClose={() => toggle(false)} title={label}>
        <input
          ref={field}
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-activedescendant={results.length ? id + index : undefined}
          aria-label="Find command"
          autoComplete="off"
          placeholder="Find a command…"
          value={q}
          onChange={(e) => {
            set(e.target.value)
            mark(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              run(index)
            }
            if (results.length && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
              e.preventDefault()
              mark((index + results.length + (e.key === 'ArrowDown' ? 1 : -1)) % results.length)
            }
          }}
        />
        <div role="listbox" aria-label="Commands" className="ui-commands" id={id}>
          {results.map((a, i) => (
            <button
              role="option"
              aria-selected={index === i}
              id={id + i}
              key={a.id}
              onClick={() => run(i)}
              tabIndex={-1}
              type="button"
            >
              {a.label}
              <small>{a.note}</small>
            </button>
          ))}
        </div>
        {!results.length && <p>No matching commands</p>}
      </Dialog>
    </>
  )
}
export function ContextMenu({ label = 'Actions', items, children }: Props<'ContextMenu'>) {
  const [open, show] = useState(false),
    anchor = useRef<HTMLButtonElement>(null),
    popup = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const menu = popup.current!
    const hide = (e: Event) => {
      if (!menu.contains(e.target as Node) && e.target !== anchor.current) show(false)
    }
    document.addEventListener('pointerdown', hide)
    document.addEventListener('focusin', hide)
    menu.querySelector<HTMLButtonElement>('button:enabled')?.focus()
    return () => {
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('focusin', hide)
    }
  }, [open])
  return (
    <span
      className="ui-context"
      onContextMenu={(e) => {
        e.preventDefault()
        show(true)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          show(false)
          anchor.current?.focus()
        }
      }}
    >
      <button
        type="button"
        ref={anchor}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => show(!open)}
      >
        {children || label}
      </button>
      {open && (
        <div
          ref={popup}
          role="menu"
          aria-label={label}
          onKeyDown={(e) => {
            const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')]
            next(e, btns, btns.indexOf(e.target as HTMLButtonElement), () => {})
          }}
        >
          {items.map((a) => (
            <button
              key={a.id}
              type="button"
              role="menuitem"
              disabled={a.disabled}
              onClick={() => {
                show(false)
                anchor.current?.focus()
                a.onSelect()
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
export function Notice({ title, detail, kind = 'info', actions, onClose }: Props<'Notice'>) {
  return (
    <div className={'ui-notice ' + kind} role={kind === 'error' ? 'alert' : 'status'}>
      <div>
        <b>{title}</b>
        {detail && <div>{detail}</div>}
      </div>
      {actions}
      {onClose && (
        <button type="button" className="ui-plain" aria-label="Dismiss" onClick={onClose}>
          ×
        </button>
      )}
    </div>
  )
}
export function Toast({ message, onClose, onUndo, duration = 5500 }: Props<'Toast'>) {
  const [dismissed, close] = useState(false),
    cb = useRef(onClose)
  cb.current = onClose
  useEffect(() => {
    close(false)
    if (duration <= 0) return
    const id = window.setTimeout(() => {
      close(true)
      cb.current?.()
    }, duration)
    return () => window.clearTimeout(id)
  }, [duration, message])
  return dismissed ? (
    <></>
  ) : (
    <div className="ui-toast" role="status">
      {message}
      {onUndo && (
        <button
          onClick={() => {
            close(true)
            onUndo()
            onClose?.()
          }}
        >
          Undo
        </button>
      )}
      <button
        aria-label="Dismiss"
        onClick={() => {
          close(true)
          onClose?.()
        }}
      >
        ×
      </button>
    </div>
  )
}
export function Loading({ label = 'Working…', value, onCancel }: Props<'Loading'>) {
  return (
    <div className="ui-tools" role="status">
      <progress aria-label={label} max="100" value={value} />
      {label}
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  )
}
export function Empty({ title, detail, action }: Props<'Empty'>) {
  return (
    <div className="ui-empty">
      <strong>{title}</strong>
      {detail && <div>{detail}</div>}
      {action}
    </div>
  )
}
export function ErrorState({ error, onRetry, action }: Props<'ErrorState'>) {
  const info = error as Partial<LabError>
  const title = info?.message || String(error || 'Something went wrong')
  return (
    <Notice
      kind="error"
      title={title}
      detail={info?.recovery === title ? undefined : info?.recovery}
      actions={
        action ||
        (onRetry && (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        ))
      }
    />
  )
}
export function Confirm({ title, label, detail, onConfirm, destructive }: Props<'Confirm'>) {
  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [issue, fail] = useState<unknown>()
  const close = () => {
    if (!busy) show(false)
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          fail(null)
          show(true)
        }}
      >
        {label}
      </button>
      <Dialog
        title={title}
        open={open}
        onClose={close}
        actions={
          <>
            <button onClick={close} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              className={destructive ? 'ui-danger' : 'ui-primary'}
              onClick={async () => {
                wait(true)
                try {
                  await onConfirm()
                  show(false)
                } catch (e) {
                  fail(e)
                } finally {
                  wait(false)
                }
              }}
            >
              {label}
            </button>
          </>
        }
      >
        <p>{detail}</p>
        {!!issue && <ErrorState error={issue} />}
      </Dialog>
    </>
  )
}
