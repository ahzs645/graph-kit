/** Ground, lines, bands, stems and returns on one pair of axes. The same layers draw the page, a canvas
 * and the saved figure, so the three cannot drift apart. No React, DOM or D3. */
import type { AxisLabel } from './report-xy.js'
import type { Guide, Panels, Trace } from './analysis.js'

export type Span = readonly [number, number]
export interface LayerPoint {
  x: number
  /** Null leaves a gap. */
  y: number | null
  /** The other end of an area or a stem. Omit it to reach the foot of the plot. */
  to?: number | null
  /** Dots only. */
  color?: string
  size?: number
}
export interface Layer {
  /** `trees` are stems with a crown at the top. */
  kind: 'line' | 'area' | 'stems' | 'dots' | 'trees'
  points: readonly LayerPoint[]
  color: string
  opacity?: number
  /** Stroke width of a line or stem, or the radius of a dot. */
  size?: number
  dash?: readonly number[]
  /** Names it in the saved figure. A layer without a name stays on the page. Layers sharing a name are one series. */
  name?: string
  /** What the span between `y` and `to` is, for the figure's key. */
  span?: string
  /** The colour on paper, where the page is dark. A six-digit hex value. */
  print?: string
  /** Shown when the reader points at it. */
  title?: string
}
/** A few words beside a point. The chart picks the side with room. */
export interface Note {
  id?: string
  x: number
  y: number
  text: string
  /** Fewer words, for a chart too narrow for the rest. */
  short?: string
  color?: string
  /** Radius of a dot at the point. */
  dot?: number
}
/** A straight line across the plot at one X or one Y. */
export interface Rule {
  /** Marks the element, for tests and styles. */
  id?: string
  x?: number
  y?: number
  label?: string
  color?: string
  size?: number
  opacity?: number
  dash?: readonly number[]
  print?: string
}
/** A shaded range of X, of Y, or of both. */
export interface Zone {
  x?: Span
  y?: Span
  color: string
  opacity?: number
}
export interface Inset {
  top: number
  right: number
  bottom: number
  left: number
}
export interface Frame {
  width: number
  height: number
  /** Edges of the plot. */
  left: number
  right: number
  top: number
  bottom: number
  x: (value: number) => number
  y: (value: number) => number
  invertX: (at: number) => number
  invertY: (at: number) => number
}

export function sectionFrame(size: { width: number; height: number }, x: Span, y: Span, inset: Inset): Frame {
  const { width, height } = size
  const { left, top } = inset
  const right = Math.max(left + 1, width - inset.right),
    bottom = Math.max(top + 1, height - inset.bottom)
  const across = Math.max(1e-3, x[1] - x[0]) / (right - left),
    up = Math.max(1e-3, y[1] - y[0]) / (bottom - top)
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    x: (value) => left + (value - x[0]) / across,
    y: (value) => bottom - (value - y[0]) / up,
    invertX: (at) => x[0] + (at - left) * across,
    invertY: (at) => y[0] + (bottom - at) * up,
  }
}

/** A frame whose X goes round, such as a compass bearing. A value takes its copy nearest the middle of the
 * plot, and a pixel reads back within one turn from zero. Layers keep the plain frame and run past its edges. */
export function wrapFrame(frame: Frame, period: number): Frame {
  const turn = (value: number) => ((value % period) + period) % period
  const middle = (frame.invertX(frame.left) + frame.invertX(frame.right)) / 2
  return {
    ...frame,
    x: (value) => frame.x(middle + turn(value - middle + period / 2) - period / 2),
    invertX: (at) => turn(frame.invertX(at)),
  }
}

/** Round values between two ends, about `count` of them. */
export function roundTicks(low: number, high: number, count: number): number[] {
  const rough = (high - low) / Math.max(1, count)
  if (!(rough > 0) || !Number.isFinite(rough)) return []
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((times) => times * unit).find((each) => each >= rough) ?? 10 * unit
  const ticks: number[] = []
  for (let i = Math.ceil(low / step); i * step <= high + step * 1e-9; i++) ticks.push(Number((i * step).toFixed(6)))
  return ticks
}
/** Round values for one side of a frame, at least `gap` pixels apart, so a wider chart shows more. */
export function frameTicks(frame: Frame, side: 'x' | 'y', gap = side === 'x' ? 64 : 34): number[] {
  return side === 'x'
    ? roundTicks(frame.invertX(frame.left), frame.invertX(frame.right), (frame.right - frame.left) / gap)
    : roundTicks(frame.invertY(frame.bottom), frame.invertY(frame.top), (frame.bottom - frame.top) / gap)
}

const known = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)
const n = (value: number) => +value.toFixed(2)

/** The lowest and highest value of every layer. Null when nothing is known. */
export function layerExtent(layers: readonly Layer[]): Span | null {
  let low = Infinity,
    high = -Infinity
  for (const { points } of layers)
    for (const { y, to } of points)
      for (const value of [y, to])
        if (known(value)) {
          low = Math.min(low, value)
          high = Math.max(high, value)
        }
  return low <= high ? [low, high] : null
}

/** A line's value at X, straight between its points. Null past its ends and across a gap. Points run in order. */
export function valueAt(points: readonly LayerPoint[], x: number): number | null {
  let low = 0,
    high = points.length - 1
  if (high < 0 || x < points[0].x || x > points[high].x) return null
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if (points[mid].x <= x) low = mid
    else high = mid
  }
  const a = points[low],
    b = points[high]
  if (x === a.x) return known(a.y) ? a.y : null
  if (x === b.x) return known(b.y) ? b.y : null
  return known(a.y) && known(b.y) ? a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) : null
}

type Drawn = { x: number; y: number; to: number }
/** Unbroken stretches in screen units. A gap in either edge of an area breaks it. */
function stretches({ kind, points }: Layer, frame: Frame) {
  const out: Drawn[][] = [[]]
  for (const p of points) {
    const open = !Number.isFinite(p.x) || !known(p.y) || (kind === 'area' && p.to !== undefined && !known(p.to))
    if (open) out.push([])
    else
      out[out.length - 1].push({
        x: frame.x(p.x),
        y: frame.y(p.y as number),
        to: known(p.to) ? frame.y(p.to) : frame.bottom,
      })
  }
  return out.filter((run) => run.length > (kind === 'line' || kind === 'area' ? 1 : 0))
}

/** Offsets and radii of a drawn crown, below the measured top. */
const CROWN = [
  { x: 0, y: 0, r: 3, opacity: 0.95 },
  { x: -2.5, y: 5, r: 3.4, opacity: 0.6 },
  { x: 2.5, y: 7, r: 3.4, opacity: 0.6 },
] as const

export interface Part {
  d: string
  paint: 'fill' | 'stroke'
  color: string
  width: number
  opacity?: number
  dash?: string
  /** Round ends turn a point into a dot. */
  round?: boolean
}
/** The SVG paths of one layer. Dots of one colour share a path, so a scan of thousands is a few elements. */
export function layerParts(layer: Layer, frame: Frame): Part[] {
  const { kind, color, opacity, size, dash } = layer
  const runs = stretches(layer, frame)
  if (!runs.length) return []
  const stroke = (d: string, width: number): Part => ({
    d,
    paint: 'stroke',
    color,
    width,
    opacity,
    ...(dash ? { dash: dash.join(' ') } : {}),
  })
  if (kind === 'line')
    return [stroke(runs.map((r) => r.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join('')).join(''), size ?? 2)]
  if (kind === 'area') {
    const d = runs.map((run) => {
      const back = [...run].reverse()
      return `M${run.map((p) => `${n(p.x)} ${n(p.y)}`).join('L')}L${back.map((p) => `${n(p.x)} ${n(p.to)}`).join('L')}Z`
    })
    return [{ d: d.join(''), paint: 'fill', color, width: 0, opacity }]
  }
  const all = runs.flat()
  const stems = () => all.map((p) => `M${n(p.x)} ${n(p.y)}V${n(p.to)}`).join('')
  if (kind === 'stems') return [stroke(stems(), size ?? 1)]
  if (kind === 'trees')
    return [
      { ...stroke(stems(), size ?? 1), opacity: 0.55 * (opacity ?? 1) },
      ...CROWN.map((c) => ({
        ...stroke(all.map((p) => `M${n(p.x + c.x)} ${n(p.y + c.y)}h.01`).join(''), c.r * 2),
        opacity: c.opacity * (opacity ?? 1),
        round: true,
      })),
    ]
  const groups = new Map<string, Part>()
  for (const p of layer.points) {
    if (!known(p.y) || !Number.isFinite(p.x)) continue
    const radius = p.size ?? size ?? 2,
      paint = p.color ?? color
    const key = `${paint} ${radius}`
    let part = groups.get(key)
    if (!part) groups.set(key, (part = { ...stroke('', radius * 2), color: paint, round: true }))
    part.d += `M${n(frame.x(p.x))} ${n(frame.y(p.y))}h.01`
  }
  return [...groups.values()]
}

export function zoneBox({ x, y }: Zone, frame: Frame) {
  const [left, right] = x ? [frame.x(x[0]), frame.x(x[1])] : [frame.left, frame.right]
  const [bottom, top] = y ? [frame.y(y[0]), frame.y(y[1])] : [frame.bottom, frame.top]
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}

/** The parts of a 2D canvas context used here, so this file compiles where there is no DOM. */
export interface Pen {
  globalAlpha: number
  fillStyle: unknown
  strokeStyle: unknown
  lineWidth: number
  textAlign: string
  save(): void
  restore(): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  arc(x: number, y: number, radius: number, from: number, to: number): void
  fill(): void
  stroke(): void
  fillText(text: string, x: number, y: number): void
}

/** The same layers on a canvas, for a scan the reader zooms and pans. Points keep their order. */
export function drawLayers(ctx: Pen, frame: Frame, layers: readonly Layer[]) {
  const before = ctx.globalAlpha
  for (const layer of layers) {
    ctx.globalAlpha = before * (layer.opacity ?? 1)
    ctx.fillStyle = ctx.strokeStyle = layer.color
    if (layer.kind === 'dots') {
      for (const p of layer.points) {
        if (!known(p.y) || !Number.isFinite(p.x)) continue
        ctx.fillStyle = p.color ?? layer.color
        ctx.beginPath()
        ctx.arc(frame.x(p.x), frame.y(p.y), p.size ?? layer.size ?? 2, 0, Math.PI * 2)
        ctx.fill()
      }
      continue
    }
    const runs = stretches(layer, frame)
    ctx.lineWidth = layer.size ?? (layer.kind === 'line' ? 2 : 1)
    ctx.beginPath()
    for (const run of runs)
      if (layer.kind === 'line' || layer.kind === 'area') {
        run.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
        if (layer.kind === 'area') {
          for (let i = run.length - 1; i >= 0; i--) ctx.lineTo(run[i].x, run[i].to)
          ctx.closePath()
        }
      } else
        for (const p of run) {
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(p.x, p.to)
        }
    if (layer.kind === 'area') ctx.fill()
    else ctx.stroke()
  }
  ctx.globalAlpha = before
}

export interface CanvasAxis {
  ticks?: readonly { value: number; label?: string }[]
  grid?: boolean
}
/** Tick labels and grid lines for a canvas section. The caller sets the font. */
export function drawAxes(
  ctx: Pen,
  frame: Frame,
  { x = {}, y = {}, text, grid }: { x?: CanvasAxis; y?: CanvasAxis; text: string; grid: string },
) {
  ctx.save()
  ctx.strokeStyle = grid
  ctx.fillStyle = text
  ctx.lineWidth = 1
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()
  }
  ctx.textAlign = 'center'
  for (const { value, label } of x.ticks ?? []) {
    const at = frame.x(value)
    if (at < frame.left || at > frame.right) continue
    if (x.grid) line(at, frame.top, at, frame.bottom)
    if (label) ctx.fillText(label, at, frame.bottom + 16)
  }
  ctx.textAlign = 'right'
  for (const { value, label } of y.ticks ?? []) {
    const at = frame.y(value)
    if (at < frame.top || at > frame.bottom) continue
    if (y.grid) line(frame.left, at, frame.right, at)
    if (label) ctx.fillText(label, frame.left - 5, at + 4)
  }
  ctx.restore()
}

/** Where `a` lies above `b` and where it lies below, split at the crossings. Both share their X. */
export function differenceAreas(points: readonly { x: number; a: number | null; b: number | null }[]) {
  const above: LayerPoint[] = [],
    below: LayerPoint[] = []
  points.forEach((p, i) => {
    const last = points[i - 1]
    if (!known(p.a) || !known(p.b)) {
      above.push({ x: p.x, y: null })
      below.push({ x: p.x, y: null })
      return
    }
    const now = p.a - p.b
    if (last && known(last.a) && known(last.b)) {
      const then = last.a - last.b
      if (then * now < 0) {
        const t = then / (then - now)
        const y = last.a + (p.a - last.a) * t
        const cross = { x: last.x + (p.x - last.x) * t, y, to: y }
        above.push(cross)
        below.push(cross)
      }
    }
    // The empty side stays pinned to one edge, so its area has no height there.
    above.push({ x: p.x, y: Math.max(p.a, p.b), to: p.b })
    below.push({ x: p.x, y: p.b, to: Math.min(p.a, p.b) })
  })
  return { above, below }
}

export interface SectionFigure {
  title: string
  xLabel: string
  unit: string
  description?: string
  layers: readonly Layer[]
  rules?: readonly Rule[]
  x?: Span
  y?: Span
  xTicks?: readonly AxisLabel[]
}
const hex = (...colors: (string | undefined)[]) => colors.find((c) => c && /^#[0-9a-f]{6}$/i.test(c))

/** The named layers as a report figure, with the look they have on the page. */
export function sectionFigure({ title, xLabel, unit, description, layers, rules = [], x, y, xTicks }: SectionFigure): Panels {
  const series = new Map<string, Trace>()
  for (const { kind, name, span, points, print, color, dash } of layers) {
    if (!name) continue
    const ink = hex(print, color)
    const spanned = points.some((p) => known(p.to))
    const ordered = points.filter((p) => Number.isFinite(p.x)).sort((a, b) => a.x - b.x)
    // Leave a shade out of the key where it has no extent, such as the fill of a road all in cut.
    const seen = spanned
      ? ordered.some((p) => known(p.y) && known(p.to) && Math.abs(p.y - p.to) > 1e-9)
      : ordered.some((p) => known(p.y))
    if (!seen && kind !== 'line') continue
    const same = series.get(name)
    const lined = kind === 'line' || (same !== undefined && !same.bandOnly && !same.area)
    const trace: Trace = {
      ...same,
      name,
      ...(kind === 'line' || !same ? (ink ? { color: ink } : {}) : {}),
      ...(dash ? { dashed: true } : {}),
      ...(kind === 'line' ? { lineOnly: true } : {}),
      ...(kind === 'area' && !spanned ? { area: true } : {}),
      ...(kind === 'dots' || kind === 'stems' || kind === 'trees' ? { marksOnly: true } : {}),
      ...(spanned ? { band: span ?? 'range' } : {}),
      points:
        same && !spanned
          ? same.points
          : ordered.map((p) => ({
              x: p.x,
              y: known(p.y) ? p.y : null,
              ...(known(p.y) && known(p.to)
                ? { range: [Math.min(p.y, p.to), Math.max(p.y, p.to)] as const }
                : {}),
            })),
    }
    if (kind === 'area' && spanned && !lined) trace.bandOnly = true
    else if (lined) delete trace.bandOnly
    series.set(name, trace)
  }
  const guides: Guide[] = rules.flatMap((r) =>
    known(r.y) ? [{ value: r.y, label: r.label ?? '', color: hex(r.print, r.color) ?? '#b45309', dashed: !!r.dash }] : [],
  )
  const markers = rules.flatMap((r) => (known(r.x) && r.label ? [{ value: r.x, label: r.label }] : []))
  return {
    version: 1,
    kind: 'panels',
    options: { title, ...(description ? { description } : {}) },
    xLabel,
    panels: [
      { label: title, unit, series: [...series.values()], ...(guides.length ? { references: guides } : {}), ...(y ? { domain: y } : {}) },
    ],
    ...(x ? { domain: x } : {}),
    ...(markers.length ? { markers } : {}),
    ...(xTicks ? { ticks: xTicks } : {}),
  }
}
