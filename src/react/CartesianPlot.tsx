import { Readout, localPointer, usePointerAnchor } from '../interactive/Readout.js'
import { useState, type ReactNode, type MouseEvent } from 'react'
import { cartesianLayout, finiteValue, type CartesianOptions, type CartesianSeries } from '../cartesian.js'
import { clipText } from '../fitLabel.js'
import { FONT } from '../theme.js'
import { wrapCategory } from './CategoryAxis.js'
import { LiveBar, LiveLine, LivePoint } from './LiveMarks.js'

export interface CartesianPlotProps extends CartesianOptions {
  label: string
  labelForRow?: (index: number) => string
  formatValue?: (value: number, series: CartesianSeries) => string
  selectedIndex?: number
  onSelect?: (index: number) => void
  legend?: boolean
  activePoints?: boolean
  onVisibilityChange?: (id: string, visible: boolean) => void
}

type Layout = ReturnType<typeof cartesianLayout>

function Axes({ layout, options }: { layout: Layout; options: CartesianOptions }) {
  const { left, right, top, bottom, ticks, angle, labelsAt, at, step } = layout
  const { horizontal, labels, xTitle, height } = options
  const rowStride = Math.ceil(13 / step)
  return (
    <g fill="currentColor" fontSize={11} fontWeight={500}>
      {!horizontal &&
        (options.verticalGrid ?? layout.paths.length > 0) &&
        labelsAt.map(({ anchor }, i) => (
          <line
            key={'grid' + i}
            data-graphkit="vertical-grid"
            x1={anchor}
            x2={anchor}
            y1={top}
            y2={bottom}
            stroke="currentColor"
            strokeOpacity={0.15}
            strokeDasharray="3 3"
          />
        ))}
      {ticks.map(({ value, pos, label }) => (
        <g key={value}>
          <line
            x1={horizontal ? pos : left}
            x2={horizontal ? pos : right}
            y1={horizontal ? top : pos}
            y2={horizontal ? bottom : pos}
            stroke="currentColor"
            strokeOpacity={value === 0 ? 0.4 : 0.15}
            strokeDasharray={value === 0 ? undefined : '3 3'}
          />
          <text
            x={horizontal ? pos : left - 6}
            y={horizontal ? bottom + 16 : pos + 4}
            textAnchor={horizontal ? 'middle' : 'end'}
          >
            {horizontal ? label : clipText(label, left - 7)}
          </text>
        </g>
      ))}
      {/* The plot edges are independent of the zero gridline on signed and fitted scales. */}
      <g data-graphkit="axis-lines" fill="none" stroke="currentColor" shapeRendering="crispEdges">
        <path d={`M${left},${top}V${bottom}H${right}`} />
        {ticks.map(({ value, pos }) => (
          <path key={value} d={horizontal ? `M${pos},${bottom}v4` : `M${left},${pos}h-3`} />
        ))}
        {horizontal
          ? labels.map((_, i) => (i % rowStride ? null : <path key={i} d={`M${left},${at(i)}h-3`} />))
          : labelsAt.map(({ anchor }, i) => <path key={i} d={`M${anchor},${bottom}v4`} />)}
      </g>
      {horizontal
        ? labels.map((label, i) => {
            if (i % rowStride) return null
            const room = left - 10
            const chunks = step >= 25 ? wrapCategory(label, room) : [label]
            const lines = chunks.length > 1 ? [chunks[0], chunks.slice(1).join(' ')] : chunks
            return (
              <text key={i} textAnchor="end" y={at(i) + 4 - (lines.length - 1) * 6}>
                <title>{label}</title>
                {lines.map((s, j) => (
                  <tspan key={j} x={left - 6} dy={j ? 12 : 0}>
                    {clipText(s, room)}
                  </tspan>
                ))}
              </text>
            )
          })
        : labelsAt.map(({ pos, text, full }, i) => (
            <text
              key={i}
              textAnchor={angle ? 'end' : 'middle'}
              transform={`translate(${pos},${bottom + 15}) rotate(${-angle})`}
            >
              {text !== full && <title>{full}</title>}
              {text}
            </text>
          ))}
      {xTitle && (
        <text x={(left + right) / 2} y={height - 5} textAnchor="middle">
          {clipText(xTitle, right - left)}
        </text>
      )}
    </g>
  )
}

function Marks({ layout }: { layout: Layout }) {
  return (
    <>
      {layout.rects.map(({ series, index, x, y, width, height }) => (
        <LiveBar
          key={series.id + ':' + index}
          x={x}
          y={y}
          width={width}
          height={height}
          fill={series.colors?.[index] ?? series.color}
        />
      ))}
      {layout.paths.map(({ series, points }) => (
        <g key={series.id}>
          <LiveLine
            points={points}
            type={series.curve}
            stroke={series.color}
            strokeWidth={series.strokeWidth}
            strokeDasharray={series.dashed ? '5 4' : undefined}
          />
          {points.map(({ x, y }, i) => {
            if (y == null) return null
            const isolated = points[i - 1]?.y == null && points[i + 1]?.y == null
            const radius = series.dotRadius || (isolated ? 2.5 : 0)
            return radius > 0 ? (
              <LivePoint key={i} cx={x} cy={y} size={Math.PI * radius ** 2} fill={series.color} />
            ) : null
          })}
        </g>
      ))}
    </>
  )
}

// Keep the static SVG children out of the pointer update path.
function Interaction({
  layout,
  options,
  children,
}: {
  layout: Layout
  options: CartesianPlotProps
  children: ReactNode
}) {
  const { labels, horizontal, width, height, label, formatValue = String, onSelect, selectedIndex } = options
  const { top, left, bottom, right, at, nearest, shown } = layout
  const [hover, setHover] = useState(-1)
  const [pin, pinRow] = useState<{ index: number; label: string } | null>(null)
  const pinned = pin && labels[pin.index] === pin.label ? pin.index : -1
  const { track, ref } = usePointerAnchor()
  function clear() {
    pinRow(null)
    setHover(-1)
    track()
  }
  const active = pinned >= 0 ? pinned : hover >= 0 && hover < labels.length ? hover : -1
  const selected = selectedIndex != null && selectedIndex >= 0 && selectedIndex < labels.length ? selectedIndex : -1
  function hit(e: MouseEvent<SVGSVGElement>) {
    const { x, y } = localPointer(e, width, height)
    track({ x, y })
    if (x < (horizontal ? 0 : left) || x > right || y < top || y > bottom) return -1
    return nearest(horizontal ? y : x)
  }
  const dots =
    active < 0
      ? []
      : layout.paths.flatMap(({ series, points }) => {
          const p = points[active]
          return p?.y == null ? [] : [{ ...p, y: p.y, id: series.id, color: series.color }]
        })
  const bar = horizontal && active >= 0 ? layout.rects.find((d) => d.index === active) : undefined
  const marker = (i: number, pinned: boolean) =>
    i < 0 ? null : (
      <line
        pointerEvents="none"
        stroke="currentColor"
        strokeOpacity={pinned ? 0.95 : 0.5}
        strokeWidth={pinned ? 2 : 1}
        strokeDasharray={pinned ? undefined : '3 2'}
        x1={horizontal ? left : at(i)}
        x2={horizontal ? right : at(i)}
        y1={horizontal ? at(i) : top}
        y2={horizontal ? at(i) : bottom}
      />
    )
  return (
    <div style={{ position: 'relative', height }}>
      <svg
        width={width}
        height={height}
        style={{ display: 'block', cursor: onSelect ? 'pointer' : undefined }}
        role="img"
        aria-label={label}
        tabIndex={labels.length ? 0 : undefined}
        aria-description={
          'Use arrow keys to inspect rows, Home and End to jump, Escape to dismiss.' +
          (onSelect ? ' Enter or Space selects the row.' : ' Click or press Enter to pin a value.')
        }
        onPointerMove={(e) => {
          if (pinned < 0) setHover(hit(e))
        }}
        onPointerCancel={clear}
        onPointerLeave={() => setHover(-1)}
        onBlur={clear}
        onClick={(e) => {
          const row = hit(e)
          if (row < 0 || row === pinned) {
            clear()
            return
          }
          setHover(row)
          if (onSelect) onSelect(row)
          else pinRow({ index: row, label: labels[row] })
        }}
        onKeyDown={(e) => {
          if (!labels.length) return
          const row = active < 0 ? selected : active
          if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
            pinRow(null)
            track()
          }
          switch (e.key) {
            case 'Home':
              setHover(0)
              break
            case 'End':
              setHover(labels.length - 1)
              break
            case 'ArrowDown':
            case 'ArrowRight':
              setHover(Math.min(labels.length - 1, row + 1))
              break
            case 'ArrowUp':
            case 'ArrowLeft':
              setHover(row < 0 ? labels.length - 1 : Math.max(0, row - 1))
              break
            case 'Escape':
              if (active < 0) return
              clear()
              break
            case 'Enter':
            case ' ':
              if (row < 0) return
              if (onSelect) onSelect(row)
              else if (pinned === row) clear()
              else pinRow({ index: row, label: labels[row] })
              break
            default:
              return
          }
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        {children}
        {marker(selected, true)}
        <g data-gk-overlay="" pointerEvents="none">
          {marker(active, pinned >= 0)}
          {options.activePoints !== false &&
            dots.map((d) => (
              <circle
                key={d.id}
                data-graphkit="active-point"
                cx={d.x}
                cy={d.y}
                r={4}
                stroke="var(--gk-tooltip-bg, Canvas)"
                strokeWidth={1.8}
                fill={d.color}
              />
            ))}
        </g>
      </svg>
      <div role="status" aria-atomic="true">
        {active >= 0 && (
          <Readout
            tracker={ref}
            x={horizontal ? (bar ? bar.x + bar.width : left) : at(active)}
            y={horizontal ? at(active) : (dots[0]?.y ?? (top + bottom) / 2)}
            width={width}
            height={height}
          >
            <strong>{options.labelForRow?.(active) ?? labels[active]}</strong>
            {shown.map((s) => {
              const v = s.values[active]
              return (
                <div key={s.id}>
                  <span style={{ color: s.colors?.[active] ?? s.color }} aria-hidden>
                    ●{' '}
                  </span>
                  {(options.series.length > 1 || s.label !== label) && `${s.label} `}
                  {finiteValue(v) ? formatValue(v, s) : '—'}
                </div>
              )
            })}
          </Readout>
        )}
      </div>
    </div>
  )
}

/** A single value axis with categorical bars and lines, or a sampled numeric profile. */
export function CartesianPlot(props: CartesianPlotProps) {
  const { series, onVisibilityChange, width, height, legend = series.length > 1 } = props
  const options = { ...props, height: height - (legend ? 34 : 0) }
  if (width < 80 || options.height < 80) return null
  const layout = cartesianLayout(options)
  return (
    <div data-graphkit="cartesian" style={{ width, height, fontFamily: FONT.family }}>
      <Interaction layout={layout} options={options}>
        <Axes layout={layout} options={options} />
        <Marks layout={layout} />
        {options.histogram?.markers?.map(({ value, label, dashed }, i) => {
          const x = layout.binScale?.(value)
          if (!finiteValue(x) || x < layout.left || x > layout.right) return null
          return (
            <g key={i} data-graphkit="histogram-marker" pointerEvents="none">
              <title>{label}</title>
              <path
                d={`M${x},${layout.top}V${layout.bottom}`}
                stroke="var(--gk-tooltip-fg, currentColor)"
                strokeWidth={dashed ? 1 : 2}
                strokeDasharray={dashed ? '3 3' : undefined}
              />
            </g>
          )
        })}
      </Interaction>
      {legend && (
        <div
          style={{
            display: 'flex',
            gap: 12,
            alignItems: 'center',
            height: 34,
            whiteSpace: 'nowrap',
            overflowX: 'auto',
            fontSize: 11,
          }}
        >
          {series.map((s) => {
            const content = (
              <>
                <span style={{ color: s.color }} aria-hidden>
                  {s.kind === 'bar' ? '■' : s.dashed ? '┄' : '━'}{' '}
                </span>
                {s.label}
              </>
            )
            return onVisibilityChange ? (
              <button
                key={s.id}
                type="button"
                aria-pressed={!s.hidden}
                disabled={!s.hidden && layout.shown.length === 1}
                style={{
                  minHeight: 30,
                  textDecoration: s.hidden ? 'line-through' : undefined,
                  color: 'inherit',
                  font: 'inherit',
                }}
                onClick={() => onVisibilityChange(s.id, !!s.hidden)}
              >
                {content}
              </button>
            ) : (
              <span key={s.id} hidden={s.hidden}>
                {content}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}
