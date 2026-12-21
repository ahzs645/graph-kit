import { arc, curveLinear, curveMonotoneX, curveStepAfter, curveStepBefore, curveStep, line } from 'd3'
import type { Ref, SVGProps } from 'react'

/** Geometry is in the host's projected coordinates. Keep its clip, brush, hover
 * targets and accessible names. Never spread arbitrary source rows onto SVG. */
type Sample = { x: number | null; y: number | null }
type XY = { x: number; y: number }
const valid = (p: Sample): p is XY => Number.isFinite(p.x) && Number.isFinite(p.y)
const curves = {
  linear: curveLinear,
  monotone: curveMonotoneX,
  monotoneX: curveMonotoneX,
  step: curveStep,
  stepAfter: curveStepAfter,
  stepBefore: curveStepBefore,
}

export function linePath(points: readonly Sample[], type: keyof typeof curves = 'linear', connectNulls = false) {
  return line<Sample>()
    .defined(valid)
    .x((p) => p.x!)
    .y((p) => p.y!)
    .curve(curves[type] ?? curveLinear)(connectNulls ? points.filter(valid) : points)
}

type Paint = Pick<
  SVGProps<SVGPathElement>,
  | 'stroke'
  | 'strokeWidth'
  | 'strokeOpacity'
  | 'strokeDasharray'
  | 'opacity'
  | 'className'
  | 'clipPath'
  | 'fill'
  | 'fillOpacity'
  | 'cursor'
>
type TraceProps = Paint & {
  points?: readonly Sample[]
  type?: keyof typeof curves
  connectNulls?: boolean
  pathRef?: Ref<SVGPathElement>
}

export function LiveLine({
  points = [],
  type,
  connectNulls,
  pathRef,
  stroke,
  strokeWidth,
  strokeDasharray,
  strokeOpacity,
  opacity,
  clipPath,
  className,
}: TraceProps) {
  const d = linePath(points, type, connectNulls)
  if (!d) return null
  return (
    <path
      data-graphkit="line"
      ref={pathRef}
      d={d}
      className={className}
      clipPath={clipPath}
      fill="none"
      stroke={stroke ?? 'currentColor'}
      strokeWidth={strokeWidth ?? 2}
      strokeOpacity={strokeOpacity}
      strokeDasharray={strokeDasharray}
      opacity={opacity}
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  )
}

type Corners = number | readonly [number, number, number, number]
/** A horizontal negative bar has a negative width. Use signed coordinates
 * throughout so the rounding always follows the value end of the bar. */
export function barPath(x: number, y: number, width: number, height: number, radius: Corners = 0) {
  if (![x, y, width, height].every(Number.isFinite) || !width || !height) return null
  const limit = Math.min(Math.abs(width), Math.abs(height)) / 2
  const [a, b, c, d] = (typeof radius === 'number' ? [radius, radius, radius, radius] : radius).map((r) =>
    Number.isFinite(r) ? Math.min(limit, Math.max(0, r)) : 0,
  )
  const dx = Math.sign(width),
    dy = Math.sign(height),
    right = x + width,
    bottom = y + height
  if (!a && !b && !c && !d) return `M${x},${y}h${width}v${height}h${-width}Z`
  return `M${x + a * dx},${y}H${right - b * dx}Q${right},${y} ${right},${y + b * dy}V${bottom - c * dy}Q${right},${bottom} ${right - c * dx},${bottom}H${x + d * dx}Q${x},${bottom} ${x},${bottom - d * dy}V${y + a * dy}Q${x},${y} ${x + a * dx},${y}Z`
}

type BarProps = Paint & { x?: number; y?: number; width?: number; height?: number; radius?: Corners }
export function LiveBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  radius,
  fill,
  fillOpacity,
  opacity,
  stroke,
  strokeWidth,
  clipPath,
  className,
  cursor,
}: BarProps) {
  const d = barPath(x, y, width, height, radius)
  if (!d) return null
  return (
    <path
      data-graphkit="bar"
      d={d}
      className={className}
      fill={fill}
      fillOpacity={fillOpacity}
      opacity={opacity}
      stroke={stroke}
      strokeWidth={strokeWidth}
      clipPath={clipPath}
      cursor={cursor}
    />
  )
}

export function LivePoint({
  cx,
  cy,
  size = 64,
  fill,
  stroke,
  strokeWidth,
  fillOpacity,
  opacity,
  className,
  clipPath,
}: Paint & { cx?: number; cy?: number; size?: number }) {
  if (cx == null || cy == null || !Number.isFinite(cx + cy + size) || size <= 0) return null
  return (
    <circle
      data-graphkit="scatter"
      cx={cx}
      cy={cy}
      r={Math.sqrt(size / Math.PI)}
      className={className}
      clipPath={clipPath}
      fill={fill}
      fillOpacity={fillOpacity}
      opacity={opacity}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  )
}

/** Individual fills retain the density of overlapping observations. */
export function drawPoint(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  if (!(radius > 0) || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius)) return
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fill()
}

export function drawPoints(ctx: CanvasRenderingContext2D, points: readonly XY[], radius: number) {
  if (!(radius > 0) || !Number.isFinite(radius)) return
  for (const point of points) {
    drawPoint(ctx, point.x, point.y, radius)
  }
}

export type MeasureProps = {
  value: number | null | undefined
  min: number
  max: number
  vertical?: boolean
  color?: string
  opacity?: number
  className?: string
  title?: string
}
export function measureSpan({ value, min, max }: Pick<MeasureProps, 'value' | 'min' | 'max'>) {
  if (value == null || ![min, max, value].every(Number.isFinite) || max <= min) return { start: 0, length: 0 }
  const at = (n: number) => ((Math.min(max, Math.max(min, n)) - min) / (max - min)) * 100
  const zero = at(0),
    end = at(value)
  return { start: Math.min(zero, end), length: Math.abs(end - zero) }
}

export function Measure({ value, min, max, vertical, color, opacity, className, title }: MeasureProps) {
  const { start, length } = measureSpan({ value, min, max })
  const position = vertical
    ? { bottom: start + '%', height: length + '%' }
    : { marginInlineStart: start + '%', width: length + '%' }
  return (
    <span
      data-graphkit="measure"
      data-count={value ?? undefined}
      className={className}
      title={title}
      style={{ ...position, backgroundColor: color, opacity }}
    />
  )
}

export function Rect(props: SVGProps<SVGRectElement>) {
  return <rect {...props} data-graphkit="cell" />
}
export function Point(props: SVGProps<SVGCircleElement>) {
  return <circle {...props} data-graphkit="point" />
}
export const liveAxis = { fontSize: 11, fontFamily: 'inherit', tickLine: false, axisLine: false }
export const liveMarks = { line: <LiveLine />, bar: <LiveBar />, axis: liveAxis, drawPoints, Measure, Rect, Point }

/** Preserve the input index even when a missing value or zero has no wedge.
 * Hosts own their accessible legend, selection state and centre annotation. */
export function ringSlices(values: readonly (number | null)[], innerRatio = 0.72) {
  const weights = values.map((v) => (v !== null && Number.isFinite(v) && v > 0 ? v : 0))
  const total = weights.reduce((a, b) => a + b, 0)
  const sector = arc()
    .innerRadius(Math.max(0, Math.min(1, innerRatio)) * 100)
    .outerRadius(100)
  let sum = 0
  const slices = weights.flatMap((weight, index) => {
    if (!weight || !Number.isFinite(total)) return []
    const startAngle = 2 * Math.PI * (sum / total)
    sum += weight
    const endAngle = 2 * Math.PI * (sum / total)
    const d = sector({ startAngle, endAngle, innerRadius: 0, outerRadius: 100 })
    return d ? [{ index, d }] : []
  })
  return { slices, total }
}
