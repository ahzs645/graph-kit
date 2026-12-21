import { quadtree } from 'd3'
import { projectDomain, type XYDomain } from './geometry.js'
export interface ScatterPoint {
  x: number
  y: number
}
export interface ScatterSeries<P extends ScatterPoint = ScatterPoint> {
  color: string
  points: readonly P[]
}
interface Hit<P> extends ScatterPoint {
  point: P
  color: string
}

/** Build one spatial index per viewport. Keep every original point, including coincident readings. */
export function scatterIndex<P extends ScatterPoint>(
  series: readonly ScatterSeries<P>[],
  domain: XYDomain,
  width: number,
  height: number,
) {
  const [xmin, xmax, ymin, ymax] = domain
  const project = projectDomain(domain, { left: 0, top: 0, width, height })
  const index = quadtree<Hit<P>>()
    .x((d) => d.x)
    .y((d) => d.y)
  const groups = series.map((item) => {
    const points: Hit<P>[] = []
    for (const p of item.points) {
      if (!(p.x >= xmin && p.x <= xmax && p.y >= ymin && p.y <= ymax)) continue
      points.push({ x: project.x(p.x), y: project.y(p.y), point: p, color: item.color })
    }
    index.addAll(points)
    return { color: item.color, points }
  })
  // Allocate the traversal list only for keyboard users. Pointer queries stay indexed.
  let order: Hit<P>[] | undefined
  function step(current: Hit<P> | null, direction: 1 | -1) {
    order ??= groups.flatMap((g) => g.points)
    const i = current ? order.indexOf(current) : direction > 0 ? -1 : order.length
    return order[Math.min(order.length - 1, Math.max(0, i + direction))]
  }
  return { groups, step, find: (x: number, y: number, radius: number) => index.find(x, y, radius) }
}
