import { scaleUtc, ticks } from 'd3'
import { textWidth } from '../fitLabel.js'
import { FONT } from '../theme.js'
import type { ChartAxis, AxisStyle } from './types.js'
import type { plotBounds } from './geometry.js'
export { Readout } from './Readout.js'

export const numberLabel = (n: number) => n.toLocaleString('en-CA', { maximumFractionDigits: 3 })
type Box = ReturnType<typeof plotBounds>
type Extent = readonly [number, number]
const inRange = (v: number, [lo, hi]: Extent) => v >= lo && v <= hi

export function axisValues(extent: Extent, axis: ChartAxis, count: number) {
  const [lo, hi] = extent
  if (axis.ticks) return axis.ticks.filter((v) => inRange(v, extent))
  if (axis.time) return scaleUtc().domain([lo, hi]).ticks(count).map(Number)
  return ticks(lo, hi, count)
}

export function Axes({
  box,
  xDomain,
  yDomain,
  rightDomain,
  x,
  y,
  rightY,
  xAxis = {},
  yAxis = {},
  rightAxis = {},
  style = {},
  verticalGrid = false,
}: {
  box: Box
  xDomain: Extent
  yDomain: Extent
  rightDomain?: Extent
  x: (v: number) => number
  y: (v: number) => number
  rightY?: (v: number) => number
  xAxis?: ChartAxis
  yAxis?: ChartAxis
  rightAxis?: ChartAxis
  style?: AxisStyle
  verticalGrid?: boolean
}) {
  const { left, top, width, height } = box
  const bottom = top + height,
    right = left + width
  const size = style.fontSize ?? 11
  // Larger type, as on a wall display, needs proportionally fewer ticks.
  const spread = Math.max(1, size / 11)
  let edge = left - 12
  let previous: string | undefined
  const vertical = (domain: Extent, axis: ChartAxis, map: (v: number) => number, secondary = false) => {
    const anchor = secondary ? right + 6 : left - 6
    return (
      <g data-graphkit={secondary ? 'right-axis' : 'y-axis'} fill={axis.color}>
        {axisValues(domain, axis, Math.max(2, Math.min(6, Math.floor(height / (32 * spread))))).map((v, i) => (
          <g key={i}>
            {!secondary && (
              <line
                x1={left}
                x2={right}
                y1={map(v)}
                y2={map(v)}
                stroke="currentColor"
                strokeOpacity={v === 0 ? 0.32 : 0.14}
              />
            )}
            <text
              data-axis-tick={secondary ? 'right' : 'left'}
              x={anchor}
              y={map(v)}
              dy="0.35em"
              textAnchor={secondary ? 'start' : 'end'}
            >
              {(axis.format ?? numberLabel)(v)}
            </text>
          </g>
        ))}
        {axis.label && (
          <text
            textAnchor="middle"
            transform={`translate(${secondary ? right + (axis.width ?? 65) - 10 : 11} ${top + height / 2}) rotate(-90)`}
          >
            {axis.label}
          </text>
        )}
      </g>
    )
  }
  return (
    <g fontSize={size} fontFamily={style.fontFamily ?? FONT.family} fill={style.stroke ?? 'currentColor'}>
      {vertical(yDomain, yAxis, y)}
      {rightY && rightDomain && vertical(rightDomain, rightAxis, rightY, true)}
      <g data-graphkit="x-axis" fill={xAxis.color}>
        {axisValues(xDomain, xAxis, Math.max(2, Math.min(12, Math.floor(width / (80 * spread))))).map((v, i) => {
          const label = (xAxis.format ?? numberLabel)(v)
          const w = textWidth(label, size)
          const pos = Math.max(left + w / 2 - 4, Math.min(right - w / 2 + 4, x(v)))
          if (label === previous || w > width + 8 || pos - w / 2 < edge + 7) return null
          previous = label
          edge = pos + w / 2
          return (
            <g key={i}>
              {verticalGrid && (
                <line x1={x(v)} x2={x(v)} y1={top} y2={bottom} stroke="currentColor" strokeOpacity={0.1} />
              )}
              <text data-axis-tick="x" textAnchor="middle" y={bottom + 5 + size} x={pos}>
                {label}
              </text>
            </g>
          )
        })}
        {xAxis.label && (
          <text x={left + width / 2} y={bottom + 14 + 2 * size} textAnchor="middle">
            {xAxis.label}
          </text>
        )}
      </g>
    </g>
  )
}
