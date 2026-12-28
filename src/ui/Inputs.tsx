import { useState } from 'react'
import type { Schema } from '../contracts/schema'
import type { Contract } from '../contracts/definition'
import { Braces, ListFilter } from 'lucide-react'
const human = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^\w/, (x) => x.toUpperCase())
export function InputFields({
  def,
  value,
  onChange,
  refs = [],
  hidden = [],
}: {
  def: Contract
  value: Record<string, unknown>
  onChange: (x: Record<string, unknown>) => void
  refs?: string[]
  hidden?: string[]
}) {
  const [raw, set] = useState(false),
    [draft, edit] = useState<string>(),
    [error, fail] = useState('')
  const keys = Object.keys(def.input.properties || {}).filter((k) => !hidden.includes(k))
  if (!keys.length) return null
  const fields = keys.filter((k) => def.input.required?.includes(k) || Object.hasOwn(value, k))
  const update = (k: string, x: unknown) => {
    const item = { ...value }
    if (x === undefined) delete item[k]
    else item[k] = x
    onChange(item)
  }
  const extra = keys.filter((k) => !fields.includes(k))
  return (
    <div className="labFields">
      <div className="line">
        <small>Inputs</small>
        <button
          onClick={() => {
            set(!raw)
            edit(undefined)
            fail('')
          }}
        >
          {raw ? <ListFilter /> : <Braces />}
          {raw ? 'Fields' : 'JSON'}
        </button>
      </div>
      {raw ? (
        <>
          <textarea
            aria-label="Step input"
            rows={6}
            value={draft ?? JSON.stringify(value, null, 2)}
            onChange={(e) => {
              edit(e.target.value)
              try {
                const parsed = JSON.parse(e.target.value)
                if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw Error()
                for (const k of hidden) {
                  if (value[k] !== undefined) parsed[k] = value[k]
                }
                onChange(parsed)
                fail('')
              } catch {
                fail('Complete the JSON object before saving.')
              }
            }}
          />
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <>
          {fields.map((k) => (
            <Field
              key={k}
              name={k}
              shape={def.input.properties![k]}
              x={value[k]}
              change={(x) => update(k, x)}
              refs={refs}
              optional={!def.input.required?.includes(k)}
            />
          ))}
          {!!extra.length && (
            <select
              value=""
              aria-label="Add optional field"
              onChange={(e) => {
                const key = e.target.value,
                  field = def.input.properties![key]
                update(
                  key,
                  def.example[key] ??
                    field.enum?.[0] ??
                    (field.type === 'boolean'
                      ? false
                      : field.type === 'array'
                        ? []
                        : field.type === 'object'
                          ? {}
                          : field.type === 'number' || field.type === 'integer'
                            ? field.minimum || 0
                            : ''),
                )
              }}
            >
              <option value="" disabled>
                + Optional field
              </option>
              {extra.map((k) => (
                <option value={k} key={k}>
                  {human(k)}
                </option>
              ))}
            </select>
          )}
        </>
      )}
    </div>
  )
}
function Field({
  name,
  x,
  change,
  shape,
  refs,
  optional,
}: {
  name: string
  x: any
  change: (x: unknown) => void
  shape: Schema
  refs: string[]
  optional: boolean
}) {
  const ref = x && typeof x === 'object' && typeof x.$ref === 'string'
  const json =
    !ref &&
    ((x && typeof x === 'object') || shape.type === 'object' || shape.type === 'array' || !shape.type)
  const [draft, set] = useState<string>()
  const label = human(name)
  const input = ref ? (
    <input
      aria-label={label + ' result path'}
      value={x.$ref}
      onChange={(e) => change({ ...x, $ref: e.target.value })}
    />
  ) : shape.enum ? (
    <select aria-label={label} value={x} onChange={(e) => change(e.target.value)}>
      {shape.enum.map((v) => (
        <option key={String(v)}>{String(v)}</option>
      ))}
    </select>
  ) : shape.type === 'boolean' ? (
    <input aria-label={label} type="checkbox" checked={!!x} onChange={(e) => change(e.target.checked)} />
  ) : json ? (
    <>
      <textarea
        aria-label={label}
        rows={2}
        value={draft ?? JSON.stringify(x, null, 2) ?? ''}
        onChange={(e) => {
          try {
            change(JSON.parse(e.target.value))
            set(undefined)
          } catch {
            set(e.target.value)
          }
        }}
      />
      {draft != null && <span role="alert">Complete the JSON value.</span>}
    </>
  ) : shape.type === 'number' || shape.type === 'integer' ? (
    <input
      aria-label={label}
      type="number"
      value={x ?? ''}
      min={shape.minimum}
      max={shape.maximum}
      onChange={(e) => change(e.target.valueAsNumber)}
    />
  ) : (shape.maxLength || 0) > 256 ? (
    <textarea aria-label={label} rows={2} value={x ?? ''} onChange={(e) => change(e.target.value)} />
  ) : (
    <input aria-label={label} value={x ?? ''} onChange={(e) => change(e.target.value)} />
  )
  return (
    <div className="labInput">
      <span>
        {label}
        {optional && (
          <button title={'Remove ' + label} onClick={() => change(undefined)}>
            ×
          </button>
        )}
      </span>
      <div>{input}</div>
      {refs.length > 0 && (
        <select
          aria-label={label + ' source'}
          value={ref ? (refs.includes(x.$ref) ? x.$ref : 'custom') : ''}
          onChange={(e) => {
            set(undefined)
            change(e.target.value ? { $ref: e.target.value } : shape.type === 'object' ? {} : '')
          }}
        >
          <option value="">Fixed</option>
          {ref && !refs.includes(x.$ref) && <option value="custom">Result</option>}
          {refs.map((r) => (
            <option value={r} key={r}>
              {r}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
