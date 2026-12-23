import { envelope } from './preview.js'
import { memo, useRef, useState, type PointerEvent } from 'react'
import { scaleLinear } from 'd3'
import { LiveLine, LiveBar } from '../react/LiveMarks.js'
import { columnSpans, nearestIndex, numericExtent, selectedRange, type NumericRange } from './geometry.js'
import { valid } from './timelineLayout.js'
import type { TimelineRow, SeriesStyle } from './types.js'
import { numberLabel } from './axes.js'

type PreviewProps = {
  width: number
  xs: readonly number[]
  rows: readonly TimelineRow[]
  series: readonly SeriesStyle[]
  showPoints?: boolean
}
const Preview = memo(function Preview({ width, xs, rows, series, showPoints }: PreviewProps) {
  const bars = series.filter((s) => s.kind === 'bar')
  const slots = bars.length ? columnSpans(xs) : null
  const x = scaleLinear()
    .domain(slots ? [slots[0].left, slots[slots.length - 1].right] : numericExtent([xs[0], xs[xs.length - 1]]))
    .range([0, width])
  return (
    <g pointerEvents="none">
      {series.map((item) => {
        const values = rows.map((r) => r[item.id])
        const extent = numericExtent(item.kind === 'bar' ? [0, ...values] : values)
        const y = scaleLinear().domain(extent).range([29, 3])
        if (slots && item.kind === 'bar')
          return (
            <g key={item.id}>
              {slots.map((slot, i) => {
                const v = values[i]
                if (!valid(v)) return null
                const w = (x(slot.right) - x(slot.left)) / bars.length
                return (
                  <LiveBar
                    key={i}
                    x={x(slot.left) + w * bars.indexOf(item)}
                    y={y(0)}
                    width={w}
                    height={y(v) - y(0)}
                    fill={item.colorFor?.(v, rows[i]) ?? item.color}
                  />
                )
              })}
            </g>
          )
        const points = values.map((n, i) => ({ x: x(xs[i]), y: valid(n) ? y(n) : null }))
        return (
          <g key={item.id}>
            <LiveLine points={envelope(points, width)} stroke={item.color} strokeWidth={1} />
            {(showPoints || points.length === 1) &&
              points.map((p, i) =>
                p.y == null ? null : <circle key={i} cx={p.x} cy={p.y} r={1.8} fill={item.color} />,
              )}
          </g>
        )
      })}
    </g>
  )
})

/** Handles and the selected window move in source coordinates. The miniature always shows the full series. */
export function Navigator({
  first,
  last,
  format = numberLabel,
  onRange,
  ...props
}: PreviewProps & {
  first: number
  last: number
  format?: (x: number) => string
  onRange: (range: NumericRange) => void
}) {
  const { width, xs } = props
  const max = xs.length - 1
  const x = scaleLinear().domain([xs[0], xs[max]]).range([0, width])
  const at = (i: number) => (xs[0] === xs[max] ? (i / Math.max(1, max)) * width : x(xs[i]))
  const index = (v: number) => (xs[0] === xs[max] ? Math.round((v / width) * max) : nearestIndex(xs, x.invert(v)))
  const drag = useRef<{ kind: number; first: number; last: number; start: number } | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  function position(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return index(Math.max(0, Math.min(width, ((e.clientX - rect.left) * width) / rect.width)))
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d) return
    const value = position(e)
    const delta = Math.min(max - d.last, Math.max(-d.first, value - d.start))
    const a = d.kind === 0 ? Math.min(value, d.last) : d.kind === 2 ? d.first + delta : d.first
    const b = d.kind === 1 ? Math.max(value, d.first) : d.kind === 2 ? d.last + delta : d.last
    if (a !== first || b !== last) onRange(selectedRange(xs, a, b))
  }
  const lo = at(first),
    hi = at(last)
  return (
    <svg
      data-graphkit="navigator"
      width={width}
      height={32}
      style={{ display: 'block', overflow: 'visible', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !max) return
        const start = position(e)
        const handle = (e.target as Element).closest('[data-handle]')
        const kind = handle
          ? Number(handle.getAttribute('data-handle'))
          : start > first && start < last
            ? 2
            : start <= first
              ? 0
              : 1
        drag.current = { kind, first, last, start }
        e.currentTarget.setPointerCapture(e.pointerId)
        if (!handle) move(e)
      }}
      onPointerMove={move}
      onPointerUp={(e) => {
        move(e)
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onDoubleClick={() => onRange(null)}
    >
      <rect width={width} height={32} fill="currentColor" fillOpacity={0.065} />
      <Preview {...props} />
      <rect width={lo} height={32} fill="currentColor" opacity={0.2} />
      <rect x={hi} width={width - hi} height={32} fill="currentColor" opacity={0.2} />
      <rect
        x={lo}
        y={1}
        width={hi - lo}
        height={30}
        fill="transparent"
        stroke="currentColor"
        strokeOpacity={0.6}
        cursor="grab"
      />
      {[first, last].map((row, j) => {
        const min = j ? first : 0,
          maximum = j ? max : last
        const label = j ? 'Range end' : 'Range start'
        const anchor = j ? hi : lo
        return (
          <g
            role="slider"
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={maximum}
            aria-valuenow={row}
            aria-valuetext={format(xs[row])}
            key={j}
            tabIndex={0}
            data-handle={j}
            cursor="ew-resize"
            onFocus={() => setFocus(j)}
            onBlur={() => setFocus(null)}
            onKeyDown={(e) => {
              let next = row
              switch (e.key) {
                case 'ArrowLeft':
                case 'ArrowDown':
                  next--
                  break
                case 'ArrowRight':
                case 'ArrowUp':
                  next++
                  break
                case 'PageUp':
                  next += Math.max(1, Math.round(max / 10))
                  break
                case 'PageDown':
                  next -= Math.max(1, Math.round(max / 10))
                  break
                case 'Home':
                  next = min
                  break
                case 'End':
                  next = maximum
                  break
                default:
                  return
              }
              e.preventDefault()
              e.stopPropagation()
              next = Math.min(maximum, Math.max(min, next))
              onRange(selectedRange(xs, j ? first : next, j ? next : last))
            }}
          >
            <title>
              {label} · {format(xs[row])}
            </title>
            <rect x={anchor + (j ? -10 : -12)} width={22} height={32} fill="transparent" />
            <rect x={anchor + (j ? 0 : -10)} y={0} width={10} height={32} fill="currentColor" rx={2} />
            <path stroke="white" d={`M${anchor + (j ? 5 : -5)},9v14`} />
            {focus === j && (
              <text
                x={width / 2}
                textAnchor="middle"
                y={21}
                fontSize={12}
                fill="currentColor"
                stroke="var(--gk-tooltip-bg, Canvas)"
                strokeWidth={3}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {format(xs[row])}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
