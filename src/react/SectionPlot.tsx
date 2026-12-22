import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import {
  layerParts,
  sectionFrame,
  zoneBox,
  type Frame,
  type Inset,
  type Layer,
  type Rule,
  type Span,
  type Zone,
} from '../section.js'
import { useHostWidth } from './ProfilePlot.js'

export function SectionLayers({ frame, layers }: { frame: Frame; layers: readonly Layer[] }) {
  return layers.map((layer, i) => (
    <g key={i} data-graphkit={`section-${layer.kind}`} data-layer={layer.name}>
      {layerParts(layer, frame).map((part, j) => (
        <path
          key={j}
          d={part.d}
          opacity={part.opacity}
          {...(part.paint === 'fill'
            ? { fill: part.color }
            : {
                fill: 'none',
                stroke: part.color,
                strokeWidth: part.width,
                strokeDasharray: part.dash,
                strokeLinejoin: 'round' as const,
                strokeLinecap: part.round ? ('round' as const) : undefined,
              })}
        />
      ))}
    </g>
  ))
}

/** Each stretch is at least two pixels wide, so a short one still shows. */
export function PatternZones({
  frame,
  spans,
  pattern,
  color,
  opacity = 0.4,
  title,
  ...data
}: {
  frame: Pick<Frame, 'x' | 'top' | 'bottom'>
  spans: readonly Span[]
  /** `hatch` for something missing, `dots` for something known less well. */
  pattern: 'hatch' | 'dots'
  color: string
  opacity?: number
  title?: (span: Span) => string
  [data: `data-${string}`]: string | boolean | undefined
}) {
  const id = `graphkit-${pattern}-${useId().replace(/:/g, '')}`
  if (!spans.length) return null
  const size = pattern === 'hatch' ? 6 : 5
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
          {pattern === 'hatch' ? (
            <path d="M-1,1 L1,-1 M0,6 L6,0 M5,7 L7,5" stroke={color} strokeWidth={1} opacity={opacity} />
          ) : (
            <circle cx={2.5} cy={2.5} r={0.7} fill={color} opacity={opacity} />
          )}
        </pattern>
      </defs>
      {spans.map((span) => (
        <rect
          key={span[0]}
          {...data}
          x={frame.x(span[0])}
          y={frame.top}
          width={Math.max(2, frame.x(span[1]) - frame.x(span[0]))}
          height={frame.bottom - frame.top}
          fill={`url(#${id})`}
        >
          {title && <title>{title(span)}</title>}
        </rect>
      ))}
    </g>
  )
}

export interface Tick {
  value: number
  label?: string
  anchor?: 'start' | 'middle' | 'end'
}
export interface AxisSpec {
  ticks?: readonly Tick[]
  /** Short marks between the labelled ones. */
  minor?: readonly number[]
  title?: string
  /** Lines across the plot at each tick. */
  grid?: boolean
  /** Short marks at each tick. */
  marks?: boolean
}
export interface AxisInk {
  text?: string
  grid?: string
  gridOpacity?: number
  gridDash?: string
  fontSize?: number
  /** A box round the plot. */
  outline?: boolean
}
export function SectionAxes({
  frame: f,
  x = {},
  y = {},
  ink = {},
}: {
  frame: Frame
  x?: AxisSpec
  y?: AxisSpec
  ink?: AxisInk
}) {
  const { text = 'currentColor', grid = 'currentColor', gridOpacity, gridDash, fontSize = 10, outline } = ink
  const rule = { stroke: grid, strokeOpacity: gridOpacity, strokeDasharray: gridDash }
  return (
    <g data-graphkit="section-axes" fontSize={fontSize} fill={text} pointerEvents="none">
      {x.ticks?.map(({ value, label, anchor = 'middle' }) => (
        <g key={`x${value}`}>
          {x.grid && <line x1={f.x(value)} x2={f.x(value)} y1={f.top} y2={f.bottom} {...rule} />}
          {x.marks && <line x1={f.x(value)} x2={f.x(value)} y1={f.bottom} y2={f.bottom + 5} stroke={text} />}
          {label !== undefined && (
            <text x={f.x(value)} y={f.bottom + (x.marks ? 15 : fontSize + 3)} textAnchor={anchor}>
              {label}
            </text>
          )}
        </g>
      ))}
      {x.minor?.map((value) => (
        <line
          key={`xm${value}`}
          x1={f.x(value)}
          x2={f.x(value)}
          y1={f.bottom}
          y2={f.bottom + 2.5}
          stroke={text}
          opacity={0.7}
        />
      ))}
      {y.ticks?.map(({ value, label }) => (
        <g key={`y${value}`}>
          {y.grid && <line x1={f.left} x2={f.right} y1={f.y(value)} y2={f.y(value)} {...rule} />}
          {y.marks && <line x1={f.left - 5} x2={f.left} y1={f.y(value)} y2={f.y(value)} stroke={text} />}
          {label !== undefined && (
            <text x={f.left - (y.marks ? 7 : 4)} y={f.y(value) + 3} textAnchor="end">
              {label}
            </text>
          )}
        </g>
      ))}
      {y.minor?.map((value) => (
        <line
          key={`ym${value}`}
          x1={f.left - 2.5}
          x2={f.left}
          y1={f.y(value)}
          y2={f.y(value)}
          stroke={text}
          opacity={0.7}
        />
      ))}
      {outline && (
        <rect
          x={f.left}
          y={f.top}
          width={f.right - f.left}
          height={f.bottom - f.top}
          fill="none"
          stroke={text}
          strokeOpacity={0.45}
        />
      )}
      {y.title && (
        <text
          x={9}
          y={(f.top + f.bottom) / 2}
          textAnchor="middle"
          transform={`rotate(-90 9 ${(f.top + f.bottom) / 2})`}
        >
          {y.title}
        </text>
      )}
      {x.title && (
        <text x={(f.left + f.right) / 2} y={f.height - 3} textAnchor="middle">
          {x.title}
        </text>
      )}
    </g>
  )
}

function Rules({ frame: f, rules, fontSize }: { frame: Frame; rules: readonly Rule[]; fontSize: number }) {
  return rules.map((r, i) => {
    const vertical = r.x !== undefined
    if (!vertical && r.y === undefined) return null
    const at = vertical ? f.x(r.x!) : f.y(r.y!)
    // Past two thirds of the way along, the label goes on the inner side.
    const late = vertical && at > f.left + (f.right - f.left) * 0.67
    // Above the plot where there is room, clear of the lines.
    const above = f.top >= fontSize + 2
    return (
      <g key={i} data-graphkit="section-rule" data-rule={r.id} pointerEvents="none">
        <line
          {...(vertical ? { x1: at, x2: at, y1: f.top, y2: f.bottom } : { x1: f.left, x2: f.right, y1: at, y2: at })}
          stroke={r.color ?? 'currentColor'}
          strokeWidth={r.size ?? 1}
          strokeOpacity={r.opacity}
          strokeDasharray={r.dash?.join(' ')}
        />
        {r.label && (
          <text
            x={vertical ? at + (above ? 0 : late ? -4 : 4) : f.right}
            y={vertical ? (above ? f.top - 3 : f.top + fontSize - 2) : at - 4}
            textAnchor={!vertical || late ? 'end' : 'start'}
            fontSize={fontSize}
            fill={r.color ?? 'currentColor'}
          >
            {r.label}
          </text>
        )}
      </g>
    )
  })
}

const FLAT: Inset = { top: 6, right: 4, bottom: 6, left: 4 }

export interface SectionPlotProps {
  /** Names the chart for assistive technology. */
  label: string
  layers: readonly Layer[]
  x: Span
  y: Span
  /** Pixels, or a share of the measured width. */
  height: number | ((width: number) => number)
  /** Measured from the page when omitted. */
  width?: number
  inset?: Partial<Inset>
  zones?: readonly Zone[]
  rules?: readonly Rule[]
  xAxis?: AxisSpec
  yAxis?: AxisSpec
  ink?: AxisInk
  /** Places the cursor stops at, in order. Without them the chart is a picture. */
  stops?: readonly number[]
  /** The reading at a stop, or the summary without one. */
  describe?: (stop: number | null) => string
  /** Dots on the lines at the cursor. */
  readings?: (stop: number) => readonly { y: number | null; color: string }[]
  /** Hide the line at the cursor when the layers show it themselves. */
  cursorRule?: boolean
  onCursor?: (stop: number | null) => void
  onSelect?: (stop: number) => void
  className?: string
  /** SVG over the layers. */
  children?: (frame: Frame, stop: number | null) => ReactNode
  /** HTML over the plot, such as a tooltip. The host is its positioned parent. */
  overlay?: (frame: Frame, stop: number | null) => ReactNode
  [data: `data-${string}`]: string | number | boolean | undefined
}

/** Several measured things along one section, with a cursor that reads them. */
export function SectionPlot({
  label,
  layers,
  x,
  y,
  height: tall,
  width: given,
  inset,
  zones = [],
  rules = [],
  xAxis,
  yAxis,
  ink,
  stops,
  describe,
  readings,
  cursorRule = true,
  onCursor,
  onSelect,
  className,
  children,
  overlay,
  ...data
}: SectionPlotProps) {
  const host = useRef<HTMLDivElement>(null)
  const width = useHostWidth(host, given)
  const height = typeof tall === 'function' ? Math.round(tall(width)) : tall
  const clip = `graphkit-section-${useId().replace(/:/g, '')}`
  const [cursor, setCursor] = useState<number | null>(null)
  const frame = sectionFrame({ width, height }, x, y, { ...FLAT, ...inset })
  const live = !!stops?.length
  const index = live && cursor !== null ? nearest(stops, cursor) : -1
  const stop = index < 0 ? null : stops![index]

  function show(value: number | null) {
    if (value === cursor) return
    setCursor(value)
    onCursor?.(value)
  }
  function at(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    if (!box.width) return null
    return stops![nearest(stops!, frame.invertX(((e.clientX - box.left) * width) / box.width))]
  }
  function key(e: KeyboardEvent) {
    let next: number
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = stops!.length - 1
    else if (e.key === 'ArrowRight') next = index + 1
    else if (e.key === 'ArrowLeft') next = index - 1
    else {
      if (onSelect && stop !== null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        onSelect(stop)
      }
      return
    }
    e.preventDefault()
    show(stops![Math.max(0, Math.min(stops!.length - 1, next))])
  }
  return (
    <div
      ref={host}
      data-graphkit="section"
      className={className}
      style={{ position: 'relative', width: given ?? '100%', minWidth: 0 }}
    >
      <svg
        {...data}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={label}
        style={{ display: 'block', maxWidth: '100%', outline: 'none', ...(live ? LIVE : {}) }}
        {...(live
          ? {
              role: 'slider',
              tabIndex: 0,
              'aria-valuemin': 0,
              'aria-valuemax': stops!.length - 1,
              'aria-valuenow': Math.max(0, index),
              'aria-valuetext': describe?.(stop),
              onKeyDown: key,
              onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
                if (e.pointerType !== 'touch' || e.buttons === 1) show(at(e))
              },
              onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
                if (e.button) return
                const value = at(e)
                show(value)
                if (value !== null) onSelect?.(value)
              },
              onPointerLeave: () => show(null),
              onPointerCancel: () => show(null),
              onBlur: () => show(null),
            }
          : { role: 'img' })}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={frame.left} y={0} width={frame.right - frame.left} height={frame.bottom} />
          </clipPath>
        </defs>
        <SectionAxes frame={frame} x={xAxis} y={yAxis} ink={ink} />
        <g clipPath={`url(#${clip})`}>
          {zones.map((zone, i) => (
            <rect
              key={i}
              data-graphkit="section-zone"
              {...zoneBox(zone, frame)}
              fill={zone.color}
              opacity={zone.opacity}
            />
          ))}
          <SectionLayers frame={frame} layers={layers} />
        </g>
        <Rules frame={frame} rules={rules} fontSize={ink?.fontSize ?? 10} />
        {stop !== null && (
          <g data-graphkit="section-cursor" pointerEvents="none">
            {cursorRule && (
              <line
                x1={frame.x(stop)}
                x2={frame.x(stop)}
                y1={frame.top}
                y2={frame.bottom}
                stroke="currentColor"
                strokeOpacity={0.4}
              />
            )}
            {readings?.(stop).map(({ y: value, color }, i) =>
              value === null || !Number.isFinite(value) ? null : (
                <circle key={i} cx={frame.x(stop)} cy={frame.y(value)} r={4} fill={color} stroke="white" strokeWidth={1.5} />
              ),
            )}
          </g>
        )}
        {children?.(frame, stop)}
      </svg>
      {overlay?.(frame, stop)}
    </div>
  )
}

const LIVE = { cursor: 'crosshair', touchAction: 'pan-y', userSelect: 'none' } as const

function nearest(stops: readonly number[], value: number) {
  let best = 0
  stops.forEach((stop, i) => {
    if (Math.abs(stop - value) < Math.abs(stops[best] - value)) best = i
  })
  return best
}
