import { memo, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { besidePoint, guessWidth } from '../labels.js'
import {
  layerParts,
  sectionFrame,
  wrapFrame,
  zoneBox,
  type Frame,
  type Inset,
  type Layer,
  type Note,
  type Rule,
  type Span,
  type Zone,
} from '../section.js'
import { useHostWidth, useMeasured } from './ProfilePlot.js'

/** Kept as they are while the frame and the layers are the same objects, so a cursor redraws no lines. */
export const SectionLayers = memo(function SectionLayers({
  frame,
  layers,
}: {
  frame: Frame
  layers: readonly Layer[]
}) {
  return layers.map((layer, i) => (
    <g key={i} data-graphkit={`section-${layer.kind}`} data-layer={layer.name}>
      {layer.title && <title>{layer.title}</title>}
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
})

/** Each stretch is at least two pixels wide, so a short one still shows. */
export function PatternZones({
  frame,
  spans,
  pattern,
  color,
  opacity = 0.4,
  weight = 1,
  title,
  ...data
}: {
  frame: Pick<Frame, 'x' | 'top' | 'bottom'>
  spans: readonly Span[]
  /** `hatch` for something missing, `dots` for something known less well. */
  pattern: 'hatch' | 'dots'
  color: string
  opacity?: number
  /** Width of the hatching, or a share of the dots' usual size. */
  weight?: number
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
            <path d="M-1,1 L1,-1 M0,6 L6,0 M5,7 L7,5" stroke={color} strokeWidth={weight} opacity={opacity} />
          ) : (
            <circle cx={2.5} cy={2.5} r={0.7 * weight} fill={color} opacity={opacity} />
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
  /** Bold, with a line in the text's colour: zero, or north. */
  strong?: boolean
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
  /** Behind the notes and round the cursor's dots, so they read over the lines. The page's own background. */
  halo?: string
}
export const SectionAxes = memo(function SectionAxes({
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
  const rule = (strong?: boolean) => ({
    stroke: strong ? text : grid,
    strokeOpacity: strong ? undefined : gridOpacity,
    strokeDasharray: strong ? undefined : gridDash,
  })
  const bold = (strong?: boolean) => (strong ? { fontWeight: 600, fill: 'currentColor' } : {})
  return (
    <g data-graphkit="section-axes" fontSize={fontSize} fill={text} pointerEvents="none">
      {x.ticks?.map(({ value, label, anchor = 'middle', strong }) => (
        <g key={`x${value}`}>
          {x.grid && <line x1={f.x(value)} x2={f.x(value)} y1={f.top} y2={f.bottom} {...rule(strong)} />}
          {x.marks && <line x1={f.x(value)} x2={f.x(value)} y1={f.bottom} y2={f.bottom + 5} stroke={text} />}
          {label !== undefined && (
            <text x={f.x(value)} y={f.bottom + (x.marks ? 15 : fontSize + 3)} textAnchor={anchor} {...bold(strong)}>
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
      {y.ticks?.map(({ value, label, strong }) => (
        <g key={`y${value}`}>
          {y.grid && <line x1={f.left} x2={f.right} y1={f.y(value)} y2={f.y(value)} {...rule(strong)} />}
          {y.marks && <line x1={f.left - 5} x2={f.left} y1={f.y(value)} y2={f.y(value)} stroke={text} />}
          {label !== undefined && (
            <text x={f.left - (y.marks ? 7 : 4)} y={f.y(value) + 3} textAnchor="end" {...bold(strong)}>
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
})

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

function Notes({
  frame: f,
  notes,
  fontSize,
  halo,
}: {
  frame: Frame
  notes: readonly Note[]
  fontSize: number
  halo?: string
}) {
  return notes.map((note, i) => {
    const at = f.x(note.x),
      y = f.y(note.y)
    const text = note.short && guessWidth(note.text, fontSize) > f.right - f.left ? note.short : note.text
    const { x, anchor } = besidePoint(at, guessWidth(text, fontSize), f)
    return (
      <g key={i} data-graphkit="section-note" data-note={note.id} fill={note.color ?? 'currentColor'} pointerEvents="none">
        {note.dot && <circle cx={at} cy={y} r={note.dot} />}
        <text
          x={x}
          // Above the point, or below it at the top edge.
          y={y - 6 < fontSize ? y + fontSize + 6 : y - 6}
          textAnchor={anchor}
          fontSize={fontSize}
          {...(halo ? { stroke: halo, strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' } : {})}
        >
          {text}
        </text>
      </g>
    )
  })
}

/** A cursor that reads anywhere along X, in steps from the keyboard. */
export interface Scan {
  /** The arrow keys' step, the step with Shift, and Page Up's and Page Down's. */
  step: number
  big?: number
  page?: number
  /** Where the keys start. The middle of the plot when omitted. */
  from?: number
}
type Placed<T> = T | ((frame: Frame) => T)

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
  /** Room for the axes. A function gets the measured width. */
  inset?: Partial<Inset> | ((width: number) => Partial<Inset>)
  zones?: readonly Zone[]
  rules?: readonly Rule[]
  notes?: readonly Note[]
  /** A function gets the frame, for ticks that follow the width. */
  xAxis?: Placed<AxisSpec>
  yAxis?: Placed<AxisSpec>
  ink?: AxisInk
  /** Places the cursor stops at, in order. Without them the chart is a picture. */
  stops?: readonly number[]
  /** Reads anywhere, not only at stops. */
  scan?: Scan
  /** X goes round after this much, such as 360 for a bearing. The cursor and `children` follow it. */
  wrap?: number
  /** Drags the view along by this much X. A tap or the keys then read, and the keys keep the reading in view. */
  onPan?: (by: number) => void
  /** The cursor, when the page holds it. Null for none. */
  cursor?: number | null
  /** The reading at a stop, or the summary without one. */
  describe?: (stop: number | null) => string
  /** Dots on the lines at the cursor. */
  readings?: (stop: number) => readonly { y: number | null; color: string }[]
  /** Hide the line at the cursor when the layers show it themselves. */
  cursorRule?: boolean
  onCursor?: (stop: number | null) => void
  onSelect?: (stop: number) => void
  className?: string
  /** The id of a longer explanation. */
  describedBy?: string
  /** SVG over the layers and cut off at the plot's edges. */
  within?: (frame: Frame, stop: number | null) => ReactNode
  /** SVG over everything. */
  children?: (frame: Frame, stop: number | null) => ReactNode
  /** What the reader sees at the cursor. It keeps to the side with room and says nothing to assistive technology,
   * which hears `describe`. */
  tip?: (stop: number) => ReactNode
  tipClassName?: string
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
  notes = [],
  xAxis,
  yAxis,
  ink,
  stops,
  scan,
  wrap,
  onPan,
  cursor: held,
  describe,
  readings,
  cursorRule = true,
  onCursor,
  onSelect,
  className,
  describedBy,
  within,
  children,
  tip,
  tipClassName,
  overlay,
  ...data
}: SectionPlotProps) {
  const host = useRef<HTMLDivElement>(null)
  const width = useHostWidth(host, given)
  const measured = useMeasured(given)
  const height = typeof tall === 'function' ? Math.round(tall(width)) : tall
  const clip = `graphkit-section-${useId().replace(/:/g, '')}`
  const [own, setOwn] = useState<number | null>(null)
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const cursor = held === undefined ? own : held
  const { top, right, bottom, left } = { ...FLAT, ...(typeof inset === 'function' ? inset(width) : inset) }
  const [x0, x1] = x,
    [y0, y1] = y
  // The same frame until a number in it changes, so what is drawn from it can be kept.
  const frame = useMemo(
    () => sectionFrame({ width, height }, [x0, x1], [y0, y1], { top, right, bottom, left }),
    [width, height, x0, x1, y0, y1, top, right, bottom, left],
  )
  const round = useMemo(() => (wrap ? wrapFrame(frame, wrap) : frame), [frame, wrap])
  const across = useMemo(() => (typeof xAxis === 'function' ? xAxis(frame) : xAxis), [xAxis, frame])
  const up = useMemo(() => (typeof yAxis === 'function' ? yAxis(frame) : yAxis), [yAxis, frame])
  const live = !!scan || !!stops?.length
  const index = !scan && live && cursor !== null ? nearest(stops!, cursor) : -1
  const stop = scan ? cursor : index < 0 ? null : stops![index]
  const at = stop === null ? null : round.x(stop)
  const shown = at !== null && at >= frame.left - 0.5 && at <= frame.right + 0.5

  function show(value: number | null) {
    if (value === cursor) return
    if (held === undefined) setOwn(value)
    onCursor?.(value)
  }
  /** Pointer pixels to chart pixels, should the page scale the drawing. */
  function local(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const scale = box.width ? width / box.width : 1
    return { x: (e.clientX - box.left) * scale, scale }
  }
  function under(e: PointerEvent<SVGSVGElement>) {
    const value = round.invertX(Math.min(frame.right, Math.max(frame.left, local(e).x)))
    return scan ? value : stops![nearest(stops!, value)]
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const from = drag.current
    if (from && onPan) {
      const by = e.clientX - from.x
      if (!from.moved && Math.abs(by) < 6) return
      from.moved = true
      from.x = e.clientX
      onPan((-by * local(e).scale * (x1 - x0)) / (frame.right - frame.left))
    } else if (e.pointerType !== 'touch' || e.buttons === 1 || from) show(under(e))
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button) return
    drag.current = { x: e.clientX, moved: false }
    if (onPan) return e.currentTarget.setPointerCapture(e.pointerId)
    const value = under(e)
    show(value)
    onSelect?.(value)
  }
  function lift(e: PointerEvent<SVGSVGElement>) {
    if (onPan && drag.current && !drag.current.moved) {
      const value = under(e)
      show(value)
      onSelect?.(value)
    }
    drag.current = null
  }
  function key(e: KeyboardEvent) {
    const next = e.key === 'Escape' && cursor !== null ? null : scan ? scanned(e, scan) : stepped(e.key)
    if (next === undefined) {
      if (onSelect && stop !== null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        onSelect(stop)
      }
      return
    }
    e.preventDefault()
    show(next)
    if (next === null || !onPan) return
    const px = round.x(next)
    if (px >= frame.left + 12 && px <= frame.right - 12) return
    const by = frame.invertX(px) - (x0 + x1) / 2
    if (by) onPan(by)
  }
  function stepped(name: string) {
    const last = stops!.length - 1
    const next =
      name === 'Home'
        ? 0
        : name === 'End'
          ? last
          : name === 'ArrowRight'
            ? index + 1
            : name === 'ArrowLeft'
              ? index - 1
              : undefined
    return next === undefined ? undefined : stops![Math.max(0, Math.min(last, next))]
  }
  function scanned({ key: name, shiftKey }: KeyboardEvent, { step, big = step, page = big, from = start }: Scan) {
    const here = cursor ?? from
    const by = shiftKey ? big : step
    const near = Math.round(here / step) * step
    const next =
      name === 'ArrowRight' || name === 'ArrowUp'
        ? near + by
        : name === 'ArrowLeft' || name === 'ArrowDown'
          ? near - by
          : name === 'PageUp'
            ? here + page
            : name === 'PageDown'
              ? here - page
              : name === 'Home'
                ? low
                : name === 'End'
                  ? wrap
                    ? wrap - step
                    : high
                  : undefined
    if (next === undefined) return undefined
    return wrap ? ((next % wrap) + wrap) % wrap : Math.max(low, Math.min(high, next))
  }
  const start = (x0 + x1) / 2
  const [low, high] = wrap ? [0, wrap] : [x0, x1]
  const fontSize = ink?.fontSize ?? 10
  const box = { position: 'relative', width: given ?? '100%', minWidth: 0 } as const
  if (!measured) return <div ref={host} className={className} style={box} />
  const bubble = shown && stop !== null ? tip?.(stop) : null
  return (
    <div
      ref={host}
      data-graphkit="section"
      className={className}
      style={box}
    >
      <svg
        {...data}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={label}
        aria-describedby={describedBy}
        style={{
          display: 'block',
          maxWidth: '100%',
          outline: 'none',
          ...(live ? { ...LIVE, cursor: onPan ? 'grab' : 'crosshair' } : {}),
        }}
        {...(live
          ? {
              role: 'slider',
              tabIndex: 0,
              ...(scan
                ? { 'aria-valuemin': low, 'aria-valuemax': high, 'aria-valuenow': Math.round(cursor ?? scan.from ?? start) }
                : { 'aria-valuemin': 0, 'aria-valuemax': stops!.length - 1, 'aria-valuenow': Math.max(0, index) }),
              'aria-valuetext': describe?.(stop),
              onKeyDown: key,
              onPointerMove: move,
              onPointerDown: down,
              onPointerUp: lift,
              onPointerLeave: (e: PointerEvent) => {
                // A finger lifts to look, so its reading stays until the reader goes elsewhere.
                if (e.pointerType === 'touch' || (onPan && drag.current)) return
                drag.current = null
                show(null)
              },
              onPointerCancel: () => {
                drag.current = null
                if (!onPan && held === undefined) show(null)
              },
              // A reading the page holds may be shown elsewhere too, such as on a map.
              onBlur: held === undefined ? () => show(null) : undefined,
            }
          : { role: 'img' })}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={frame.left} y={0} width={frame.right - frame.left} height={frame.bottom} />
          </clipPath>
        </defs>
        <SectionAxes frame={frame} x={across} y={up} ink={ink} />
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
          {within?.(round, stop)}
        </g>
        <Rules frame={frame} rules={rules} fontSize={fontSize} />
        <Notes frame={round} notes={notes} fontSize={fontSize} halo={ink?.halo} />
        {shown && stop !== null && (
          <g data-graphkit="section-cursor" pointerEvents="none">
            {cursorRule && (
              <line x1={at!} x2={at!} y1={frame.top} y2={frame.bottom} stroke="currentColor" strokeOpacity={0.4} />
            )}
            {readings?.(stop).map(({ y: value, color }, i) =>
              value === null || !Number.isFinite(value) ? null : (
                <circle key={i} cx={at!} cy={frame.y(value)} r={4} fill={color} stroke={ink?.halo ?? 'white'} strokeWidth={1.5} />
              ),
            )}
          </g>
        )}
        {children?.(round, stop)}
      </svg>
      {bubble && (
        <div
          data-graphkit="section-tip"
          aria-hidden
          className={tipClassName}
          style={{
            position: 'absolute',
            top: frame.top,
            pointerEvents: 'none',
            zIndex: 1,
            ...(at! > (frame.left + frame.right) / 2
              ? { right: width - at! + 8, maxWidth: at! - 8 }
              : { left: at! + 8, maxWidth: width - at! - 8 }),
          }}
        >
          {bubble}
        </div>
      )}
      {overlay?.(round, stop)}
    </div>
  )
}

const LIVE = { touchAction: 'pan-y', userSelect: 'none' } as const

function nearest(stops: readonly number[], value: number) {
  let best = 0
  stops.forEach((stop, i) => {
    if (Math.abs(stop - value) < Math.abs(stops[best] - value)) best = i
  })
  return best
}
