import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { radarLayout, radarPath, type RadarLayout } from '../radar.js'
import { useHostWidth, useMeasured } from './ProfilePlot.js'

export interface RadarSeries {
  id: string
  color: string
  /** Shares from 0 to 1, one for each axis. Null leaves a gap. */
  values: readonly (number | null)[]
}
export interface RadarPlotProps {
  label: string
  /** Names round the rings. `title` is the full name of a short one. */
  axes: readonly { id: string; label: string; title?: string }[]
  series: readonly RadarSeries[]
  /** Measured from the page when omitted. */
  width?: number
  maxRadius?: number
  fontSize?: number
  measure?: (text: string, fontSize: number) => number
  rings?: readonly number[]
  ink?: { text?: string; grid?: string; halo?: string }
  /** The reading on an axis, or the summary without one. */
  describe?: (axis: number | null) => string
  onCursor?: (axis: number | null) => void
  className?: string
  children?: (layout: RadarLayout, axis: number | null) => ReactNode
}

/** Several things compared on the same shares, with a cursor that goes round the axes. */
export function RadarPlot({
  label,
  axes,
  series,
  width: given,
  maxRadius,
  fontSize = 10,
  measure,
  rings = RINGS,
  ink = {},
  describe,
  onCursor,
  className,
  children,
}: RadarPlotProps) {
  const host = useRef<HTMLDivElement>(null)
  const width = useHostWidth(host, given)
  const measured = useMeasured(given)
  const [cursor, setCursor] = useState<number | null>(null)
  const axis = cursor !== null && cursor < axes.length ? cursor : null
  const layout = useMemo(
    () =>
      radarLayout(
        axes.map((a) => a.label),
        { width, maxRadius, fontSize, measure },
      ),
    [axes, width, maxRadius, fontSize, measure],
  )
  const { text = 'currentColor', grid = 'currentColor', halo = 'white' } = ink

  function show(next: number | null) {
    if (next === cursor) return
    setCursor(next)
    onCursor?.(next)
  }
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const scale = box.width ? width / box.width : 1
    const x = (e.clientX - box.left) * scale,
      y = (e.clientY - box.top) * scale
    // The blank corners beside the rings belong to no axis.
    const reach = Math.hypot(x - layout.cx, y - layout.cy)
    show(reach > 4 && reach < layout.radius + 40 ? layout.nearest(x, y) : null)
  }
  function key(e: KeyboardEvent) {
    const last = axes.length - 1
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? axis === null || axis === last
          ? 0
          : axis + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? axis
            ? axis - 1
            : last
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : e.key === 'Escape' && axis !== null
                ? null
                : undefined
    if (next === undefined) return
    e.preventDefault()
    show(next)
  }
  const box = { position: 'relative', width: given ?? '100%', minWidth: 0 } as const
  if (!measured || axes.length < 3) return <div ref={host} data-graphkit="radar" className={className} style={box} />
  return (
    <div ref={host} data-graphkit="radar" className={className} style={box}>
      <svg
        width={width}
        height={layout.height}
        viewBox={`0 0 ${width} ${layout.height}`}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={axes.length}
        aria-valuenow={(axis ?? 0) + 1}
        aria-valuetext={describe?.(axis)}
        style={{ display: 'block', maxWidth: '100%', outline: 'none', touchAction: 'pan-y', userSelect: 'none' }}
        onKeyDown={key}
        onPointerMove={point}
        onPointerDown={(e) => {
          if (!e.button) point(e)
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch') show(null)
        }}
        onBlur={() => show(null)}
      >
        <Shapes layout={layout} axes={axes} series={series} rings={rings} grid={grid} text={text} fontSize={fontSize} />
        {axis !== null && (
          <g data-graphkit="radar-cursor" pointerEvents="none">
            <line
              x1={layout.cx}
              y1={layout.cy}
              x2={layout.spokes[axis].x}
              y2={layout.spokes[axis].y}
              stroke="currentColor"
              strokeOpacity={0.5}
            />
            {series.map(({ id, color, values }) => {
              const value = values[axis]
              if (value === null || !Number.isFinite(value)) return null
              const [x, y] = layout.at(axis, Math.max(0, Math.min(1, value)))
              return <circle key={id} cx={x} cy={y} r={4} fill={color} stroke={halo} strokeWidth={1.5} />
            })}
          </g>
        )}
        {children?.(layout, axis)}
      </svg>
    </div>
  )
}

const RINGS = [0.25, 0.5, 0.75, 1]

const Shapes = memo(function Shapes({
  layout,
  axes,
  series,
  rings,
  grid,
  text,
  fontSize,
}: Required<Pick<RadarPlotProps, 'axes' | 'series' | 'rings' | 'fontSize'>> & {
  layout: RadarLayout
  grid: string
  text: string
}) {
  const { spokes, at, cx, cy } = layout
  return (
    <>
      <path
        data-graphkit="radar-grid"
        fill="none"
        stroke={grid}
        d={
          rings.map((r) => `M${spokes.map((_, i) => at(i, r).map((v) => +v.toFixed(2)).join(' ')).join('L')}Z`).join('') +
          spokes.map((s) => `M${cx} ${cy}L${+s.x.toFixed(2)} ${+s.y.toFixed(2)}`).join('')
        }
      />
      {series.map(({ id, color, values }) => {
        const { d, whole, points } = radarPath(values, at)
        return (
          <g key={id} data-graphkit="radar-series" data-series={id}>
            {d && (
              <path d={d} fill={whole ? color : 'none'} fillOpacity={0.15} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
            )}
            <path
              d={points.map((p) => (p ? `M${+p[0].toFixed(2)} ${+p[1].toFixed(2)}h.01` : '')).join('')}
              fill="none"
              stroke={color}
              strokeWidth={5}
              strokeLinecap="round"
            />
          </g>
        )
      })}
      <g fontSize={fontSize} fill={text}>
        {spokes.map(
          ({ label }, i) =>
            label && (
              <text key={axes[i].id} x={label.x} y={label.y} textAnchor={label.anchor}>
                {(axes[i].title ?? axes[i].label) !== label.text && <title>{axes[i].title ?? axes[i].label}</title>}
                {label.text}
              </text>
            ),
        )}
      </g>
    </>
  )
})
