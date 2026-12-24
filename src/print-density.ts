/** Counts of points in hexagons or squares. */
import { scale, type Axis } from './print-axes.js'
import { place, type Box, type Pen } from './print-pen.js'
import type { Point } from './report-core.js'
import type { Density } from './report-xy.js'

export interface Cell {
  count: number
  /** Corners, as shares of the X and the Y axis. */
  corners: Point[]
}

/** Bin the points within the axes. `ratio` is height over width of the plot for which the bins are regular. */
export function densityCells(points: readonly Point[], { shape = 'hex', across = 40 }: Density, x: Axis, y: Axis, ratio: number): Cell[] {
  const sx = scale(x, 0, 1), sy = scale(y, 0, ratio)
  const wide = 1 / across, r = wide / Math.sqrt(3), up = r * 1.5
  const last = Math.max(0, Math.ceil(ratio / wide - 1e-9) - 1)
  const cells = new Map<string, { count: number; at: Point }>()
  for (const [a, b] of points) {
    const u = sx(a), v = sy(b)
    // A log axis has no place for zero, whose share is not a number.
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= ratio)) continue
    let i: number, j: number, at: Point
    if (shape === 'square') {
      i = Math.min(across - 1, Math.floor(u / wide))
      j = Math.min(last, Math.floor(v / wide))
      at = [i * wide, j * wide]
    } else {
      // The nearest centre is in the row above or below.
      const centre = (row: number): [number, number, Point] => {
        const shift = row % 2 ? 0.5 : 0, col = Math.round(u / wide - shift)
        return [col, row, [(col + shift) * wide, row * up]]
      }
      const low = centre(Math.floor(v / up)), high = centre(low[1] + 1)
      const far = ([, , [p, q]]: [number, number, Point]) => (p - u) ** 2 + (q - v) ** 2
      ;[i, j, at] = far(low) <= far(high) ? low : high
    }
    const key = i + ' ' + j, cell = cells.get(key)
    if (cell) cell.count++
    else cells.set(key, { count: 1, at })
  }
  const hexagon = [0, 1, 2, 3, 4, 5].map((k): Point => [r * Math.sin((k * Math.PI) / 3), r * Math.cos((k * Math.PI) / 3)])
  const shapeAt = ([p, q]: Point): Point[] => (shape === 'square' ? [[p, q], [p + wide, q], [p + wide, q + wide], [p, q + wide]] : hexagon.map(([a, b]): Point => [p + a, q + b]))
  return [...cells.values()].map(({ count, at }) => ({ count, corners: within(shapeAt(at).map(([p, q]): Point => [p, q / ratio])) }))
}

/** A convex shape cut to the unit square. */
function within(shape: Point[]): Point[] {
  for (const [axis, edge, way] of [[0, 0, 1], [0, 1, -1], [1, 0, 1], [1, 1, -1]] as const) {
    const inside = (p: Point) => (p[axis] - edge) * way >= -1e-12
    shape = shape.flatMap((p, i) => {
      const q = shape[(i + 1) % shape.length]
      if (inside(p) === inside(q)) return inside(p) ? [p] : []
      const t = (edge - p[axis]) / (q[axis] - p[axis])
      const cut: Point = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]
      return inside(p) ? [p, cut] : [cut]
    })
  }
  return shape
}

/** One path for each colour, with a hair of the same colour so that no seam shows between neighbours. */
export function drawCells(pen: Pen, cells: readonly Cell[], b: Box, color: (count: number) => string) {
  const paths = new Map<string, string[]>()
  for (const { count, corners } of cells) {
    if (corners.length < 3) continue
    const at = corners.map(([u, v]): Point => [b.left + u * (b.right - b.left), b.bottom - v * (b.bottom - b.top)])
    const ink = color(count)
    if (!paths.has(ink)) paths.set(ink, [])
    paths.get(ink)!.push('M' + at.map(([x, y]) => place(x) + ' ' + place(y)).join('L') + 'Z')
    pen.busy.push(...at)
  }
  for (const [ink, d] of paths) pen.parts.push(`<path d="${d.join('')}" fill="${ink}" stroke="${ink}" stroke-width="0.3" stroke-linejoin="round"/>`)
}
