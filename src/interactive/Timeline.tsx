import { area, curveMonotoneX, curveLinear, scaleLinear } from 'd3'
import { useId, useMemo, useState, useRef, type PointerEvent, type ReactNode } from 'react'
import { LiveBar, LiveLine } from '../react/LiveMarks.js'
import { Axes, numberLabel, Readout } from './axes.js'
import { Navigator } from './Navigator.js'
import { plotBounds, selectedRange, type NumericRange } from './geometry.js'
import { timelineLayout, valid, type TimelineOptions } from './timelineLayout.js'
import type { ChartAxis, ChartBand, SeriesStyle, AxisStyle, TimelineRow } from './types.js'

export interface TimelineProps extends TimelineOptions {
  width: number
  height: number
  label: string
  xAxis?: ChartAxis
  yAxis?: ChartAxis
  rightAxis?: ChartAxis
  axisStyle?: AxisStyle
  bands?: readonly ChartBand[]
  showPoints?: boolean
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
  } = props
  const id = 'gk' + useId().replace(/:/g, '')
  const [hover, setHover] = useState(-1)
  const [drag, setDrag] = useState<[number, number] | null>(null)
  const start = useRef<number | null>(null)
  const model = useMemo(
    () => (rows.length ? timelineLayout({ series, rows, range, yDomain, rightDomain, references }) : null),
    [series, rows, range, yDomain, rightDomain, references],
  )
  const box = useMemo(
    () =>
      plotBounds(width, height, 0, {
        left: yAxis?.width ?? (yAxis?.label ? 72 : 60),
        right: model?.right ? (rightAxis?.width ?? 64) : 12,
        top: 12,
        bottom: (xAxis?.label ? 48 : 27) + (onRange ? 34 : 0),
      }),
    [width, height, xAxis, yAxis, rightAxis, model, onRange],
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
        const points = model.visible.map((row) => {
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
                const rect = { x: x(a) + slot * step + gap / 2, width: step - gap }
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
                    fill={item.colorFor?.(v) ?? item.color}
                  />
                )
              })}
            </g>
          )
        }
        return (
          <g key={item.id} data-series={item.id}>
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
                      .curve(item.curve === 'monotone' ? curveMonotoneX : curveLinear)(points) ?? undefined
                  }
                />
              </>
            )}
            <LiveLine points={points} type={item.curve} stroke={item.color} strokeWidth={item.strokeWidth ?? 1.8} />
            {points.map((p, i) =>
              p.y != null && (showPoints || item.radius || (points[i - 1]?.y == null && points[i + 1]?.y == null)) ? (
                <circle key={i} data-graphkit="sample" cx={p.x} cy={p.y} r={item.radius ?? 3} fill={item.color} />
              ) : null,
            )}
          </g>
        )
      }),
    [model, series, box.height, showPoints, top, bottom, x, y, rightY, id],
  )
  if (!model || box.width <= 1 || box.height <= 1) return null
  const { xs, first, last } = model
  const active = hover >= first && hover <= last ? hover : -1
  const position = (i: number) => {
    const s = model.slots?.[i - first]
    return x(s ? (s.left + s.right) / 2 : xs[i])
  }
  function hit(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) * width) / rect.width,
      py = ((e.clientY - rect.top) * (height - (onRange ? 32 : 0))) / rect.height
    if (start.current == null && (px < left - 4 || px > left + box.width + 4 || py < top - 4 || py > bottom + 4))
      return -1
    return model!.nearest(x.invert(px))
  }
  function cancel() {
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
        tabIndex={0}
        style={{ display: 'block', touchAction: onRange ? 'pan-y' : undefined, userSelect: 'none' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const i = hit(e)
          if (i < 0) return
          setHover(i)
          if (onRange) {
            start.current = i
            e.currentTarget.setPointerCapture(e.pointerId)
          }
        }}
        onPointerMove={(e) => {
          const i = hit(e)
          setHover(i)
          if (start.current != null) setDrag([start.current, i])
        }}
        onPointerLeave={() => {
          if (start.current == null) setHover(-1)
        }}
        onPointerUp={(e) => {
          const a = start.current
          if (a == null) return
          const b = hit(e)
          start.current = null
          setDrag(null)
          if (a !== b) {
            setHover(-1)
            onRange?.(selectedRange(xs, a, b))
          }
        }}
        onPointerCancel={cancel}
        onBlur={cancel}
        onDoubleClick={() => onRange?.(null)}
        onKeyDown={(e) => {
          switch (e.key) {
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
        }}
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
                  <text x={left + box.width - 3} y={(from + to) / 2} textAnchor="end" fill="currentColor" fontSize={10}>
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
                  y={y(ref.value) + (y(ref.value) < top + 14 ? 12 : -4)}
                  fill={ref.color ?? 'currentColor'}
                  fontSize={10}
                >
                  {ref.label}
                </text>
              )}
            </g>
          ))}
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
        {active >= 0 && !drag && (
          <Readout x={position(active)} width={width} height={height}>
            {props.renderTooltip ? (
              props.renderTooltip(rows[active], active)
            ) : (
              <>
                <strong>{formatX(xs[active])}</strong>
                {series.map((item) => {
                  const v = rows[active][item.id]
                  return (
                    <div key={item.id}>
                      <span aria-hidden style={{ color: valid(v) ? (item.colorFor?.(v) ?? item.color) : item.color }}>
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
