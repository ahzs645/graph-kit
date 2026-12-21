import { area } from 'd3'
import { useMemo, useId, useState, type ReactNode } from 'react'
import { LiveLine } from '../react/LiveMarks.js'
import { Axes, numberLabel, Readout } from './axes.js'
import { nearestLinePoint } from './lineHover.js'
import { plotBounds, projectDomain, type XYDomain, type XYSelection, type PlotInsets } from './geometry.js'
import type { ChartAxis, AxisStyle, LineBandPoint, LineBandSeries } from './types.js'
import { valid } from './timelineLayout.js'

export type XYFrameProps = {
  width: number
  height: number
  domain: XYDomain
  drag?: XYSelection | null
  insets: PlotInsets
  xAxis?: ChartAxis
  yAxis?: ChartAxis
  axisStyle?: AxisStyle
  identityLine?: boolean
}
export function XYFrame({
  width,
  height,
  domain,
  drag,
  insets,
  xAxis,
  yAxis,
  axisStyle,
  identityLine,
  children,
}: XYFrameProps & { children?: ReactNode }) {
  const id = 'frame' + useId().replace(/:/g, '')
  const box = plotBounds(width, height, 0, insets)
  const { x, y } = projectDomain(domain, box)
  const [xmin, xmax, ymin, ymax] = domain
  const a = Math.max(xmin, ymin),
    b = Math.min(xmax, ymax)
  return (
    <svg data-graphkit="xy" style={{ display: 'block' }} width={width} height={height}>
      <defs>
        <clipPath id={id}>
          <rect x={box.left} y={box.top} width={box.width} height={box.height} />
        </clipPath>
      </defs>
      <Axes
        box={box}
        verticalGrid
        xDomain={[xmin, xmax]}
        yDomain={[ymin, ymax]}
        x={x}
        y={y}
        xAxis={xAxis}
        yAxis={yAxis}
        style={axisStyle}
      />
      <g clipPath={`url(#${id})`}>
        {identityLine && b > a && (
          <line
            data-graphkit="identity"
            x1={x(a)}
            y1={y(a)}
            x2={x(b)}
            y2={y(b)}
            stroke="currentColor"
            strokeOpacity={0.5}
            strokeDasharray="4 4"
          />
        )}
        {children}
        {drag && (
          <rect
            data-gk-overlay=""
            x={Math.min(x(drag[0]), x(drag[2]))}
            y={Math.min(y(drag[1]), y(drag[3]))}
            width={Math.abs(x(drag[0]) - x(drag[2]))}
            height={Math.abs(y(drag[1]) - y(drag[3]))}
            fill="currentColor"
            opacity={0.15}
          />
        )}
      </g>
    </svg>
  )
}

export function ribbon(points: readonly LineBandPoint[], x: (v: number) => number, y: (v: number) => number) {
  return area<LineBandPoint>()
    .defined((p) => valid(p.x) && valid(p.y) && valid(p.range?.[0]) && valid(p.range?.[1]))
    .x((p) => x(p.x))
    .y0((p) => y(p.range![0]))
    .y1((p) => y(p.range![1]))(points)
}

/** Preserve the caller's typed point in the readout. Neither hover nor zoom resamples a series. */
export function LineBands<P extends LineBandPoint>({
  series,
  highlightOnHover,
  renderTooltip,
  ...frame
}: XYFrameProps & {
  series: readonly LineBandSeries<P>[]
  highlightOnHover?: boolean
  renderTooltip?: (point: P, series: LineBandSeries<P>) => ReactNode
}) {
  const { width, height, domain, insets, drag, xAxis, yAxis } = frame
  const [hover, setHover] = useState<{
    point: P
    item: LineBandSeries<P>
    source: typeof series
    domain: XYDomain
  } | null>(null)
  const active = !drag && hover?.source === series && hover.domain === domain ? hover : null
  const highlight = highlightOnHover ? active : null
  const { left, top, bottom, right } = insets
  const { x, y } = useMemo(
    () => projectDomain(domain, plotBounds(width, height, 0, { left, top, bottom, right })),
    [domain, width, height, left, top, bottom, right],
  )
  const projected = useMemo(
    () =>
      series.map((item) => ({
        item,
        band: ribbon(item.points, x, y),
        points: item.points.map((p) => ({ x: x(p.x), y: valid(p.y) ? y(p.y) : null })),
      })),
    [series, x, y],
  )
  return (
    <div
      style={{ position: 'relative', width, height }}
      onPointerMove={(e) => {
        if (drag) return
        const rect = e.currentTarget.getBoundingClientRect()
        const result = nearestLinePoint(
          series,
          domain,
          width,
          height,
          insets,
          ((e.clientX - rect.left) * width) / rect.width,
          ((e.clientY - rect.top) * height) / rect.height,
          highlightOnHover ? 12 : Infinity,
        )
        if (result?.point !== active?.point || result?.series !== active?.item)
          setHover(result ? { point: result.point, item: result.series, source: series, domain } : null)
      }}
      onPointerLeave={() => setHover(null)}
    >
      <XYFrame {...frame}>
        {projected.map(({ item, band, points }) => (
          <g key={item.id} data-series={item.id}>
            {band && (
              <path
                data-graphkit="ribbon"
                d={band}
                stroke="none"
                fill={item.color}
                fillOpacity={(item.bandOpacity ?? 0.2) * (highlight && highlight.item !== item ? 0.25 : 1)}
              />
            )}
            <LiveLine
              points={points}
              stroke={item.color}
              strokeOpacity={highlight ? (highlight.item === item ? 1 : 0.15) : (item.strokeOpacity ?? 1)}
              strokeWidth={(item.strokeWidth ?? 2) + (highlight?.item === item ? 1.5 : 0)}
            />
            {points.map((p, i) =>
              p.y != null && points[i - 1]?.y == null && points[i + 1]?.y == null ? (
                <circle key={i} cx={p.x} cy={p.y} r={2} fill={item.color} />
              ) : null,
            )}
          </g>
        ))}
        {active && (
          <circle data-gk-overlay="" cx={x(active.point.x)} cy={y(active.point.y!)} r={3} fill={active.item.color} />
        )}
      </XYFrame>
      {active && (
        <Readout x={x(active.point.x)} width={width} height={height}>
          {renderTooltip ? (
            renderTooltip(active.point, active.item)
          ) : (
            <>
              <b>{active.item.label}</b>
              <div>
                {(xAxis?.format ?? numberLabel)(active.point.x)} · {(yAxis?.format ?? numberLabel)(active.point.y!)}
              </div>
            </>
          )}
        </Readout>
      )}
    </div>
  )
}
