import { useId, type CSSProperties } from 'react'
import { area, curveLinear, curveMonotoneX } from 'd3'
import { numericExtent } from '../interactive/geometry.js'
import { LiveLine } from './LiveMarks.js'

export interface SparklineProps {
  /** Evenly spaced readings, oldest first. Null is a gap. */
  values: readonly (number | null)[]
  /** Drawing size. The picture scales with its box; `stretch` lets it fill one of another shape. */
  width: number
  height: number
  color?: string
  strokeWidth?: number
  /** Shade the ground under the line: a colour, or true to fade the line's own. */
  fill?: string | boolean
  curve?: 'linear' | 'monotone'
  /** Mark the latest reading. */
  endPoint?: boolean
  stretch?: boolean
  /** Without a label the line is decoration beside a printed value and is hidden from screen readers. */
  label?: string
  className?: string
  style?: CSSProperties
}

/** The shape of a series beside its current value. It has no axes, so print the numbers that matter next to it. */
export function Sparkline({
  values,
  width,
  height,
  color = 'currentColor',
  strokeWidth = 1.5,
  fill,
  curve = 'linear',
  endPoint,
  stretch,
  label,
  className,
  style,
}: SparklineProps) {
  const id = 'gk' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const known = (v: number | null): v is number => v != null && Number.isFinite(v)
  if (values.filter(known).length < 2) return null
  const [lo, hi] = numericExtent(values)
  // Strokes and the end mark stay inside the picture.
  const pad = endPoint ? strokeWidth * 1.8 : strokeWidth / 2
  const points = values.map((v, i) => ({
    x: (i / (values.length - 1)) * (width - (endPoint ? pad : 0)),
    y: known(v) ? pad + ((hi - v) / (hi - lo)) * (height - pad * 2) : null,
  }))
  const end = points[points.findLastIndex((p) => p.y != null)]
  return (
    <svg
      data-graphkit="sparkline"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio={stretch ? 'none' : undefined}
      className={className}
      style={{ display: 'block', ...style }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {fill && (
        <>
          {fill === true && (
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          )}
          <path
            data-graphkit="gradient"
            fill={fill === true ? `url(#${id})` : fill}
            d={
              area<(typeof points)[number]>()
                .defined((p) => p.y != null)
                .x((p) => p.x)
                .y0(height)
                .y1((p) => p.y!)
                .curve(curve === 'monotone' ? curveMonotoneX : curveLinear)(points) ?? undefined
            }
          />
        </>
      )}
      <LiveLine points={points} type={curve} stroke={color} strokeWidth={strokeWidth} />
      {endPoint && <circle data-graphkit="end-point" cx={end.x} cy={end.y!} r={strokeWidth * 1.7} fill={color} />}
    </svg>
  )
}
