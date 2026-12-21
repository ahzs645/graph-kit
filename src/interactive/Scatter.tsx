import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { drawPoints as defaultDraw } from '../react/LiveMarks.js'
import { plotBounds, type XYDomain, type PlotInsets } from './geometry.js'
import { Readout } from './axes.js'
import { scatterIndex, type ScatterPoint, type ScatterSeries } from './scatterIndex.js'

export interface ScatterProps<P extends ScatterPoint> {
  series: readonly ScatterSeries<P>[]
  domain: XYDomain
  width: number
  height: number
  dragging: boolean
  insets?: PlotInsets
  radius?: number
  opacity?: number
  hitRadius?: number
  renderTooltip?: (point: P, color: string) => ReactNode
  drawPoints?: typeof defaultDraw
}
export function ScatterLayer<P extends ScatterPoint>({
  series,
  domain,
  width,
  height,
  dragging,
  insets,
  radius = 2,
  opacity,
  hitRadius = 12,
  renderTooltip,
  drawPoints = defaultDraw,
}: ScatterProps<P>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = plotBounds(width, height, 16, insets)
  const [x0, x1, y0, y1] = domain
  const index = useMemo(
    () => scatterIndex(series, [x0, x1, y0, y1], box.width, box.height),
    [series, x0, x1, y0, y1, box.width, box.height],
  )
  const [hit, setHit] = useState<{ source: typeof index; item: NonNullable<ReturnType<typeof index.find>> } | null>(
    null,
  )
  const active = hit?.source === index && !dragging ? hit.item : null
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const context = el.getContext('2d')
    if (!context) return
    const owner = el.ownerDocument.defaultView
    const paint = () => {
      const ratio = owner?.devicePixelRatio || 1
      el.width = Math.max(1, Math.round(box.width * ratio))
      el.height = Math.max(1, Math.round(box.height * ratio))
      context.scale(el.width / box.width, el.height / box.height)
      const count = series.reduce((sum, s) => sum + s.points.length, 0)
      context.globalAlpha = opacity ?? (count <= 1 ? 0.9 : Math.min(0.9, Math.sqrt(2 / Math.log10(count))))
      for (const group of index.groups) {
        context.save()
        context.fillStyle = group.color
        drawPoints(context, group.points, radius)
        context.restore()
      }
    }
    paint()
    owner?.addEventListener('resize', paint)
    return () => owner?.removeEventListener('resize', paint)
  }, [index, series, box.width, box.height, radius, opacity, drawPoints])
  return (
    <div
      style={{ position: 'absolute', inset: 0 }}
      onPointerLeave={() => setHit(null)}
      onPointerDown={() => setHit(null)}
      onPointerMove={(e) => {
        if (dragging) return
        const rect = e.currentTarget.getBoundingClientRect()
        const point = index.find(
          ((e.clientX - rect.left) * width) / rect.width - box.left,
          ((e.clientY - rect.top) * height) / rect.height - box.top,
          hitRadius,
        )
        if (active !== point) setHit(point ? { source: index, item: point } : null)
      }}
    >
      <canvas
        ref={canvas}
        data-testid="scatter-points"
        data-graphkit="scatter-canvas"
        aria-hidden="true"
        style={{
          position: 'absolute',
          pointerEvents: 'none',
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
        }}
      />
      {active && (
        <>
          <span
            style={{
              position: 'absolute',
              pointerEvents: 'none',
              borderRadius: '50%',
              border: '2px solid ' + active.color,
              background: 'Canvas',
              width: 8,
              height: 8,
              left: box.left + active.x - 4,
              top: box.top + active.y - 4,
            }}
          />
          <Readout width={width} height={height} x={box.left + active.x}>
            {renderTooltip ? renderTooltip(active.point, active.color) : `${active.point.x}, ${active.point.y}`}
          </Readout>
        </>
      )}
    </div>
  )
}
