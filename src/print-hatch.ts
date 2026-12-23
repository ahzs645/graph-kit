/** Hatching as plain line segments, cut to the shape they fill. SVG patterns and clip paths need ids, which clash when
 * figures are joined in one file, and Word and many PDF tools drop them. Lines survive every route. */
import { check, type Point } from './report-core.js'

export const hatches = ['diagonal', 'back-diagonal', 'cross', 'horizontal', 'vertical', 'grid'] as const
export type Hatch = (typeof hatches)[number]
export function readHatch(value: unknown): Hatch {
  check(hatches.includes(value as Hatch), 'hatching is ' + hatches.join(', '))
  return value as Hatch
}

/** Directions of the lines, in degrees from the X axis. */
const angles: Record<Hatch, number[]> = { diagonal: [-45], 'back-diagonal': [45], cross: [-45, 45], horizontal: [0], vertical: [90], grid: [0, 90] }
const place = (n: number) => String(Math.round(n * 100) / 100)

/** Path data of lines `gap` apart within a closed shape, which may be concave. The lines keep one phase over the whole
 * page, so that neighbouring bars look alike. */
export function hatchPath(shape: readonly Point[], hatch: Hatch, gap: number): string {
  const out: string[] = []
  for (const angle of angles[hatch]) {
    const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
    // Turned so that the lines are level: u runs along them and v across.
    const turned = shape.map(([x, y]): Point => [x * cos + y * sin, y * cos - x * sin])
    // For each level line, where the edges of the shape cross it. Going edge by edge keeps long outlines quick.
    const cuts = new Map<number, number[]>()
    turned.forEach(([u, v], i) => {
      const [p, q] = turned[(i + 1) % turned.length]
      if (v === q) return
      // Half open, so that a corner on a line counts once.
      const first = Math.ceil(Math.min(v, q) / gap - 0.5), last = Math.ceil(Math.max(v, q) / gap - 0.5) - 1
      for (let k = first; k <= last; k++) {
        const at = u + ((((k + 0.5) * gap) - v) / (q - v)) * (p - u)
        if (cuts.has(k)) cuts.get(k)!.push(at)
        else cuts.set(k, [at])
      }
    })
    for (const [k, ends] of [...cuts].sort(([a], [b]) => a - b)) {
      ends.sort((a, b) => a - b)
      const v = (k + 0.5) * gap
      for (let i = 0; i + 1 < ends.length; i += 2) {
        if (ends[i + 1] - ends[i] < 0.05) continue
        const at = (u: number) => place(u * cos - v * sin) + ' ' + place(u * sin + v * cos)
        out.push(`M${at(ends[i])}L${at(ends[i + 1])}`)
      }
    }
  }
  return out.join('')
}
