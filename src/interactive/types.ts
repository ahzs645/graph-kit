import type { ReactNode } from 'react'
import type { XYDomain } from './geometry.js'

export interface ChartSeries {
  id: string
  label: string
  color: string
}
/** Host-supplied wide rows, sorted by x. Null is a gap, never zero or an interpolated observation. */
export interface TimelineRow {
  x: number
  [key: string]: number | null
}
export interface LineBandPoint {
  x: number
  y: number | null
  range?: readonly [number, number]
}
export interface LineBandSeries<P extends LineBandPoint = LineBandPoint> extends ChartSeries {
  points: readonly P[]
  strokeWidth?: number
  strokeOpacity?: number
  bandOpacity?: number
}
export interface ChartAxis {
  /** Use calendar-aligned UTC ticks. The host supplies the local date formatter. */
  time?: boolean
  /** Y-axis width, including room for tick labels. XY interactions use this same dimension. */
  width?: number
  label?: string
  format?: (value: number) => string
  ticks?: readonly number[]
  /** Ink for this axis alone, such as the colour of the one series it measures. */
  color?: string
}
export interface XYChartProps {
  height: number
  extent: XYDomain
  label: string
  xAxis?: ChartAxis
  yAxis?: ChartAxis
  /** Omitted for local zoom; explicit null/domain for a host-controlled viewport. */
  zoom?: XYDomain | null
  onZoom?: (domain: XYDomain | null) => void
  empty?: ReactNode
}

/** A horizontal line at a published threshold, such as an objective or a standard. */
export interface ChartReference {
  id: string
  value: number
  label: string
  color?: string
  /** Dashed by default; `false` draws a solid line. */
  dashed?: boolean
  /**
   * Widen an automatic Y scale to keep the line in view. Off by default: a threshold far above the
   * readings would flatten them, so the line is drawn only where the scale already reaches it.
   */
  extendScale?: boolean
}
/** A vertical line at one X, such as the current time in a forecast. */
export interface ChartMarker {
  id: string
  x: number
  label?: string
  color?: string
  /** Dashed by default; `false` draws a solid line. */
  dashed?: boolean
}
/**
 * A horizontal band behind the plot for a published class (an index category, a management level).
 * `from` and `to` are data values; an open end runs to the edge of the plot.
 */
export interface ChartBand {
  id: string
  from: number | null
  to: number | null
  color: string
  label?: string
  opacity?: number
}

export interface AxisStyle {
  stroke?: string
  fontSize?: number
  fontFamily?: string
}
export interface SeriesStyle extends ChartSeries {
  axis?: 'left' | 'right'
  kind?: 'line' | 'bar'
  /** The row tells, for example, a forecast from an observation. */
  colorFor?: (value: number, row: TimelineRow) => string
  strokeWidth?: number
  /** Fade a line that is context for another. */
  opacity?: number
  /** Samples alone, for directions and other readings where a joining line means nothing. */
  pointsOnly?: boolean
  gradient?: boolean
  /** `step` holds each reading until the next one. */
  curve?: 'linear' | 'monotone' | 'step'
  /** Join samples across rows that belong to other series, when each has its own timestamps. */
  sparse?: boolean
  /** Mark the latest sample. */
  endPoint?: boolean
  radius?: number
}
