import React, { useState, useMemo, useId } from 'react'
import { ErrorState, Empty, options, useValue, type Props } from './controls'
export function Search({ label = 'Search', value, onChange, placeholder = 'Search…' }: Props<'Search'>) {
  const [q, set] = useValue(value, '', onChange)
  return (
    <input
      className="ui-search"
      type="search"
      aria-label={label}
      value={q}
      placeholder={placeholder}
      onChange={(e) => set(e.target.value)}
    />
  )
}
export function Filter({ label = 'Filter', value, onChange, items }: Props<'Filter'>) {
  const fields = options(items),
    [current, set] = useValue(value, fields.find((x) => !x.disabled)?.id || '', onChange)
  return (
    <select
      className="ui-filter"
      aria-label={label}
      value={current}
      onChange={(e) => set(e.target.value)}
    >
      {fields.map((i) => (
        <option key={i.id} disabled={i.disabled} value={i.id}>
          {i.label}
          {i.note ? ' · ' + i.note : ''}
        </option>
      ))}
    </select>
  )
}
export function Pagination({ page, total, size, onChange }: Props<'Pagination'>) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, size)))
  return (
    <div className="ui-pages">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label="Previous page"
      >
        ‹
      </button>
      <span aria-live="polite">
        {page} / {pages}
      </span>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        ›
      </button>
    </div>
  )
}
const display = (v: unknown) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
const cellOrder = Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
export function DataGrid<T extends object>({
  rows,
  columns,
  label = 'Records',
  pageSize = 12,
  search = true,
  onSelect,
  onEdit,
  empty,
}: Parameters<typeof UI.DataGrid<T>>[0]) {
  type Field = keyof T & string
  const [sort, order] = useState<{ field: Field; desc: boolean }>(),
    [filter, set] = useState(''),
    [page, move] = useState(1)
  const heads: UI.Column<T>[] = (columns || (Object.keys(rows[0] || {}) as Field[])).map((c) =>
    typeof c === 'string' ? { key: c } : c,
  )
  const keys = heads.map((c) => c.key)
  const data = useMemo(() => {
    const q = filter.trim().toLocaleLowerCase()
    const items = q
      ? rows.filter((r) => keys.some((k) => display(r[k]).toLocaleLowerCase().includes(q)))
      : rows.slice()
    if (sort) {
      const by = sort.field,
        dir = sort.desc ? -1 : 1
      items.sort((a, b) => {
        const x = a[by],
          y = b[by]
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
        return (
          dir *
          (typeof x === 'number' && typeof y === 'number'
            ? x - y
            : cellOrder.compare(display(x), display(y)))
        )
      })
    }
    return items
  }, [filter, rows, sort, JSON.stringify(keys)])
  const size = Math.max(1, Math.floor(pageSize)),
    p = Math.max(1, Math.min(page, Math.ceil(data.length / size)))
  return (
    <div className="ui-grid">
      {search && (
        <div className="ui-line">
          <Search
            value={filter}
            onChange={(q) => {
              set(q)
              move(1)
            }}
            placeholder={'Search ' + label.toLocaleLowerCase() + '…'}
          />
          <small>
            {data.length.toLocaleString()} {label.toLocaleLowerCase()}
          </small>
        </div>
      )}
      {data.length ? (
        <div className="ui-table">
          <table aria-label={label}>
            <thead>
              <tr>
                {heads.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    style={{ textAlign: c.align }}
                    aria-sort={sort?.field === c.key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        order({ field: c.key, desc: sort?.field === c.key ? !sort.desc : false })
                        move(1)
                      }}
                    >
                      {c.label || c.key}
                      {sort?.field === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.slice((p - 1) * size, p * size).map((r, i) => (
                <tr key={String((r as UI.Row).id ?? i) + '-' + p}>
                  {heads.map((c, j) => {
                    const field = c.key,
                      text = display(r[field]),
                      content = c.render ? c.render(r[field], r) : text
                    return (
                      <td key={field} style={{ textAlign: c.align }}>
                        {c.editable && onEdit ? (
                          <input
                            key={text}
                            defaultValue={text}
                            aria-label={(c.label || field) + ' row ' + (i + 1)}
                            onBlur={(e) => {
                              if (e.target.value !== text) onEdit(r, field, e.target.value)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') e.currentTarget.value = text
                              if (['Escape', 'Enter'].includes(e.key)) e.currentTarget.blur()
                            }}
                          />
                        ) : !j && onSelect ? (
                          <button type="button" className="ui-link" onClick={() => onSelect(r)}>
                            {content || 'Open'}
                          </button>
                        ) : (
                          content
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        empty || (
          <Empty
            title={filter ? 'No matches' : 'No records'}
            detail={filter ? 'Try a different search.' : undefined}
          />
        )
      )}
      {data.length > size && <Pagination page={p} total={data.length} size={size} onChange={move} />}
    </div>
  )
}
export function Table<T extends object>(p: Parameters<typeof UI.Table<T>>[0]) {
  return <DataGrid search={false} pageSize={Math.max(1, p.rows.length)} {...p} />
}
export function Tree({ items, selected, onSelect, label = 'Folders' }: Props<'Tree'>) {
  const [value, set] = useValue(selected, '', onSelect)
  const rows = (v: UI.Item[], depth: number): React.ReactNode =>
    depth > 18 ? null : (
      <ul>
        {v.map((n) => (
          <li key={n.id}>
            {n.children?.length ? (
              <details open={depth === 0}>
                <summary>{n.label}</summary>
                {rows(n.children, depth + 1)}
              </details>
            ) : (
              <button type="button" aria-pressed={value === n.id} onClick={() => set(n.id)}>
                {n.label}
                {n.note && <small>{n.note}</small>}
              </button>
            )}
          </li>
        ))}
      </ul>
    )
  return (
    <nav className="ui-tree" aria-label={label}>
      {rows(items, 0)}
    </nav>
  )
}
export function DateTime({ label, value, onChange, type = 'date' }: Props<'DateTime'>) {
  const [v, set] = useValue(value, '', onChange)
  return (
    <label className="ui-field">
      {label}
      <input type={type} value={v} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
export function Form({ fields, initial = {}, submit = 'Save', onSave }: Props<'Form'>) {
  const [busy, wait] = useState(false),
    [error, fail] = useState<unknown>(),
    [done, complete] = useState(false),
    prefix = useId()
  return (
    <form
      className="ui-form"
      onChange={() => complete(false)}
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        const data = new FormData(e.currentTarget)
        const row = Object.fromEntries(
          fields.map(({ type, key }, i) => {
            const v = data.get(prefix + i)
            return [
              key,
              type === 'checkbox' ? v !== null : type === 'number' && v !== '' ? Number(v) : v,
            ]
          }),
        )
        try {
          wait(true)
          fail(null)
          await onSave?.(row)
          complete(true)
        } catch (e) {
          fail(e)
        } finally {
          wait(false)
        }
      }}
    >
      {fields.map((f, i) => {
        const props = {
          name: prefix + i,
          placeholder: f.placeholder,
          required: f.required,
          defaultValue: display(initial[f.key]),
        }
        return (
          <label key={f.key} className={'ui-field ' + f.type}>
            {f.label}
            {f.type === 'select' ? (
              <select {...props}>
                {options(f.options || []).map((o) => (
                  <option key={o.id} value={o.id} disabled={o.disabled}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea {...props} />
            ) : f.type === 'checkbox' ? (
              <input
                type="checkbox"
                name={props.name}
                required={f.required}
                defaultChecked={!!initial[f.key]}
              />
            ) : (
              <input
                {...props}
                type={f.type || 'text'}
                min={f.min}
                max={f.max}
                step={f.type === 'number' ? 'any' : undefined}
              />
            )}
          </label>
        )
      })}
      {!!error && <ErrorState error={error} />}
      <div className="ui-tools">
        <button className="ui-primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : submit}
        </button>
        {done && <small role="status">{onSave ? 'Saved' : 'Form validated'}</small>}
      </div>
    </form>
  )
}
export function Timeline({ items, label = 'Activity' }: Props<'Timeline'>) {
  return (
    <ol aria-label={label} className="ui-timeline">
      {items.map((item, i) => (
        <li key={i}>
          <div className="ui-line">
            <strong>{item.title || item.event}</strong>
            {item.at != null && (
              <time>
                {typeof item.at === 'number' ? new Date(item.at).toLocaleTimeString() : item.at}
              </time>
            )}
          </div>
          {(item.detail || item.state) && (
            <small>{[item.detail, item.state].filter(Boolean).join(' · ')}</small>
          )}
        </li>
      ))}
    </ol>
  )
}
