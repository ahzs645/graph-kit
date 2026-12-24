/** Portable report charts. No DOM, React, font metrics or global renderer state. */
import { isRich, lift, plainText, runsOf, scriptSize, spans, type Run } from './rich-text.js'
export type Point = [number, number]
export type PlotBox = { left: number; right: number; top: number; bottom: number }
export interface SeriesStyle {
  name: string
  color?: string
  dash?: string
  hidden?: boolean
}
export interface FrameOptions {
  width: number
  height: number
  legend: 'bottom' | 'right' | 'none'
  title?: string
  xLabel?: string
  yLabel?: string
  xMin?: number
  xMax?: number
  yMax?: number
  grid?: boolean
  axisColor?: string
  axisTitleSize?: number
  tickLabelSize?: number
}

export const reportColors = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'] as const
export const reportDashes = ['', '6 3', '2 3', '10 3 2 3', '6 3 2 3', '1 3'] as const
export const reportLimits = { series: 32, points: 50000, text: 200, density: 200000 } as const
const hex = /^#[a-f0-9]{6}$/i
const pattern = /^[0-9. ]{0,40}$/
export const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e100
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error('GraphKit: ' + message)
}
export function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), 'expected an object')
  return value as Record<string, unknown>
}
export function label(value: unknown): string {
  check(typeof value === 'string' && value.length <= reportLimits.text && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(value), 'invalid label or source')
  return value
}
function size(value: unknown, min: number, max: number) {
  check(number(value) && Number.isInteger(value) && value >= min && value <= max, 'invalid size')
  return value
}
export function color(value: unknown) {
  check(typeof value === 'string' && hex.test(value), 'expected #rrggbb')
  return value
}

export function frameOptions(raw: Record<string, unknown>): FrameOptions {
  const legend = raw.legend
  check(legend === 'right' || legend === 'bottom' || legend === 'none', 'unknown legend position')
  const options: FrameOptions = { legend, width: size(raw.width, 320, 2400), height: size(raw.height, 200, 1800) }
  for (const key of ['title', 'xLabel', 'yLabel'] as const) {
    if (raw[key] !== undefined) options[key] = label(raw[key])
  }
  for (const key of ['xMin', 'xMax', 'yMax'] as const) {
    if (raw[key] === undefined) continue
    check(number(raw[key]), 'invalid ' + key)
    options[key] = raw[key]
  }
  for (const key of ['axisTitleSize', 'tickLabelSize'] as const) {
    if (raw[key] !== undefined) options[key] = size(raw[key], 9, 28)
  }
  if (raw.axisColor !== undefined) options.axisColor = color(raw.axisColor)
  if (raw.grid !== undefined) {
    check(typeof raw.grid === 'boolean', 'invalid grid')
    options.grid = raw.grid
  }
  return options
}

/** Round steps of 1, 2 or 5, as d3 picks them for a live axis. */
function tickStep(lo: number, hi: number, count: number) {
  const raw = (hi - lo) / Math.max(1, count)
  const power = 10 ** Math.floor(Math.log10(raw))
  const f = raw / power
  return (f >= Math.sqrt(50) ? 10 : f >= Math.sqrt(10) ? 5 : f >= Math.SQRT2 ? 2 : 1) * power
}
const tidy = (n: number) => Number(n.toPrecision(12)) || 0

/** Round values within a range. A range too narrow for its magnitude keeps equal parts. */
export function niceTicks(lo: number, hi: number, count = 5): number[] {
  const step = tickStep(lo, hi, count)
  const first = Math.ceil(lo / step - 1e-9), last = Math.floor(hi / step + 1e-9)
  const values = [...new Set(Array.from({ length: Math.min(100, Math.max(0, last - first + 1)) }, (_, i) => tidy((first + i) * step)))]
  return values.length > 1 ? values : Array.from({ length: count + 1 }, (_, i) => lo + (hi - lo) * (i / count))
}

/** Extend a range to the round values on either side. */
export function niceRange(lo: number, hi: number, count = 5): [number, number] {
  const step = tickStep(lo, hi, count)
  return [Math.min(lo, tidy(Math.floor(lo / step + 1e-9) * step)), Math.max(hi, tidy(Math.ceil(hi / step - 1e-9) * step))]
}

/** Thousands separators for a value axis. A horizontal axis may hold years, and keeps plain numbers. */
export const grouped = (n: number) => String(n).replace(/^-?\d{4,}(?=\.|$)/, s => s.replace(/\B(?=(\d{3})+$)/g, ','))

export function readStyle(s: Record<string, unknown>): SeriesStyle {
  const result: SeriesStyle = { name: label(s.name) }
  if (s.color !== undefined) result.color = color(s.color)
  if (s.hidden !== undefined) {
    check(typeof s.hidden === 'boolean', 'invalid visibility')
    result.hidden = s.hidden
  }
  if (s.dash !== undefined) {
    check(typeof s.dash === 'string' && pattern.test(s.dash), 'invalid dash pattern')
    result.dash = s.dash
  }
  return result
}

export const markerShapes = ['circle', 'square', 'triangle', 'diamond'] as const
export type MarkerShape = (typeof markerShapes)[number]
export interface MarkerStyle {
  marker?: MarkerShape
  /** Outlined, with a white middle. */
  open?: boolean
}
export function readMarker(s: Record<string, unknown>): MarkerStyle {
  const result: MarkerStyle = {}
  if (s.marker !== undefined) {
    check(markerShapes.includes(s.marker as MarkerShape), 'unknown marker shape')
    result.marker = s.marker as MarkerShape
  }
  if (s.open !== undefined) {
    check(typeof s.open === 'boolean', 'invalid open marker')
    if (s.open) result.open = true
  }
  return result
}

export function seriesStyle(item: Partial<SeriesStyle>, index: number) {
  return {
    color: item.color && hex.test(item.color) ? item.color : reportColors[index % reportColors.length],
    dash: typeof item.dash === 'string' && pattern.test(item.dash) ? item.dash.trim() : reportDashes[index % reportDashes.length],
  }
}

/** Move a series without assigning a new palette slot to any displaced series. */
export function moveSeries<T extends SeriesStyle>(series: T[], from: number, to: number): T[] {
  check([from, to].every(i => Number.isInteger(i) && i >= 0 && i < series.length), 'invalid series position')
  const copy = series.map((s, i) => i < Math.min(from, to) || i > Math.max(from, to) ? s : { ...s, ...seriesStyle(s, i) })
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

export const px = (n: number) => String(Math.round(n * 10) / 10)
export const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Path data for a line, cut at the edges of the box. Intersect each segment with the
 * two axis intervals so the exported image needs no SVG ids or clip references. */
export function clippedPath(points: readonly Point[], box: PlotBox, place = px): string {
  const commands: string[] = []
  let connected = false
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1]
    const dx = points[i][0] - x, dy = points[i][1] - y
    let start = 0, end = 1
    for (const [origin, delta, low, high] of [[x, dx, box.left, box.right], [y, dy, box.top, box.bottom]]) {
      if (delta === 0) {
        if (origin < low - 1e-9 || origin > high + 1e-9) end = -1
      } else {
        const a = (low - origin) / delta, b = (high - origin) / delta
        start = Math.max(start, Math.min(a, b))
        end = Math.min(end, Math.max(a, b))
      }
    }
    if (end < start) { connected = false; continue }
    if (!connected || start > 0) commands.push(`M${place(x + start * dx)} ${place(y + start * dy)}`)
    commands.push(`L${place(x + end * dx)} ${place(y + end * dy)}`)
    connected = end === 1
  }
  return commands.join(' ')
}

/** A line in pixel coordinates for a custom frame. */
export function renderSeriesLine(points: Point[], box: PlotBox, stroke: string, dash = ''): string {
  color(stroke)
  check(pattern.test(dash), 'invalid dash pattern')
  const d = clippedPath(points, box)
  return d ? `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : ''
}

/** Optional trusted host functions, never deserialized from chart JSON. */
export interface ReportFont {
  measure(value: string, size: number): number
  outline(value: string, size: number, x: number, y: number): string
}

/** Characters a label shows, without its markup, for estimates of its width. */
export const shownLength = (value: string) => (isRich(value) ? plainText(value).length : value.length)
/** A label as the content of an SVG text element. */
export const labelBody = (value: string, size: number) => (isRich(value) ? spans(runsOf(value), size, escape) : escape(value))

export function measureRuns(font: ReportFont, runs: readonly Run[], size: number): number {
  return runs.reduce((sum, r) => {
    const at = r.shift ? size * scriptSize : size
    return sum + (r.text.trim() ? font.measure(r.text, at) : r.text.length * at * 0.28)
  }, 0)
}

/** Fit and outline with the same font. The PNG fallback then needs no system fonts. */
export function outlinedLabel(font: ReportFont, value: string, size: number, x: number, y: number,
  fill: string, space = Infinity, rotate = false, anchor = 'middle', runs?: readonly Run[]): string {
  if (!value.trim()) return ''
  const parts = runs ?? (isRich(value) ? runsOf(value) : undefined)
  const width = parts ? measureRuns(font, parts, size) : font.measure(value, size)
  check(Number.isFinite(width) && width > 0 && space > 0, 'invalid label dimensions')
  const scale = Math.min(1, space / width)
  const from = anchor === 'end' ? -width : anchor === 'middle' ? -width / 2 : 0
  const transform = 'translate(' + px(x) + ' ' + px(y) + ')' + (rotate ? ' rotate(-90)' : '') +
    (scale < 1 ? ' scale(' + scale + ' 1)' : '')
  const outline = (text: string, at: number, left: number) => {
    const d = font.outline(text, at, left, 0)
    check(d.trim(), 'font produced empty artwork')
    return escape(d)
  }
  if (!parts)
    return '<path transform="' + transform + '" fill="' + color(fill) + '" aria-label="' + escape(value) + '" d="' + outline(value, size, from) + '"/>'
  // One path for each run. The provider has one face, so italics are that face slanted.
  let at = from
  const paths = parts.map((r) => {
    const own = r.shift ? size * scriptSize : size
    const left = at
    at += measureRuns(font, [r], size)
    if (!r.text.trim()) return ''
    return `<path transform="translate(${px(left)} ${px(lift(r) * size)})${r.italic ? ' skewX(-12)' : ''}" d="${outline(r.text, own, 0)}"/>`
  })
  return `<g transform="${transform}" fill="${color(fill)}" role="img" aria-label="${escape(plainText(value))}">${paths.join('')}</g>`
}
