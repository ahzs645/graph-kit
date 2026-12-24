import { envelope } from './preview.js'
import { usePointerAnchor, localPointer } from './Readout.js'
import { area, curveMonotoneX, curveLinear, curveStepAfter, scaleLinear } from 'd3'
import { useId, useMemo, useState, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { LiveBar, LiveLine } from '../react/LiveMarks.js'
import { Axes, numberLabel, Readout } from './axes.js'
import { Navigator } from './Navigator.js'
import { plotBounds, selectedRange, stepWindow, type NumericRange, type PlotInsets } from './geometry.js'
import { timelineLayout, valid, type TimelineOptions } from './timelineLayout.js'
import { textWidth } from '../fitLabel.js'
import type { ChartAxis, ChartBand, ChartMarker, SeriesStyle, AxisStyle, TimelineRow } from './types.js'

export interface TimelineProps extends TimelineOptions {
  width: number
  height: number
  label: string
  xAxis?: ChartAxis
  yAxis?: ChartAxis
  rightAxis?: ChartAxis
  axisStyle?: AxisStyle
  bands?: readonly ChartBand[]
  markers?: readonly ChartMarker[]
  /** Room around the plot in CSS pixels. Sides left out follow the type size and the axis widths. */
  insets?: Partial<PlotInsets>
  /** False draws a picture for a display nobody touches: no tab stop, pointer handling or readout. */
  interactive?: boolean
  /** Source row under the cursor, for several charts that read together. Null hides it; omit for local state. */
  cursor?: number | null
  onCursor?: (index: number | null) => void
  /** False when the host prints the reading itself. */
  readout?: boolean
  showPoints?: boolean
  verticalGrid?: boolean
  activePoints?: boolean
  missingLabel?: string
  formatValue?: (v: number, series: SeriesStyle) => string
  formatTooltipX?: (v: number) => string
  formatNavigatorX?: (v: number) => string
  onRange?: (value: NumericRange) => void
  renderTooltip?: (row: TimelineRow, index: number) => ReactNode
}

/** Controlled time window, or a plain numeric plot when onRange is omitted. */
export function Timeline(props: TimelineProps) {
  const {
    width,
    height,
    series,
    rows,
    range,
    xDomain,
    yDomain,
    rightDomain,
    references,
    onRange,
    xAxis,
    yAxis,
    rightAxis,
    showPoints,
    label,
    axisStyle,
    insets,
    markers,
    interactive = true,
    onCursor,
  } = props
  const size = axisStyle?.fontSize ?? 11
  const labelSize = Math.max(10, size * 0.9)
  const id = 'gk' + useId().replace(/:/g, '')
  const [localHover, setLocalHover] = useState(-1)
  const hover = props.cursor === undefined ? localHover : (props.cursor ?? -1)
  const setHover = (i: number) => {
    setLocalHover(i)
    if (i !== hover) onCursor?.(i < 0 ? null : i)
  }
  const { track, ref } = usePointerAnchor()
  const [pin, setPin] = useState<{ rows: typeof rows; i: number } | null>(null)
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const start = useRef<number | null>(null)
  const model = useMemo(
    () => (rows.length ? timelineLayout({ series, rows, range, xDomain, yDomain, rightDomain, references }) : null),
    [series, rows, range, xDomain, yDomain, rightDomain, references],
  )
  const box = useMemo(
    () =>
      plotBounds(width, height, 0, {
        left: yAxis?.width ?? (yAxis?.label ? 72 : 60),
        right: model?.right ? (rightAxis?.width ?? 64) : 12,
        top: Math.max(12, size * 0.6),
        bottom: (xAxis?.label ? 2 * size + 26 : size + 16) + (onRange ? 34 : 0),
        ...insets,
      }),
    [width, height, xAxis, yAxis, rightAxis, model, onRange, size, insets],
  )
  const { left, top } = box
  const bottom = top + box.height
  const x = useMemo(
    () =>
      scaleLinear()
        .domain(model?.xDomain ?? [0, 1])
        .range([left, left + box.width]),
    [model, box, left],
  )
  const y = useMemo(
    () =>
      scaleLinear()
        .domain(model?.left ?? [0, 1])
        .range([bottom, top]),
    [model, bottom, top],
  )
  const rightY = useMemo(
    () => (model?.right ? scaleLinear().domain(model.right).range([bottom, top]) : undefined),
    [model, bottom, top],
  )
  const marks = useMemo(
    () =>
      model &&
      series.map((item, k) => {
        const scale = item.axis === 'right' && rightY ? rightY : y
        const points =
          item.kind === 'bar'
            ? []
            : (item.sparse ? model.visible.filter((row) => valid(row[item.id])) : model.visible).map((row) => {
                const v = row[item.id]
                return { x: x(row.x), y: valid(v) ? scale(v) : null }
              })
        if (item.kind === 'bar' && model.slots) {
          const slot = model.bars.indexOf(item)
          return (
            <g key={item.id} data-series={item.id}>
              {model.slots.map(({ left: a, right: b }, i) => {
                const v = model.visible[i][item.id]
                const step = (x(b) - x(a)) / model.bars.length
                const gap = step > 5 ? 1 : 0
                const rect = { x: x(a) + slot * step + gap / 2, width: Math.max(1, step - gap) }
                if (!valid(v) && item.sparse) return null
                if (!valid(v))
                  return (
                    <rect
                      {...rect}
                      key={i}
                      y={top}
                      height={box.height}
                      fill={`url(#${id}-gap)`}
                      data-graphkit="missing"
                    />
                  )
                return (
                  <LiveBar
                    key={i}
                    {...rect}
                    y={scale(0)}
                    height={scale(v) - scale(0)}
                    fill={item.colorFor?.(v, model.visible[i]) ?? item.color}
                  />
                )
              })}
            </g>
          )
        }
        return (
          <g key={item.id} data-series={item.id} opacity={item.opacity}>
            {item.gradient && (
              <>
                <defs>
                  <linearGradient id={id + '-fill' + k} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor={item.color} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={item.color} stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <path
                  data-graphkit="gradient"
                  fill={`url(#${id}-fill${k})`}
                  d={
                    area<(typeof points)[number]>()
                      .defined((p) => p.y != null)
                      .x((p) => p.x)
                      .y0(bottom)
                      .y1((p) => p.y!)
                      .curve(
                        item.curve === 'monotone'
                          ? curveMonotoneX
                          : item.curve === 'step'
                            ? curveStepAfter
                            : curveLinear,
                      )(points) ?? undefined
                  }
                />
              </>
            )}
            {!item.pointsOnly && (
              <LiveLine
                points={!item.curve || item.curve === 'linear' ? envelope(points, box.width) : points}
                type={item.curve === 'step' ? 'stepAfter' : item.curve}
                stroke={item.color}
                strokeWidth={item.strokeWidth ?? 1.8}
              />
            )}
            {points.map((p, i) =>
              p.y != null &&
              (showPoints ||
                item.pointsOnly ||
                item.radius ||
                (points[i - 1]?.y == null && points[i + 1]?.y == null)) ? (
                <circle
                  key={i}
                  data-graphkit="sample"
                  cx={p.x}
                  cy={p.y}
                  r={item.radius ?? (item.pointsOnly ? 1.6 : 3)}
                  fill={item.color}
                />
              ) : null,
            )}
          </g>
        )
      }),
    [model, series, box.height, showPoints, top, bottom, x, y, rightY, id],
  )
  if (!model || box.width <= 1 || box.height <= 1) return null
  const { xs, first, last } = model
  const pinned = pin?.rows === rows && pin.i >= first && pin.i <= last ? pin.i : -1
  const active = pinned >= 0 ? pinned : hover >= first && hover <= last ? hover : -1
  const position = (i: number) => {
    const s = model.slots?.[i - first]
    return x(s ? (s.left + s.right) / 2 : xs[i])
  }
  const dots =
    active < 0
      ? []
      : series.flatMap((item) => {
          const v = rows[active][item.id]
          if (item.kind === 'bar' || !valid(v)) return []
          const cy = (item.axis === 'right' && rightY ? rightY : y)(v)
          return cy < top || cy > bottom
            ? []
            : [{ id: item.id, cy, color: item.colorFor?.(v, rows[active]) ?? item.color }]
        })
  function hit(e: PointerEvent<SVGSVGElement>) {
    const { x: px, y: py } = localPointer(e, width, height - (onRange ? 32 : 0))
    track({ x: px, y: py })
    if (start.current == null && (px < left - 4 || px > left + box.width + 4 || py < top - 4 || py > bottom + 4))
      return -1
    return model!.nearest(x.invert(px))
  }
  function cancel() {
    setPin(null)
    track()
    start.current = null
    setDrag(null)
    setHover(-1)
  }
  const formatX = props.formatTooltipX ?? xAxis?.format ?? numberLabel
  return (
    <div data-graphkit="timeline" style={{ width, height, position: 'relative' }}>
      <svg
        width={width}
        height={height - (onRange ? 32 : 0)}
        role="img"
        aria-label={label}
        aria-description={
          !interactive
            ? undefined
            : 'Arrows inspect values. Tap or press Enter to pin. Escape dismisses.' +
              (onRange ? ' Plus and minus zoom. Page Up and Page Down pan. Zero resets.' : '')
        }
        style={{ display: 'block', touchAction: onRange ? 'pan-y' : undefined, userSelect: 'none' }}
        {...(interactive && {
          tabIndex: 0,
          onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
            if (e.button !== 0 || !e.isPrimary) return
            const i = hit(e)
            if (i < 0) {
              cancel()
              return
            }
            setHover(i)
            if (onRange) {
              start.current = i
              e.currentTarget.setPointerCapture(e.pointerId)
            } else setPin(pinned === i ? null : { i, rows })
          },
          onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
            if (pinned >= 0 && start.current == null) return
            const i = hit(e)
            setHover(i)
            if (start.current != null && i !== start.current) {
              setPin(null)
              setDrag([start.current, i])
            } else if (drag) setDrag(null)
          },
          onPointerLeave: () => {
            if (start.current == null) setHover(-1)
          },
          onPointerUp: (e: PointerEvent<SVGSVGElement>) => {
            const a = start.current
            if (a == null) return
            const b = hit(e)
            start.current = null
            setDrag(null)
            if (a === b) setPin(pinned === b ? null : { i: b, rows })
            if (a !== b) {
              setPin(null)
              setHover(-1)
              onRange?.(selectedRange(xs, a, b))
            }
          },
          onPointerCancel: cancel,
          onBlur: cancel,
          onDoubleClick: () => {
            cancel()
            onRange?.(null)
          },
          onKeyDown: (e: KeyboardEvent<SVGSVGElement>) => {
            if (
              onRange &&
              ['+', '=', '-', '0', 'PageUp', 'PageDown'].includes(e.key) &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              e.preventDefault()
              e.stopPropagation()
              cancel()
              onRange(stepWindow(xs, first, last, e.key, active))
              return
            }
            if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
              track()
              setPin(null)
            }
            switch (e.key) {
              case 'Enter':
              case ' ':
                if (active < 0) return
                setPin(pinned === active ? null : { i: active, rows })
                break
              case 'ArrowRight':
                setHover(active < 0 ? first : Math.min(last, active + 1))
                break
              case 'ArrowLeft':
                setHover(active < 0 ? last : Math.max(first, active - 1))
                break
              case 'Home':
                setHover(first)
                break
              case 'End':
                setHover(last)
                break
              case 'Escape':
                if (active < 0 && !drag) return
                cancel()
                break
              default:
                return
            }
            e.preventDefault()
            e.stopPropagation()
          },
        })}
      >
        <defs>
          <clipPath id={id}>
            <rect x={left} y={top} width={box.width} height={box.height} />
          </clipPath>
          <pattern id={id + '-gap'} width={6} height={6} patternUnits="userSpaceOnUse">
            <path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="currentColor" strokeOpacity={0.35} />
          </pattern>
        </defs>
        <Axes
          box={box}
          xDomain={model.xDomain}
          yDomain={model.left}
          rightDomain={model.right}
          x={x}
          y={y}
          rightY={rightY}
          xAxis={xAxis}
          yAxis={yAxis}
          rightAxis={rightAxis}
          style={axisStyle}
          verticalGrid={props.verticalGrid ?? !model.bars.length}
        />
        <g clipPath={`url(#${id})`}>
          {props.bands?.map((b) => {
            const from = b.from == null ? bottom : y(b.from),
              to = b.to == null ? top : y(b.to)
            return (
              <g key={b.id}>
                <rect
                  data-graphkit="band"
                  x={left}
                  width={box.width}
                  y={to}
                  height={Math.max(0, from - to)}
                  fill={b.color}
                  opacity={b.opacity ?? 0.14}
                />
                {b.label && (
                  <text
                    x={left + box.width - 3}
                    y={(from + to) / 2}
                    textAnchor="end"
                    fill="currentColor"
                    fontSize={labelSize}
                  >
                    {b.label}
                  </text>
                )}
              </g>
            )
          })}
          {references?.map((ref) => (
            <g key={ref.id} data-graphkit="reference">
              <line
                x1={left}
                x2={left + box.width}
                y1={y(ref.value)}
                y2={y(ref.value)}
                stroke={ref.color ?? 'currentColor'}
                strokeDasharray={ref.dashed === false ? undefined : '5 4'}
                strokeWidth={1.25}
              />
              {ref.label && ref.value >= model.left[0] && ref.value <= model.left[1] && (
                <text
                  x={left + 4}
                  y={y(ref.value) + (y(ref.value) < top + labelSize + 4 ? labelSize + 2 : -4)}
                  fill={ref.color ?? 'currentColor'}
                  fontSize={labelSize}
                >
                  {ref.label}
                </text>
              )}
            </g>
          ))}
          {markers
            ?.filter((m) => m.x >= model.xDomain[0] && m.x <= model.xDomain[1])
            .map((m) => {
              const at = x(m.x)
              const flip = at + 6 + textWidth(m.label ?? '', size * 0.9) > left + box.width
              return (
                <g key={m.id} data-graphkit="marker">
                  <line
                    x1={at}
                    x2={at}
                    y1={top}
                    y2={bottom}
                    stroke={m.color ?? 'currentColor'}
                    strokeDasharray={m.dashed === false ? undefined : '5 4'}
                    strokeWidth={1.25}
                  />
                  {m.label && (
                    <text
                      x={at + (flip ? -4 : 4)}
                      y={top + size * 0.9}
                      textAnchor={flip ? 'end' : undefined}
                      fill={m.color ?? 'currentColor'}
                      fontSize={size * 0.9}
                    >
                      {m.label}
                    </text>
                  )}
                </g>
              )
            })}
          {marks}
          {drag && (
            <rect
              data-gk-overlay=""
              x={Math.min(...drag.map(position))}
              width={Math.abs(position(drag[1]) - position(drag[0]))}
              y={top}
              height={box.height}
              fill="currentColor"
              opacity={0.13}
            />
          )}
          {active >= 0 &&
            !drag &&
            props.activePoints !== false &&
            dots.map((d) => (
              <circle
                key={d.id}
                data-gk-overlay=""
                data-graphkit="active-point"
                pointerEvents="none"
                cx={position(active)}
                cy={d.cy}
                r={4}
                fill={d.color}
                stroke="var(--gk-tooltip-bg, Canvas)"
                strokeWidth={1.8}
              />
            ))}
          {active >= 0 && !drag && (
            <line
              data-gk-overlay=""
              pointerEvents="none"
              x1={position(active)}
              x2={position(active)}
              y1={top}
              y2={bottom}
              stroke="currentColor"
              strokeOpacity={0.5}
            />
          )}
        </g>
        {/* Outside the clip: the last reading often sits on the plot's edge. */}
        {series.map((item) => {
          if (!item.endPoint || item.kind === 'bar') return null
          const row = model.visible.findLast((r) => valid(r[item.id]))
          const scale = item.axis === 'right' && rightY ? rightY : y
          return (
            row && (
              <circle
                key={item.id}
                data-graphkit="end-point"
                cx={x(row.x)}
                cy={scale(row[item.id] as number)}
                r={(item.strokeWidth ?? 1.8) * 1.5}
                fill={item.color}
                opacity={item.opacity}
                pointerEvents="none"
              />
            )
          )
        })}
      </svg>
      {onRange && (
        <div style={{ marginLeft: left }}>
          <Navigator
            width={box.width}
            first={first}
            last={last}
            xs={xs}
            series={series}
            rows={rows}
            showPoints={showPoints}
            format={props.formatNavigatorX ?? xAxis?.format}
            onRange={onRange}
          />
        </div>
      )}
      <div aria-live="polite">
        {active >= 0 && !drag && props.readout !== false && (
          <Readout
            tracker={ref}
            x={position(active)}
            y={dots[0]?.cy ?? (top + bottom) / 2}
            width={width}
            height={height - (onRange ? 32 : 0)}
          >
            {props.renderTooltip ? (
              props.renderTooltip(rows[active], active)
            ) : (
              <>
                <strong>{formatX(xs[active])}</strong>
                {series.map((item) => {
                  const v = rows[active][item.id]
                  return (
                    <div key={item.id}>
                      <span
                        aria-hidden
                        style={{ color: valid(v) ? (item.colorFor?.(v, rows[active]) ?? item.color) : item.color }}
                      >
                        ●{' '}
                      </span>
                      {item.label}{' '}
                      {valid(v) ? (props.formatValue ?? numberLabel)(v, item) : (props.missingLabel ?? 'Missing')}
                    </div>
                  )
                })}
              </>
            )}
          </Readout>
        )}
      </div>
    </div>
  )
}
