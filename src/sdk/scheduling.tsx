import React, { useState } from 'react'
import { Empty, options, useValue, type Props } from './controls'
import { DateTime } from './widgets'
const triggers: Record<UI.Schedule['type'], string> = {
  manual: 'On demand',
  once: 'On a date',
  daily: 'Every day',
  interval: 'Repeat',
  open: 'When the app opens',
  startup: 'When Lab starts',
  login: 'At Windows sign-in',
  resume: 'On wake',
  unlock: 'On unlock',
  event: 'App event',
  file: 'File changed',
  folder: 'Folder changed',
  dataset: 'Shared data changed',
  newData: 'New data',
  threshold: 'Threshold crossed',
}
export function ScheduleEditor({
  value,
  onChange,
  types = Object.keys(triggers) as UI.Schedule['type'][],
}: Props<'ScheduleEditor'>) {
  const [t, set] = useValue<UI.Schedule>(value, { type: types[0] || 'manual' }, onChange)
  const update = (patch: Partial<UI.Schedule>) => set({ ...t, ...patch })
  const choose = (type: UI.Schedule['type']) =>
    set(
      type === 'daily'
        ? { type, at: '08:00' }
        : type === 'interval'
          ? { type, minutes: 60 }
          : type === 'threshold'
            ? { type, minutes: 10, above: 0 }
            : { type },
    )
  const watch = ['file', 'folder', 'newData', 'dataset', 'threshold'].includes(t.type)
  return (
    <div className="ui-form">
      <label className="ui-field">
        Trigger
        <select value={t.type} onChange={(e) => choose(e.target.value as UI.Schedule['type'])}>
          {types.map((k) => (
            <option key={k} value={k}>
              {triggers[k]}
            </option>
          ))}
        </select>
      </label>
      {t.type === 'once' && (
        <DateTime
          type="datetime-local"
          label="Run at"
          value={t.at || ''}
          onChange={(at) => update({ at })}
        />
      )}
      {t.type === 'daily' && (
        <>
          <DateTime
            type="time"
            label="Local time"
            value={t.at || ''}
            onChange={(at) => update({ at })}
          />
          <label className="ui-field checkbox">
            Weekdays only
            <input
              type="checkbox"
              checked={!!t.weekdays}
              onChange={(e) => update({ weekdays: e.target.checked })}
            />
          </label>
        </>
      )}
      {(t.type === 'interval' || watch) && (
        <label className="ui-field">
          {watch ? 'Check' : 'Run'} every (minutes)
          <input
            type="number"
            min={1}
            max={525600}
            value={t.minutes ?? 15}
            onChange={(e) => update({ minutes: Number(e.target.value) })}
          />
        </label>
      )}
      {t.type === 'event' && (
        <label className="ui-field">
          Event name
          <input value={t.event || ''} onChange={(e) => update({ event: e.target.value })} />
        </label>
      )}
      {watch && (
        <label className="ui-field">
          Path within the first result
          <input
            placeholder="windows.0.percent"
            value={t.path || ''}
            onChange={(e) => update({ path: e.target.value })}
          />
        </label>
      )}
      {t.type === 'threshold' && (
        <div className="ui-tools">
          <select
            aria-label="Crosses"
            value={t.below == null ? 'above' : 'below'}
            onChange={(e) =>
              set({
                type: 'threshold',
                minutes: t.minutes || 15,
                path: t.path || '',
                [e.target.value]: t.above ?? t.below ?? 0,
              })
            }
          >
            <option value="above">Above</option>
            <option value="below">Below</option>
          </select>
          <input
            aria-label="Threshold"
            type="number"
            value={t.below ?? t.above ?? 0}
            onChange={(e) => update({ [t.below == null ? 'above' : 'below']: Number(e.target.value) })}
          />
        </div>
      )}
      {['once', 'interval', 'daily'].includes(t.type) && (
        <label className="ui-field">
          Missed runs
          <select
            value={t.missed || 'latest'}
            onChange={(e) => update({ missed: e.target.value as UI.Schedule['missed'] })}
          >
            <option value="latest">Run once when available</option>
            <option value="skip">Skip</option>
          </select>
        </label>
      )}
    </div>
  )
}
function Arguments({
  input,
  update,
}: {
  input: Record<string, unknown>
  update: (x: Record<string, unknown>) => void
}) {
  const [text, set] = useState(JSON.stringify(input, null, 2)),
    [error, fail] = useState(false)
  return (
    <label className="ui-field">
      Inputs (JSON)
      <textarea
        className="ui-code"
        rows={3}
        value={text}
        spellCheck={false}
        aria-invalid={error}
        onChange={(e) => {
          set(e.target.value)
          try {
            const record = JSON.parse(e.target.value)
            if (!record || Array.isArray(record) || typeof record !== 'object') throw Error()
            update(record)
            fail(false)
            e.target.setCustomValidity('')
          } catch {
            fail(true)
            e.target.setCustomValidity('Enter a JSON object.')
          }
        }}
      />
      {error && <small role="alert">Use a JSON object. The last valid values remain active.</small>}
    </label>
  )
}
export function StepEditor({ steps, operations, onChange }: Props<'StepEditor'>) {
  const [list, set] = useValue<UI.WorkflowStep[]>(steps, [], onChange)
  const choices = options(operations)
  function add(capability: string) {
    let i = 1
    while (list.some((s) => s.id === 'step' + i)) i++
    set([...list, { id: 'step' + i, capability, input: {} }])
  }
  return (
    <div className="ui-form">
      {list.map((s, i) => (
        <fieldset className="ui-step" key={s.id}>
          <legend>
            {i + 1} · {choices.find((o) => o.id === s.capability)?.label || s.capability}
          </legend>
          <div className="ui-tools">
            <span>{s.id}</span>
            <button
              type="button"
              disabled={!i}
              onClick={() => {
                const next = list.slice()
                next.splice(i, 1)
                next.splice(i - 1, 0, s)
                set(next)
              }}
            >
              Move up
            </button>
            <button type="button" onClick={() => set(list.filter((v) => v !== s))}>
              Remove
            </button>
          </div>
          <Arguments
            input={s.input || {}}
            update={(input) => set(list.map((v) => (v === s ? { ...s, input } : v)))}
          />
          <label className="ui-field checkbox">
            Ask each time
            <input
              type="checkbox"
              checked={!!s.confirm}
              onChange={(e) => set(list.map((v) => (v === s ? { ...s, confirm: e.target.checked } : v)))}
            />
          </label>
        </fieldset>
      ))}
      <label className="ui-field">
        Add a step
        <select value="" disabled={list.length >= 16} onChange={(e) => add(e.target.value)}>
          <option value="" disabled>
            Choose an operation
          </option>
          {choices.map((c) => (
            <option key={c.id} value={c.id} disabled={c.disabled}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
export function RunHistory({ runs, onOpen }: Props<'RunHistory'>) {
  return !runs.length ? (
    <Empty title="No runs yet" />
  ) : (
    <div className="ui-runs">
      {runs.map((v) => (
        <div key={v.id} className="ui-line">
          <div>
            <b>{v.trigger}</b>
            <small>{new Date(v.at).toLocaleString()}</small>
            {v.issue && <small>{v.issue}</small>}
          </div>
          <span>{v.state}</span>
          {onOpen && (
            <button type="button" onClick={() => onOpen(v.id)}>
              Details
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
