/** Shares from 0 to 1 on spokes round a centre. The report draws the same shape. No React or DOM. */
import { guessWidth } from './labels.js'

export interface RadarSpoke {
  /** Where the spoke ends, at a share of 1. */
  x: number
  y: number
  /** Null where the name has no room. The cursor still reads that spoke. */
  label: { x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string } | null
}
export interface RadarLayout {
  size: number
  height: number
  cx: number
  cy: number
  radius: number
  spokes: RadarSpoke[]
  /** The point of a share on a spoke. */
  at: (spoke: number, share: number) => [x: number, y: number]
  /** The spoke a point lies nearest. */
  nearest: (x: number, y: number) => number
}

/** The rings as large as the names round them allow. The first spoke points up and the rest follow clockwise. */
export function radarLayout(
  names: readonly string[],
  {
    width,
    maxRadius = 130,
    fontSize = 10,
    measure = guessWidth,
  }: { width: number; maxRadius?: number; fontSize?: number; measure?: (text: string, fontSize: number) => number },
): RadarLayout {
  const count = names.length,
    gap = 8,
    cx = width / 2
  const turn = (i: number) => (i * 2 * Math.PI) / count
  const side = (i: number) => {
    const s = Math.sin(turn(i))
    return Math.abs(s) < 0.1 ? 0 : s
  }
  const smallest = Math.min(maxRadius, Math.max(24, width * 0.26))
  let radius = Math.min(maxRadius, width / 2 - gap)
  names.forEach((name, i) => {
    const s = Math.abs(side(i))
    if (s) radius = Math.min(radius, (width / 2 - measure(name, fontSize) - 2) / s - gap)
  })
  radius = Math.max(smallest, radius)
  const cy = radius + gap + fontSize + 2
  const at = (i: number, share: number): [number, number] => [
    cx + radius * share * Math.sin(turn(i)),
    cy - radius * share * Math.cos(turn(i)),
  ]
  const taken: { left: number; right: number; y: number }[] = []
  const spokes = names.map((name, i): RadarSpoke => {
    const [x, y] = at(i, 1)
    const s = side(i)
    const anchor = s === 0 ? 'middle' : s > 0 ? 'start' : 'end'
    const lx = cx + (radius + gap) * Math.sin(turn(i)),
      ly = cy - (radius + gap) * Math.cos(turn(i)) + fontSize * (0.35 - 0.35 * Math.cos(turn(i)))
    const room = s === 0 ? width : s > 0 ? width - lx : lx
    let text = name
    while (text.length > 2 && measure(text === name ? text : text + '…', fontSize) > room) text = text.slice(0, -1).trimEnd()
    if (text !== name) text += '…'
    const wide = measure(text, fontSize)
    const left = anchor === 'start' ? lx : anchor === 'end' ? lx - wide : lx - wide / 2
    const clear = taken.every((t) => Math.abs(t.y - ly) >= fontSize + 1 || left > t.right + 3 || left + wide < t.left - 3)
    if (!clear) return { x, y, label: null }
    taken.push({ left, right: left + wide, y: ly })
    return { x, y, label: { x: lx, y: ly, anchor, text } }
  })
  return {
    size: width,
    height: Math.ceil(cy + radius + gap + fontSize + 4),
    cx,
    cy,
    radius,
    spokes,
    at,
    nearest: (x, y) => {
      const angle = Math.atan2(x - cx, cy - y)
      return ((Math.round((angle * count) / (2 * Math.PI)) % count) + count) % count
    },
  }
}

/** A series' outline, and its shape where every share is known. A missing share leaves a gap, never a zero. */
export function radarPath(values: readonly (number | null)[], at: RadarLayout['at']) {
  const points = values.map((v, i) => (v === null || !Number.isFinite(v) ? null : at(i, Math.max(0, Math.min(1, v)))))
  const say = ([x, y]: [number, number]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`
  const whole = points.every((p) => p !== null)
  if (whole) return { d: `M${points.map((p) => say(p!)).join('L')}Z`, whole, points }
  const d = points
    .map((p, i) => {
      const next = points[(i + 1) % points.length]
      return p && next ? `M${say(p)}L${say(next)}` : ''
    })
    .join('')
  return { d, whole, points }
}
