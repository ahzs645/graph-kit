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
  onVisibilityChange?: (id: string, visible: boolean) => void
}

type Layout = ReturnType<typeof cartesianLayout>

function Axes({ layout, options }: { layout: Layout; options: CartesianOptions }) {
  const { left, right, top, bottom, ticks, angle, labelsAt, at, step } = layout
  const { horizontal, labels, xTitle, height } = options
  return (
    <g fill="currentColor" fontSize={11}>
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
      {horizontal
        ? labels.map((label, i) => {
            if (i % Math.ceil(13 / step)) return null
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
        : labelsAt.map(({ pos, text }, i) => (
            <text
              key={i}
              textAnchor={angle ? 'end' : 'middle'}
              transform={`translate(${pos},${bottom + 15}) rotate(${-angle})`}
            >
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
  const active = hover >= 0 && hover < labels.length ? hover : -1
  const selected = selectedIndex != null && selectedIndex >= 0 && selectedIndex < labels.length ? selectedIndex : -1
  function hit(e: MouseEvent<SVGSVGElement>) {
    const bounds = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - bounds.left) * width) / bounds.width
    const y = ((e.clientY - bounds.top) * height) / bounds.height
    if (!bounds.width || !bounds.height || x < (horizontal ? 0 : left) || x > right || y < top || y > bottom) return -1
    return nearest(horizontal ? y : x)
  }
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
          (onSelect ? ' Enter or Space selects the row.' : '')
        }
        onPointerMove={(e) => setHover(hit(e))}
        onPointerLeave={() => setHover(-1)}
        onBlur={() => setHover(-1)}
        onClick={(e) => {
          const row = hit(e)
          setHover(row)
          if (row >= 0) onSelect?.(row)
        }}
        onKeyDown={(e) => {
          if (!labels.length) return
          const row = active < 0 ? selected : active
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
              setHover(-1)
              break
            case 'Enter':
            case ' ':
              if (!onSelect || row < 0) return
              onSelect(row)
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
        {marker(active, false)}
      </svg>
      <div
        role="status"
        aria-atomic="true"
        style={{
          position: 'absolute',
          pointerEvents: 'none',
          top: horizontal && active >= 0 && at(active) < height / 2 ? undefined : 4,
          bottom: horizontal ? 4 : undefined,
          ...(!horizontal && active >= 0 && at(active) > width / 2 ? { left: 4 } : { right: 4 }),
          maxWidth: 'calc(100% - 8px)',
          maxHeight: height - 8,
          overflow: 'hidden',
        }}
      >
        {active >= 0 && (
          <div
            style={{
              background: 'var(--gk-tooltip-bg, Canvas)',
              color: 'var(--gk-tooltip-fg, CanvasText)',
              padding: '5px 8px',
              borderRadius: 6,
              border: '1px solid #8887',
              fontSize: 12,
              overflowWrap: 'anywhere',
            }}
          >
            <strong>{options.labelForRow?.(active) ?? labels[active]}</strong>
            {shown.map((s) => {
              const v = s.values[active]
              return (
                <div key={s.id}>
                  <span style={{ color: s.colors?.[active] ?? s.color }} aria-hidden>
                    ●{' '}
                  </span>
                  {s.label} {finiteValue(v) ? formatValue(v, s) : '—'}
                </div>
              )
            })}
          </div>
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
                style={{ textDecoration: s.hidden ? 'line-through' : undefined, color: 'inherit', font: 'inherit' }}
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
