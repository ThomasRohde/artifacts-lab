import React, { useId, useState } from 'react'
type Point = { label: string; value: number | null }
const short = (v: number) =>
  Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v)
export function Chart({
  points,
  kind = 'area',
  height = 178,
  color = 'var(--accent)',
  label = 'Activity',
}: {
  points: Point[]
  kind?: 'area' | 'line' | 'bar' | 'sparkline'
  height?: number
  color?: string
  label?: string
}) {
  const unique = useId().replaceAll(':', '')
  const [focus, setFocus] = useState<number>()
  const spark = kind === 'sparkline',
    bar = kind === 'bar'
  const values = points.flatMap((d) => (d.value == null ? [] : [d.value]))
  if (!values.length)
    return (
      <span className="muted" role="status">
        No recorded values
      </span>
    )
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values),
    span = high - low || 1
  const w = 760,
    h = 210,
    pad = bar ? w / (2 * points.length) : 7,
    x = (i: number) => (points.length < 2 ? w / 2 : pad + ((w - 2 * pad) * i) / (points.length - 1))
  const y = (v: number) => 6 + ((high - v) * (h - 12)) / span
  const paths: Array<Array<[number, number]>> = []
  let start = true
  points.forEach((v, i) => {
    if (v.value == null) {
      start = true
      return
    }
    if (start) {
      paths.push([])
      start = false
    }
    paths.at(-1)!.push([x(i), y(v.value)])
  })
  const current = focus == null ? undefined : points[focus]
  return (
    <div
      style={{
        position: 'relative',
        minWidth: 0,
        paddingLeft: spark ? 0 : 45,
        paddingBottom: spark ? 0 : 20,
        color: 'var(--muted)',
        fontSize: 11,
        fontVariantNumeric: 'tabular-nums',
      }}
      role="figure"
      aria-label={label}
    >
      {!spark &&
        [0, 0.25, 0.5, 0.75, 1].map((f) => (
          <span key={f} style={{ position: 'absolute', top: (0.03 + f * 0.94) * height - 8, left: 0 }}>
            {short(high - f * span)}
          </span>
        ))}
      <div style={{ position: 'relative', height }}>
        <svg
          role="img"
          aria-label={label + ' · ' + points.length + ' observations'}
          width="100%"
          height={height}
          viewBox={'0 0 ' + w + ' ' + h}
          preserveAspectRatio="none"
          style={{ display: 'block', overflow: 'visible' }}
          tabIndex={0}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setFocus(
              Math.max(
                0,
                Math.min(
                  points.length - 1,
                  Math.round(
                    ((((e.clientX - box.left) * w) / box.width - pad) / (w - 2 * pad || 1)) *
                      (points.length - 1),
                  ),
                ),
              ),
            )
          }}
          onPointerLeave={() => setFocus(undefined)}
          onBlur={() => setFocus(undefined)}
          onFocus={() => setFocus(points.length - 1)}
          onKeyDown={(e) => {
            if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
              e.preventDefault()
              setFocus(
                Math.max(
                  0,
                  Math.min(points.length - 1, (focus ?? 0) + (e.key === 'ArrowRight' ? 1 : -1)),
                ),
              )
            }
          }}
        >
          <defs>
            <linearGradient id={unique} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor={color} stopOpacity=".32" />
              <stop offset="1" stopColor={color} stopOpacity=".015" />
            </linearGradient>
          </defs>
          {!spark &&
            [0, 0.25, 0.5, 0.75, 1].map((f) => (
              <path
                key={f}
                d={'M0 ' + (6 + f * (h - 12)) + 'H' + w}
                stroke="var(--line)"
                strokeDasharray={f === 1 ? '' : '4 5'}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          {paths.map((path, i) => {
            const line = 'M' + path.map((pair) => pair.join(' ')).join(' L')
            if (bar)
              return (
                <g key={i}>
                  {path.map(([px, py]) => (
                    <rect
                      key={px}
                      x={px - pad * 0.74}
                      y={Math.min(py, y(0))}
                      width={pad * 1.48}
                      height={Math.abs(y(0) - py)}
                      rx={2}
                      fill={color}
                    />
                  ))}
                </g>
              )
            return (
              <g key={i}>
                {kind === 'area' && (
                  <path
                    d={line + ' L' + path.at(-1)![0] + ' ' + y(0) + ' L' + path[0][0] + ' ' + y(0) + 'Z'}
                    fill={'url(#' + unique + ')'}
                  />
                )}
                <path
                  d={line}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
                {path.length === 1 && <circle cx={path[0][0]} cy={path[0][1]} r="4" fill={color} />}
              </g>
            )
          })}
          {current && (
            <g>
              <path d={'M' + x(focus!) + ' 0V' + h} stroke={color} strokeDasharray="3 3" />
              {current.value != null && (
                <circle
                  cx={x(focus!)}
                  cy={y(current.value)}
                  r={5}
                  fill={color}
                  stroke="var(--panel)"
                  strokeWidth="2"
                />
              )}
            </g>
          )}
        </svg>
        {!spark &&
          [...new Set([0, Math.round((points.length - 1) / 2), points.length - 1])].map((j, i) => (
            <span
              key={j}
              style={{
                position: 'absolute',
                top: '100%',
                ...(i === 0
                  ? { left: 0 }
                  : i === 1 && points.length > 2
                    ? { left: '50%', transform: 'translateX(-50%)' }
                    : { right: 0 }),
              }}
            >
              {points[j].label}
            </span>
          ))}
        {current && (
          <output
            aria-live="polite"
            style={{
              position: 'absolute',
              top: 3,
              left: focus! > points.length / 2 ? 0 : 'auto',
              right: focus! > points.length / 2 ? 'auto' : 0,
              background: 'var(--panel)',
              color: 'var(--ink)',
              padding: '4px 8px',
              border: '1px solid var(--line)',
              borderRadius: 6,
              pointerEvents: 'none',
            }}
          >
            {current.label} · {current.value?.toLocaleString() ?? 'No reading'}
          </output>
        )}
      </div>
    </div>
  )
}
export function Heatmap({
  points,
  rows = 7,
  color = 'var(--accent)',
  label = 'Daily activity',
}: {
  points: Point[]
  rows?: number
  color?: string
  label?: string
}) {
  const max = Math.max(1, ...points.map((d) => d.value ?? 0))
  const [index, select] = useState<number>()
  return (
    <div
      role="figure"
      aria-label={label}
      tabIndex={0}
      onKeyDown={(e) => {
        const delta = (
          { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -rows, ArrowRight: rows } as Record<string, number>
        )[e.key]
        if (delta) {
          e.preventDefault()
          select(Math.max(0, Math.min(points.length - 1, (index ?? 0) + delta)))
        }
      }}
      onPointerLeave={() => select(undefined)}
      style={{ position: 'relative' }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateRows: 'repeat(' + rows + ',1fr)',
          gridAutoFlow: 'column',
          gap: 4,
        }}
      >
        {points.map(({ label, value }, i) => (
          <span
            key={i}
            title={label + ' · ' + (value?.toLocaleString() ?? 'No reading')}
            onPointerEnter={() => select(i)}
            style={{
              minHeight: 9,
              aspectRatio: '1.2',
              maxHeight: 26,
              width: '100%',
              borderRadius: 3,
              outline: i === index ? '2px solid var(--ink)' : 'none',
              background:
                value === null
                  ? 'var(--line)'
                  : 'color-mix(in srgb,' + color + ' ' + (12 + (88 * value) / max) + '%,var(--panel))',
            }}
          />
        ))}
      </div>
      <div
        style={{ fontSize: 11, marginTop: 5, minHeight: 18, color: 'var(--muted)' }}
        aria-live="polite"
      >
        {index !== undefined && points[index]
          ? points[index].label + ' · ' + (points[index].value?.toLocaleString() ?? 'No reading')
          : label}
      </div>
    </div>
  )
}
export function Gauge({
  value,
  size = 112,
  label = 'Used',
  color = 'var(--accent)',
}: {
  value: number
  size?: number
  label?: string
  color?: string
}) {
  return (
    <div
      style={{ position: 'relative', width: size, height: size, flex: '0 0 auto' }}
      role="meter"
      aria-valuenow={value}
      aria-label={label}
    >
      <svg viewBox="0 0 100 100" width="100%">
        <circle cx="50" cy="50" r="44" stroke="var(--line)" strokeWidth="8" fill="none" />
        <circle
          cx="50"
          cy="50"
          r="44"
          pathLength="100"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={Math.max(0, Math.min(100, value)) + ' 100'}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'grid',
          placeContent: 'center',
          textAlign: 'center',
        }}
      >
        <b style={{ fontSize: size * 0.19, lineHeight: 1.15 }}>{+value.toFixed(1)}%</b>
        <small style={{ fontSize: size * 0.11 }}>{label}</small>
      </div>
    </div>
  )
}
export function Metric({
  title,
  value,
  note,
}: {
  title: string
  value: React.ReactNode
  note?: React.ReactNode
}) {
  return (
    <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
      <div className="muted" style={{ fontSize: 13 }}>
        {title}
      </div>
      <strong
        style={{
          fontSize: 'clamp(22px,3vw,32px)',
          letterSpacing: '-.04em',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </strong>
      {note != null && (
        <div className="muted" style={{ fontSize: 12 }}>
          {note}
        </div>
      )}
    </div>
  )
}
