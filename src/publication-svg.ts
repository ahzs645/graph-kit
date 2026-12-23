/** Artwork for a printed page. One point is one SVG unit, so type and line sizes hold at the printed width.
 * Every kind of figure is described as panels with two axes and drawn by the same code. */
import type { AnalysisFigure, Boxes, Bins, Extent, Matrix, Panels, Radar } from './analysis.js'
import { gradeBar, limits, traceRuns } from './analysis-svg.js'
import type { PlotArea } from './profile.js'
import { isPublication, publicationTarget, publicationValue, type Publication, type PublicationLegend } from './publication.js'
import { type MarkerShape, check, clippedPath, escape, grouped, niceRange, niceTicks, seriesStyle, type Point, type ReportFont } from './report-core.js'
import { project, type DistributionChart } from './report-distribution.js'
import { fitBand, fitText, seriesFit } from './report-fit.js'
import { drawText, textWidth, wrapText, type Type } from './report-text.js'
import { plainText } from './rich-text.js'
import { errorEnds, ranges, type XYChart } from './report-xy.js'

type Source = XYChart | DistributionChart | AnalysisFigure
type Corner = 'inside-top-left' | 'inside-top-right' | 'inside-bottom-right' | 'inside-bottom-left'
const corners: Corner[] = ['inside-top-left', 'inside-top-right', 'inside-bottom-right', 'inside-bottom-left']
type Area = { x: number; y: number; w: number; h: number }
type Tick = { value: number; label: string }
interface Axis {
  lo: number
  hi: number
  title?: string
  /** Ticks chosen by the figure. Otherwise round values that fit. */
  fixed?: Tick[]
  minor?: number[]
  /** Names of groups, without tick marks. */
  category?: boolean
  /** Runs down the page or to the left. */
  reverse?: boolean
  log?: boolean
  format?: (v: number) => string
}
interface Entry {
  label: string
  color: string
  mark: 'line' | 'dot' | 'fill' | 'bar'
  dash?: string
  /** A line that also carries its observations. */
  dots?: boolean
  shape?: MarkerShape
  open?: boolean
  width?: number
}
interface Box {
  left: number
  right: number
  top: number
  bottom: number
  x: (v: number) => number
  y: (v: number) => number
}
interface Frame {
  heading?: string
  x: Axis
  y: Axis
  entries: Entry[]
  /** Plot area width over height when nothing else decides it. */
  shape: number
  grid: { x: boolean; y: boolean }
  /** Paragraphs of statistics for a corner of the plot. */
  boxes?: { spot: Corner | 'auto'; blocks: string[][] }[]
  /** Room between the plot and its tick labels. */
  strip?: number
  paint: (at: Box, pen: Pen) => void
}

const pt = (mm: number) => (mm * 72) / 25.4
const place = (n: number) => String(Math.round(n * 100) / 100)
const tidy = (n: number) => Number(n.toPrecision(12))
const paper = '#ffffff'

function styleOf(figure: Source, p: Publication) {
  const get = <K extends keyof Publication>(key: K) => publicationValue(p, key)
  const xy = figure.kind === 'xy' || figure.kind === 'distribution' ? figure.options : undefined
  const journal = p.preset === 'journal'
  const screenFont = figure.kind === 'distribution' ? 'Times New Roman, Times, serif' : 'Arial, sans-serif'
  const line = get('lineWidthPt') as number
  const size = p.fontSizePt ?? (journal ? 8 : (xy?.tickLabelSize ?? 14) * 0.75)
  return {
    width: p.widthMm || journal ? pt(get('widthMm') as number) : (xy?.width ?? 1100) * 0.75,
    height: p.heightMm === undefined ? undefined : pt(p.heightMm),
    size,
    titleSize: p.fontSizePt ?? (journal ? 8 : (xy?.axisTitleSize ?? 16) * 0.75),
    family: (get('fontFamily') as string | null) ?? screenFont,
    line,
    rule: Math.max(0.5, line * 0.6),
    marker: get('markerSizePt') as number,
    frame: get('frame')!,
    ticks: get('ticks')!,
    minor: get('minorTicks')!,
    legend: get('legend') as PublicationLegend | null,
    ink: journal ? '#000000' : (xy?.axisColor ?? '#1a1a19'),
    faint: '#d9dcdf',
    title: get('showTitle')!,
  }
}
type Style = ReturnType<typeof styleOf>

/** Collects shapes in points, and where the data lies, so that a legend can keep clear of it. */
class Pen {
  parts: string[] = []
  busy: Point[] = []
  private notes: number[][] = []
  constructor(readonly s: Style, readonly type: Type) {}
  line(x: number, y: number, X: number, Y: number, stroke: string, width = this.s.rule, dash = '') {
    this.parts.push(`<line x1="${place(x)}" y1="${place(y)}" x2="${place(X)}" y2="${place(Y)}" stroke="${stroke}" stroke-width="${place(width)}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`)
  }
  rect(x: number, y: number, w: number, h: number, fill: string, opacity = 1, stroke = '') {
    this.parts.push(`<rect x="${place(x)}" y="${place(y)}" width="${place(w)}" height="${place(h)}" fill="${fill}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}${stroke ? ` stroke="${stroke}" stroke-width="${place(this.s.rule)}"` : ''}/>`)
  }
  area(points: Point[], fill: string, opacity: number) {
    this.parts.push(`<polygon points="${points.map((p) => p.map(place).join(',')).join(' ')}" fill="${fill}" fill-opacity="${opacity}"/>`)
    this.along(points)
  }
  path(points: Point[], box: Box, stroke: string, width = this.s.line, dash = '') {
    const d = clippedPath(points, box, place)
    if (d) this.parts.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${place(width)}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ' stroke-linecap="round"'}/>`)
    this.along(points)
    return !!d
  }
  dot(x: number, y: number, color: string, shape: MarkerShape = 'circle', open = false) {
    const width = Math.max(0.5, this.s.line * 0.7)
    // The outline of an open marker stays inside the size of a filled one. The shapes have about equal areas.
    const r = this.s.marker / 2 - (open ? width / 2 : 0)
    const paint = open ? `fill="${paper}" stroke="${color}" stroke-width="${place(width)}"` : `fill="${color}"`
    const at = (points: number[][]) => points.map(([a, b]) => place(x + a * r) + ',' + place(y + b * r)).join(' ')
    if (shape === 'circle') this.parts.push(`<circle cx="${place(x)}" cy="${place(y)}" r="${place(r)}" ${paint}/>`)
    else if (shape === 'square') this.parts.push(`<rect x="${place(x - r * 0.9)}" y="${place(y - r * 0.9)}" width="${place(r * 1.8)}" height="${place(r * 1.8)}" ${paint}/>`)
    else this.parts.push(`<polygon points="${at(shape === 'triangle' ? [[0, -1.35], [1.17, 0.68], [-1.17, 0.68]] : [[0, -1.27], [1.27, 0], [0, 1.27], [-1.27, 0]])}" ${paint}/>`)
    this.busy.push([x, y])
  }
  text(value: string, x: number, y: number, options: Parameters<typeof drawText>[4] = {}) {
    this.parts.push(drawText(this.type, value, x, y, { fill: this.s.ink, ...options }))
  }
  /** Text over data stands on a light patch, a row lower if another note is there. */
  note(value: string, x: number, y: number, box: Box, anchor: 'start' | 'end' = 'start') {
    const { size } = this.s
    const room = box.right - box.left - size
    const w = Math.min(room, textWidth(value, this.type))
    const l = Math.max(box.left + size * 0.4, Math.min(box.right - size * 0.4 - w, anchor === 'end' ? x - w : x))
    while (this.notes.some(([a, c, v]) => l < c + size * 0.4 && a < l + w + size * 0.4 && Math.abs(v - y) < size * 1.2) && y < box.bottom - size * 1.5) y += size * 1.25
    this.notes.push([l, l + w, y])
    this.rect(l - size * 0.15, y - size * 0.85, w + size * 0.3, size * 1.1, paper, 0.8)
    this.text(value, l, y, { anchor: 'start', room })
    for (let i = 0; i <= 8; i++) this.busy.push([l + (w * i) / 8, y - size * 0.4])
  }
  dash = (pattern: string) => pattern.trim().split(/\s+/).filter(Boolean).map((n) => place(Number(n) * this.s.line * 0.7)).join(' ')
  private along(points: Point[]) {
    const step = this.s.size / 2
    points.forEach(([x, y], i) => {
      const [u, v] = points[Math.max(0, i - 1)]
      const n = Math.min(400, Math.ceil(Math.hypot(x - u, y - v) / step))
      for (let j = 1; j <= n; j++) this.busy.push([u + ((x - u) * j) / n, v + ((y - v) * j) / n])
    })
  }
}

/** Numbers of one axis share their decimals and use a true minus sign. */
function numbers(values: number[], format?: (v: number) => string): Tick[] {
  if (format) return values.map((value) => ({ value, label: format(tidy(value)).replace(/^-/, '−') }))
  const top = Math.max(...values.map(Math.abs))
  if (top >= 1e6 || (top > 0 && top < 1e-3)) {
    const power = Math.floor(Math.log10(top) + 1e-9)
    const digits = [...String(power)].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('')
    return values.map((value) => ({ value, label: value ? String(tidy(value / 10 ** power)).replace('-', '−') + '×10' + digits : '0' }))
  }
  let precision = 5
  while (precision < 12 && new Set(values.map((v) => v.toPrecision(precision))).size !== values.length) precision++
  const plain = values.map((v) => String(Number(v.toPrecision(precision))))
  const decimals = Math.min(12, Math.max(...plain.map((s) => (s.includes('e') ? 6 : (s.split('.')[1]?.length ?? 0)))))
  return values.map((value, i) => {
    const s = Number(plain[i]).toFixed(decimals)
    return { value, label: (Math.abs(value) >= 1e4 ? grouped(Number(s)) : s).replace(/^-/, '−') }
  })
}
const steps = (lo: number, hi: number, step: number) => {
  check((hi - lo) / step <= 100, 'too many ticks')
  return Array.from({ length: Math.floor((hi - lo) / step + 1e-9) + 1 }, (_, i) => tidy(lo + i * step))
}

function minorTicks(axis: Axis, ticks: Tick[]): number[] {
  if (axis.minor) return axis.minor
  if (axis.category || axis.log || ticks.length < 2) return []
  const step = ticks[1].value - ticks[0].value
  if (ticks.some((t, i) => i && Math.abs(t.value - ticks[i - 1].value - step) > step * 1e-6)) return []
  const lead = Math.round(step / 10 ** Math.floor(Math.log10(step) + 1e-9))
  const part = step / (lead === 2 ? 4 : 5)
  const out: number[] = []
  for (let v = ticks[0].value - step; v < axis.hi; v += part) {
    const near = (v - ticks[0].value) / step
    if (v > axis.lo && Math.abs(near - Math.round(near)) > 1e-6) out.push(v)
  }
  return out
}

const scale = (axis: Axis, from: number, to: number) => {
  const of = axis.log ? Math.log10 : (v: number) => v
  const lo = of(axis.lo), span = of(axis.hi) - lo
  const [a, b] = axis.reverse ? [to, from] : [from, to]
  return (v: number) => a + ((of(v) - lo) / span) * (b - a)
}

/** Labels under a plot: on one line, wrapped, or turned on end, and thinned when even that is too tight. */
function bottomLabels(axis: Axis, width: number, type: Type) {
  const at = scale(axis, 0, width)
  const gap = type.size * 0.6
  const fits = (ticks: Tick[], widths: number[]) =>
    ticks.every((t, i) => !i || Math.abs(at(t.value) - at(ticks[i - 1].value)) >= (widths[i] + widths[i - 1]) / 2 + gap)
  const measure = (lines: string[][]) => lines.map((l) => Math.max(...l.map((v) => textWidth(v, type))))
  if (!axis.fixed) {
    let ticks: Tick[] = []
    for (let n = Math.max(1, Math.min(6, Math.floor(width / (type.size * 3)))); n >= 1; n--) {
      ticks = numbers(niceTicks(axis.lo, axis.hi, n), axis.format)
      if (fits(ticks, ticks.map((t) => textWidth(t.label, type)))) break
    }
    return { ticks, lines: ticks.map((t) => [t.label]), shown: ticks.map(() => true), turned: false }
  }
  const ticks = axis.fixed
  const all = ticks.map(() => true)
  let lines = ticks.map((t) => [t.label])
  if (fits(ticks, measure(lines))) return { ticks, lines, shown: all, turned: false }
  const slot = Math.min(...ticks.slice(1).map((t, i) => Math.abs(at(t.value) - at(ticks[i].value)))) - gap
  if (ticks.some((t) => /\s/.test(t.label))) {
    lines = ticks.map((t) => wrapText(t.label, slot, type, type.size, 3))
    if (fits(ticks, measure(lines))) return { ticks, lines, shown: all, turned: false }
    lines = ticks.map((t) => [t.label])
  }
  // Numbers read well at intervals, and so do decades. Names do not.
  const shown = (keep: (i: number) => boolean) => ticks.map((_, i) => keep(i))
  if (ticks.every((t) => /^[−\d.,%]+$/.test(t.label))) {
    if (axis.log) {
      const decade = ticks.map((t) => /^1?0?[.,\d]*$/.test(t.label) && Math.abs(Math.log10(t.value) % 1) < 1e-9)
      const kept = ticks.filter((_, i) => decade[i])
      if (kept.length > 1 && fits(kept, kept.map((t) => textWidth(t.label, type)))) return { ticks, lines, shown: decade, turned: false }
    }
    for (let k = 2; k <= ticks.length; k++) {
      const kept = ticks.filter((_, i) => i % k === 0)
      if (fits(kept, kept.map((t) => textWidth(t.label, type)))) return { ticks, lines, shown: shown((i) => i % k === 0), turned: false }
    }
  }
  const k = Math.ceil((type.size * 1.1) / Math.max(0.01, slot + gap))
  check(!axis.category || k === 1, 'too many groups for this width, set a greater width')
  return { ticks, lines, shown: shown((i) => i % k === 0), turned: true }
}

function sideLabels(axis: Axis, height: number, room: number, type: Type) {
  const ticks = axis.fixed ?? numbers(niceTicks(axis.lo, axis.hi, Math.max(1, Math.min(6, Math.floor(height / (type.size * 2.2))))), axis.format)
  const at = scale(axis, 0, height)
  const near = Math.min(...ticks.slice(1).map((t, i) => Math.abs(at(t.value) - at(ticks[i].value))))
  let lines = ticks.map((t) => (axis.category ? wrapText(t.label, room, type, type.size, near > type.size * 2.4 ? 2 : 1) : [t.label]))
  const k = ticks.length > 1 ? Math.ceil((type.size * 1.1) / near - 1e-6) : 1
  if (axis.category) {
    check(k === 1, `${ticks.length} rows need a taller panel`)
    if (near < type.size * 2.3) lines = ticks.map((t) => [t.label])
  }
  return { ticks, lines, shown: ticks.map((_, i) => i % k === 0), turned: false }
}

/** Entries wrapped to the room, in rows. */
function legendRows(entries: Entry[], room: number, stacked: boolean, type: Type) {
  const sample = type.size * 2.2, gap = type.size * 0.5, between = type.size * 1.4
  const cells = entries.map((entry) => {
    const lines = wrapText(entry.label, Math.max(type.size * 3, room - sample - gap), type)
    return { entry, lines, w: Math.min(room, sample + gap + Math.max(...lines.map((l) => textWidth(l, type)))), h: lines.length * type.size * 1.2 + type.size * 0.15 }
  })
  let x = 0, y = 0, tall = 0
  const placed = cells.map((c) => {
    if (x && (stacked || x + c.w > room)) {
      x = 0
      y += tall
      tall = 0
    }
    const at = { ...c, x, y }
    x += c.w + between
    tall = Math.max(tall, c.h)
    return at
  })
  return { placed, width: Math.max(0, ...placed.map((c) => c.x + c.w)), height: y + tall, sample, gap }
}
function drawLegend(pen: Pen, rows: ReturnType<typeof legendRows>, x: number, y: number) {
  const { size, line } = pen.s
  for (const { entry: e, lines, ...c } of rows.placed) {
    const l = x + c.x, mid = y + c.y + size * 0.62
    if (e.mark === 'fill') pen.rect(l, mid - size * 0.35, rows.sample, size * 0.7, e.color, 0.3)
    else if (e.mark === 'bar') pen.rect(l + rows.sample * 0.2, mid - size * 0.35, rows.sample * 0.6, size * 0.7, e.color)
    else {
      if (e.mark === 'line') pen.line(l, mid, l + rows.sample, mid, e.color, e.width ?? line, e.dash)
      if (e.mark === 'dot' || e.dots) pen.dot(l + rows.sample / 2, mid, e.color, e.shape, e.open)
    }
    lines.forEach((t, i) => pen.text(t, l + rows.sample + rows.gap, y + c.y + size * (0.95 + i * 1.2), { anchor: 'start', room: c.w - rows.sample - rows.gap + 0.01 }))
  }
}

/** '(a)' for the first panel, '(b)' for the next. A label without a letter to advance repeats. */
const nextLabel = (value: string, i: number) =>
  value.replace(/([a-z])(?!.*[a-z])/i, (c) => {
    const start = c < 'a' ? 65 : 97
    return String.fromCharCode(start + ((c.charCodeAt(0) - start + i) % 26))
  })

function layout(frames: Frame[], figure: Source, p: Publication, s: Style, type: Type) {
  const pen = new Pen(s, type)
  const plots: PlotArea[] = []
  const { width: W, size, titleSize } = s
  const aspect = p.aspect ?? { mode: 'free' }
  const tick = s.ticks === 'none' ? 0 : size * 0.4
  const inset = Math.max(s.rule, 1)
  let top = inset
  if (s.title) top = heading(pen, figure, top)

  const keys = frames.map((f) => JSON.stringify(f.entries))
  const same = frames.length > 1 && keys.every((k) => k === keys[0])
  /** Where each legend goes. Automatic ones wait until the data has been laid out. */
  const wanted = frames.map((f, i): PublicationLegend => {
    if (!f.entries.length || (same && i)) return 'none'
    const spot = s.legend ?? 'auto'
    return spot === 'auto' && f.entries.length === 1 ? 'none' : spot
  })

  type Plan = ReturnType<typeof measure>
  function measure(f: Frame, i: number, spot: PublicationLegend, pw: number, ph: number, share: number) {
    const y = sideLabels(f.y, ph, W * 0.42, type)
    const x = bottomLabels(f.x, pw, type)
    if (aspect.mode === 'equal' && !f.x.fixed && !f.y.fixed) {
      y.ticks = x.ticks
      y.lines = x.lines
      y.shown = x.shown
    }
    const yTitle = f.y.title ? wrapText(f.y.title, ph, type, titleSize, 3) : []
    const xTitle = f.x.title ? wrapText(f.x.title, pw, type, titleSize, 3) : []
    const out = s.ticks === 'out' ? tick : 0
    const widest = Math.max(0, ...y.lines.flatMap((l, j) => (y.shown[j] ? l.map((t) => textWidth(t, type)) : [])))
    const left = inset + yTitle.length * titleSize * 1.2 + (yTitle.length ? size * 0.4 : 0) + widest + size * 0.45 + out
    const at = scale(f.x, 0, pw)
    const over = Math.max(0, ...x.ticks.map((t, j) => (x.shown[j] && !x.turned ? at(t.value) + Math.max(...x.lines[j].map((l) => textWidth(l, type))) / 2 - pw : 0)))
    const side = spot === 'right' ? legendRows(f.entries, W * 0.36, true, type) : undefined
    const right = inset + Math.max(over, s.marker / 2, side ? side.width + size : 0)
    const band = spot === 'top' || spot === 'bottom' ? legendRows(f.entries, pw, false, type) : undefined
    const label = p.panelLabel ? nextLabel(p.panelLabel, i) : ''
    const labelled = !!(label || f.heading)
    const above = (labelled ? size * 1.5 : 0) + (spot === 'top' ? band!.height + size * 0.35 : 0) + (labelled || spot === 'top' ? 0 : size * 0.4)
    const depth = x.turned
      ? Math.max(...x.lines.map((l, j) => (x.shown[j] ? textWidth(l[0], type) : 0)))
      : Math.max(...x.lines.map((l) => l.length)) * size * 1.15
    const ticksAt = (f.strip ?? 0) + out + size * 0.35
    const titleAt = ticksAt + depth + (xTitle.length ? size * 0.25 : 0)
    const legendAt = titleAt + xTitle.length * titleSize * 1.2 + (spot === 'bottom' ? size * 0.4 : 0)
    const below = legendAt + (spot === 'bottom' ? band!.height : 0) + size * 0.2
    return { x, y, yTitle, xTitle, left, right, above, below, ticksAt, titleAt, legendAt, band, side, label, share }
  }

  function size2(spots: PublicationLegend[]) {
    let pw = W - 6 * size, ph = 0
    const rowsOf = (f: Frame) => (f.y.category ? (f.y.fixed?.length ?? 1) * size * 1.35 : 0)
    let sizes = frames.map((f) => ({ pw, ph: Math.max(pw * 0.7, rowsOf(f)) }))
    let plans: Plan[] = []
    const gaps = size * 1.2 * (frames.length - 1)
    // Labels decide the margins and the margins decide which labels fit. This settles within a few rounds.
    for (let round = 0; round < 4; round++) {
      plans = frames.map((f, i) => measure(f, i, spots[i], sizes[i].pw, sizes[i].ph, 0))
      const left = Math.max(...plans.map((q) => q.left)), right = Math.max(...plans.map((q) => q.right))
      pw = W - left - right
      check(pw >= size * 5, 'the printed width leaves no room for the plot')
      const spare = plans.reduce((sum, q) => sum + q.above + q.below, 0) + gaps + top + inset
      sizes = frames.map((f) => {
        const rows = rowsOf(f)
        if (aspect.mode === 'equal') ph = pw
        else if (aspect.mode === 'panel') ph = pw / aspect.ratio
        else if (aspect.mode === 'units') {
          ph = (aspect.ratio * (f.y.hi - f.y.lo) * pw) / (f.x.hi - f.x.lo)
          check(pw / ph >= 0.2 && pw / ph <= 5, `this unit ratio makes a panel ${tidy(Number((pw / ph).toPrecision(3)))} times as wide as tall, set other limits or another ratio`)
        } else if (s.height !== undefined) {
          ph = (s.height - spare) / frames.length
          check(ph >= size * 4, 'the printed height leaves no room for the plot')
        } else if (figure.kind === 'xy' || figure.kind === 'distribution')
          ph = Math.max((W * figure.options.height) / figure.options.width - spare, pw * 0.35, rows)
        else ph = Math.max(pw / f.shape, rows)
        return { pw, ph }
      })
      plans = plans.map((q) => ({ ...q, left, right }))
    }
    return { plans, sizes }
  }

  const area = (f: Frame, at: { left: number; top: number }, { pw, ph }: { pw: number; ph: number }): Box => {
    const right = at.left + pw, bottom = at.top + ph
    return { left: at.left, right, top: at.top, bottom, x: scale(f.x, at.left, right), y: scale(f.y, bottom, at.top) }
  }
  const corner = (w: number, h: number, spot: string, b: Box): Area => {
    const pad = tick + size * 0.5
    return { x: spot.endsWith('left') ? b.left + pad : b.right - pad - w, y: spot.includes('top') ? b.top + pad : b.bottom - pad - h, w, h }
  }
  const margin = size * 0.4 + s.marker / 2
  const count = (busy: Point[], a: Area) => busy.filter(([u, v]) => u > a.x - margin && u < a.x + a.w + margin && v > a.y - margin && v < a.y + a.h + margin).length
  const meets = (a: Area, c: Area) => a.x < c.x + c.w + size * 0.4 && c.x < a.x + a.w + size * 0.4 && a.y < c.y + c.h + size * 0.4 && c.y < a.y + a.h + size * 0.4
  const insideLegend = (f: Frame, spot: PublicationLegend, b: Box) => {
    const rows = legendRows(f.entries, (b.right - b.left) * 0.6, true, type)
    return { rows, at: corner(rows.width, rows.height, spot, b) }
  }

  /** Give each box of statistics its corner. An automatic one takes a corner without data, else the emptiest. */
  function placeBoxes(f: Frame, b: Box, busy: Point[], taken: Area[]) {
    return [...(f.boxes ?? [])].sort((p, q) => Number(p.spot === 'auto') - Number(q.spot === 'auto')).map(({ spot, blocks }) => {
      const room = (b.right - b.left) * 0.6
      const lines = blocks.flatMap((block, i) => [...(i ? [''] : []), ...block.flatMap((t) => wrapText(t, room, type))])
      const w = Math.min(room, Math.max(...lines.map((t) => textWidth(t, type)))), h = lines.length * size * 1.2 + size * 0.2
      const options = (spot === 'auto' ? corners : [spot]).map((c) => {
        const at = corner(w, h, c, b)
        for (const t of taken) if (meets(at, t)) at.y = c.includes('top') ? t.y + t.h + size * 0.6 : t.y - h - size * 0.6
        return { at, busy: count(busy, at) + (at.y < b.top || at.y + h > b.bottom ? 1e9 : 0) }
      })
      const { at } = options.reduce((best, o) => (o.busy < best.busy ? o : best))
      taken.push(at)
      return { at, lines }
    })
  }

  // First without the automatic legends, to find a corner the data leaves free.
  const auto = wanted.includes('auto')
  const trial = size2(wanted.map((w) => (w === 'auto' ? 'none' : w)))
  const spots = !auto ? wanted : wanted.map((w, i): PublicationLegend => {
    if (w !== 'auto') return w
    const { pw, ph } = trial.sizes[i]
    const b = area(frames[i], { left: 0, top: 0 }, { pw, ph })
    const probe = new Pen(s, type)
    frames[i].paint(b, probe)
    const taken: Area[] = []
    placeBoxes(frames[i], b, probe.busy, taken)
    return corners.find((spot) => {
      const { at } = insideLegend(frames[i], spot, b)
      return at.h <= ph * 0.45 && !count(probe.busy, at) && !taken.some((t) => meets(at, t))
    }) ?? 'top'
  })
  const { plans, sizes } = auto ? size2(spots) : trial

  frames.forEach((f, i) => {
    const q = plans[i]
    const b = area(f, { left: q.left, top: top + q.above }, sizes[i])
    const head = top + size * 1.05
    if (q.label) pen.text(q.label, q.left, head, { anchor: 'start', bold: true })
    if (f.heading) {
      const shift = q.label ? textWidth(q.label + ' ', type, size, true) + size * 0.2 : 0
      pen.text(f.heading, q.left + shift, head, { anchor: 'start', room: W - q.left - shift - inset })
    }
    if (spots[i] === 'top') drawLegend(pen, q.band!, b.left, top + (q.label || f.heading ? size * 1.5 : 0))
    if (f.grid.x) for (const t of q.x.ticks) pen.line(b.x(t.value), b.top, b.x(t.value), b.bottom, s.faint)
    if (f.grid.y) for (const t of q.y.ticks) pen.line(b.left, b.y(t.value), b.right, b.y(t.value), s.faint)
    pen.busy = []
    f.paint(b, pen)
    border(pen, f, q, b, tick)
    q.x.ticks.forEach((t, j) => {
      if (!q.x.shown[j]) return
      const x = b.x(t.value), y = b.bottom + q.ticksAt
      if (q.x.turned) pen.text(q.x.lines[j][0], x + size * 0.35, y, { anchor: 'end', angle: -90 })
      else q.x.lines[j].forEach((l, k) => pen.text(l, x, y + size * (0.8 + k * 1.15)))
    })
    q.y.ticks.forEach((t, j) => {
      if (!q.y.shown[j]) return
      const lines = q.y.lines[j]
      const x = b.left - size * 0.45 - (s.ticks === 'out' ? tick : 0)
      lines.forEach((l, k) => pen.text(l, x, b.y(t.value) + size * (0.35 + (k - (lines.length - 1) / 2) * 1.1), { anchor: 'end', room: W * 0.42 }))
    })
    q.xTitle.forEach((l, k) => pen.text(l, (b.left + b.right) / 2, b.bottom + q.titleAt + titleSize * (0.95 + k * 1.2), { size: titleSize, room: b.right - b.left }))
    q.yTitle.forEach((l, k) => pen.text(l, inset + titleSize * (0.85 + k * 1.2), (b.top + b.bottom) / 2, { size: titleSize, angle: -90, room: b.bottom - b.top }))
    if (spots[i] === 'bottom') drawLegend(pen, q.band!, b.left, b.bottom + q.legendAt)
    if (spots[i] === 'right') drawLegend(pen, q.side!, b.right + size * 0.8, b.top)
    const taken: Area[] = []
    const patch = ({ x, y, w, h }: Area) => pen.rect(x - size * 0.25, y - size * 0.1, w + size * 0.5, h + size * 0.2, paper, 0.8)
    if (spots[i].startsWith('inside')) {
      const { rows, at } = insideLegend(f, spots[i], b)
      taken.push(at)
      patch(at)
      drawLegend(pen, rows, at.x, at.y)
    }
    for (const { at, lines } of placeBoxes(f, b, pen.busy, taken)) {
      patch(at)
      lines.forEach((t, k) => pen.text(t, at.x, at.y + size * (0.95 + k * 1.2), { anchor: 'start', room: at.w + 0.01 }))
    }
    if (figure.kind === 'panels') plots.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, domain: [f.x.lo, f.x.hi] })
    top = b.bottom + q.below + (i + 1 < frames.length ? size * 1.2 : 0)
  })
  if (s.title && figure.source) top = source(pen, figure.source, top)
  return { pen, plots, height: top + inset }
}

function heading(pen: Pen, figure: Source, top: number) {
  const { size, width } = pen.s
  const { title } = figure.options
  const put = (value: string, at: number, bold: boolean) => {
    for (const l of wrapText(value, width - 4, pen.type, at)) {
      pen.text(l, 2, top + at, { anchor: 'start', size: at, bold, room: width - 4 })
      top += at * 1.25
    }
  }
  if (title) put(title, size * 1.2, true)
  // As on screen, analysis figures print their description and the charts keep it for readers of the SVG.
  if (figure.kind !== 'xy' && figure.kind !== 'distribution' && figure.options.description) put(figure.options.description, size, false)
  return top + (title ? size * 0.4 : 0)
}
function source(pen: Pen, value: string, top: number) {
  const { size, width } = pen.s
  for (const l of wrapText(value, width - 4, pen.type)) {
    top += size * 1.2
    pen.text(l, 2, top, { anchor: 'start', room: width - 4 })
  }
  return top + size * 0.3
}

function border(pen: Pen, f: Frame, q: { x: { ticks: Tick[] }; y: { ticks: Tick[] } }, b: Box, tick: number) {
  const { s } = pen
  if (s.frame === 'box')
    pen.parts.push(`<rect x="${place(b.left)}" y="${place(b.top)}" width="${place(b.right - b.left)}" height="${place(b.bottom - b.top)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  else if (s.frame === 'axes') pen.parts.push(`<path d="M${place(b.left)} ${place(b.top)}V${place(b.bottom)}H${place(b.right)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  if (!tick) return
  const way = s.ticks === 'in' ? 1 : -1
  const mirror = s.frame === 'box' && s.ticks === 'in'
  const at = (axis: Axis, values: number[], long: number, vertical: boolean) => {
    if (axis.category) return
    for (const v of values) {
      if (vertical) {
        const y = b.y(v)
        pen.line(b.left, y, b.left + way * long, y, s.ink)
        if (mirror) pen.line(b.right, y, b.right - long, y, s.ink)
      } else {
        const x = b.x(v)
        pen.line(x, b.bottom, x, b.bottom - way * long, s.ink)
        if (mirror) pen.line(x, b.top, x, b.top + long, s.ink)
      }
    }
  }
  at(f.x, q.x.ticks.map((t) => t.value), tick, false)
  at(f.y, q.y.ticks.map((t) => t.value), tick, true)
  if (s.minor || f.x.log) at(f.x, minorTicks(f.x, q.x.ticks), tick * 0.55, false)
  if (s.minor || f.y.log) at(f.y, minorTicks(f.y, q.y.ticks), tick * 0.55, true)
}

/** Labelled lines from the foot of the plot to its top. */
function uprights(pen: Pen, b: Box, marks: readonly { value: number; label: string }[]) {
  const { size, ink } = pen.s
  for (const m of [...marks].sort((p, q) => p.value - q.value)) {
    const x = b.x(m.value)
    if (x < b.left - 0.01 || x > b.right + 0.01) continue
    pen.path([[x, b.top], [x, b.bottom]], b, ink, pen.s.rule, pen.dash('4 3'))
    if (!m.label.trim()) continue
    const late = x > (b.left + b.right) / 2
    pen.note(m.label, late ? x - size * 0.4 : x + size * 0.4, b.top + size * 1.5, b, late ? 'end' : 'start')
  }
}

/** The range one axis would have alone. Chosen limits stay as they are and automatic ones end on round values. */
type Reach = { lo: number; hi: number; min?: number; max?: number; pad?: boolean; round?: boolean }
function reach({ lo, hi, min, max, pad, round = true }: Reach): Extent {
  if (lo === hi) {
    const d = Math.max(1, Math.abs(lo) * 0.05)
    lo -= d
    hi += d
  }
  // Leave room for whole markers, but never pad a positive measurement below zero.
  const room = pad ? (hi - lo) * 0.03 : 0
  const from = min ?? (lo >= 0 ? Math.max(0, lo - room) : lo - room)
  const to = max ?? (hi <= 0 ? Math.min(0, hi + room) : hi + room)
  check(to > from, 'axis maximum must exceed minimum')
  const nice = round ? niceRange(from, to) : [from, to]
  return [min ?? nice[0], max ?? nice[1]]
}
/** Equal axes: the wider of the two ranges, so nothing that either axis would show is lost. */
function together(x: Reach, y: Reach): Extent {
  const lo = Math.min(x.min ?? x.lo, y.min ?? y.lo), hi = Math.max(x.max ?? x.hi, y.max ?? y.hi)
  const chosen = (v: number, a?: number, c?: number) => (v === a || v === c ? v : undefined)
  return reach({ lo, hi, min: chosen(lo, x.min, y.min), max: chosen(hi, x.max, y.max), pad: x.pad || y.pad })
}

function referenceLines(p: Publication, s: Style, pen: Pen) {
  const lines = (p.referenceLines ?? []).map((r) => ({ ...r, intercept: r.intercept ?? 0, color: r.color ?? s.ink, dash: pen.dash(r.dash ?? '4 3') }))
  const width = Math.max(0.5, s.line * 0.8)
  return {
    entries: lines.filter((r) => r.label?.trim()).map((r): Entry => ({ label: r.label!, color: r.color, mark: 'line', dash: r.dash, width })),
    draw(b: Box, to: Pen, x: Axis) {
      for (const r of lines) {
        const at = (v: number): Point => [b.x(v), b.y(r.slope * v + r.intercept)]
        to.path([at(x.lo), at(x.hi)], b, r.color, width, r.dash)
      }
      if (s.legend !== 'none') return
      // Without a legend each label sits beside the upper end of its line.
      for (const r of lines) {
        if (!r.label?.trim()) continue
        const ends = [x.lo, x.hi].map((v): Point => [b.x(v), b.y(r.slope * v + r.intercept)])
        const inside = clippedPath(ends, b, String).match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number)
        if (!inside || inside.length < 4) continue
        const [u, v] = inside[1] < inside[3] ? inside : inside.slice(2)
        const base = Math.max(b.top + s.size * 1.5, v + s.size * 1.5)
        // Beside the line over the height of the label, on the side with more room.
        const [p, q] = ends
        const on = (y: number) => (p[1] === q[1] ? u : p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]))
        const [near, far] = [on(base), on(base - s.size * 0.9)]
        const left = u > (b.left + b.right) / 2
        to.note(r.label, left ? Math.min(near, far) - s.size * 0.4 : Math.max(near, far) + s.size * 0.4, base, b, left ? 'end' : 'start')
      }
    },
  }
}

function xyFrame(chart: XYChart, p: Publication, s: Style, pen: Pen): Frame {
  const { options: o, series } = chart
  const { x0, x1, y0, y1, gap, visible, sorted, starts } = ranges(chart)
  const bars = o.view === 'bar', flip = !!o.horizontal
  const format = o.yFormat === 'percent' ? (v: number) => v + '%' : o.yFormat === 'currency'
    ? (v: number) => v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' }) : undefined
  const equal = p.aspect?.mode === 'equal'
  let x: Axis = { lo: x0, hi: x1, title: o.xLabel, reverse: flip }
  let y: Axis = { lo: y0, hi: y1, title: o.yLabel, format }
  if (!bars) {
    let lo = Infinity, hi = -Infinity
    let left = Infinity, right = -Infinity
    for (const t of visible) t.points.forEach(([u, v], i) => {
      const [a, b] = errorEnds(u, t.xErrors?.[i]), [c, d] = errorEnds(v, t.yErrors?.[i])
      left = Math.min(left, a)
      right = Math.max(right, b)
      lo = Math.min(lo, c)
      hi = Math.max(hi, d)
    })
    const pad = o.view === 'scatter'
    const across: Reach = { lo: left, hi: right, min: o.xMin, max: o.xMax, pad, round: pad && !o.xStep && !o.xTicks }
    const up: Reach = { lo, hi, min: o.yMin, max: o.yMax, pad, round: !o.yStep && !o.yTicks }
    const [a, b] = equal ? [together(across, up), together(across, up)] : [reach(across), reach(up)]
    x = { ...x, lo: a[0], hi: a[1] }
    y = { ...y, lo: b[0], hi: b[1] }
  } else if (o.dataLabels && !o.stacked) {
    // Values stand past the ends of the bars and need room there.
    const span = (y1 - y0) * (flip ? 0.14 : 0.08)
    if (o.yMax === undefined && y1 > 0) y.hi = niceRange(y0, y1 + span)[1]
    if (o.yMin === undefined && y0 < 0) y.lo = niceRange(y0 - span, y1)[0]
  }
  const chosen = (axis: Axis, ticks?: Tick[], step?: number) =>
    ticks ? ticks.filter((t) => t.value >= axis.lo && t.value <= axis.hi) : step ? numbers(steps(axis.lo, axis.hi, step), axis.format) : undefined
  x.fixed = chosen(x, o.xTicks, o.xStep)
  y.fixed = chosen(y, o.yTicks, o.yStep)
  if (equal) {
    x.fixed ??= y.fixed
    y.fixed ??= x.fixed
  }
  if (o.categories) {
    x.category = true
    x.fixed = sorted.map((v) => ({ value: v, label: o.categories![v] }))
  } else if (bars && !x.fixed && sorted.length <= 12) x.fixed = numbers(sorted.filter((v) => v >= x.lo && v <= x.hi))

  const styles = visible.map((v) => {
    const { color, dash } = seriesStyle(v, series.indexOf(v))
    return { color, dash: pen.dash(dash) }
  })
  const fits = visible.flatMap((v, i) => (v.fit ? [{ v, fit: v.fit, color: styles[i].color, result: seriesFit(v) }] : []))
  // Fits that share a corner share a box, each under the name of its series.
  const boxes = new Map<Corner | 'auto', string[][]>()
  for (const { v, fit, result } of fits) {
    const text = fit.box === false ? [] : fitText(fit, result)
    if (!text.length) continue
    const spot = fit.box || 'auto'
    boxes.set(spot, [...(boxes.get(spot) ?? []), fits.length > 1 ? [v.name, ...text] : text])
  }
  const refs = referenceLines(p, s, pen)
  const across = flip ? y : x, up = flip ? x : y
  const grid = p.grid ? p.grid === 'major' : p.preset !== 'journal' && !!o.grid

  function drawBars(b: Box, pen: Pen) {
    const group = o.stacked ? 1 : visible.length
    const along = flip ? b.bottom - b.top : b.right - b.left
    const bar = Math.min(s.size * 7, (0.8 * gap * along) / (x.hi - x.lo)) / group
    const [near, far] = flip ? [b.top, b.bottom] : [b.left, b.right]
    const category = flip ? b.y : b.x, amount = flip ? b.x : b.y
    const held = (v: number) => amount(Math.max(y.lo, Math.min(y.hi, v)))
    const show = (v: number) => numbers([v], format)[0].label
    visible.forEach((v, i) => v.points.forEach((point, j) => {
      const [a, value] = point
      const start = category(a) + ((o.stacked ? 0 : i) - group / 2) * bar
      const l = Math.max(near, start), r = Math.min(far, start + bar)
      const origin = starts.get(point) ?? 0, total = origin + value
      if (r <= l || Math.max(origin, total) < y.lo || Math.min(origin, total) > y.hi) return
      const base = held(origin), end = held(total)
      const [bx, by, bw, bh] = flip ? [Math.min(base, end), l, Math.abs(base - end), r - l] : [l, Math.min(base, end), r - l, Math.abs(base - end)]
      pen.rect(bx, by, bw, bh, v.colors?.[j] ?? styles[i].color)
      if (v.yErrors?.[j] != null) whisker(pen, b, flip ? by + bh / 2 : bx + bw / 2, errorEnds(value, v.yErrors[j]), s.ink, flip)
      for (let k = 0; k <= 10; k++) pen.busy.push([bx + (bw * k) / 10, by], [bx + bw / 2, by + (bh * k) / 10])
      if (!o.dataLabels || total < y.lo || total > y.hi) return
      const reach = errorEnds(value, v.yErrors?.[j])[value < 0 ? 0 : 1], tip = held(reach)
      const text = show(value), w = textWidth(text, pen.type)
      const beside = flip ? tip + (value < 0 ? -1 : 1) * (w / 2 + s.size * 0.35) : bx + bw / 2
      for (const t of [-0.5, 0, 0.5]) pen.busy.push([beside + t * w, flip ? by + bh / 2 : tip + (value < 0 ? 0.7 : -0.7) * s.size])
      if (o.stacked) {
        if (bw < w + 2 || bh < s.size * 1.2) return
        pen.rect(bx + (bw - w) / 2 - 1, by + bh / 2 - s.size * 0.55, w + 2, s.size * 1.1, paper)
        pen.text(text, bx + bw / 2, by + bh / 2 + s.size * 0.35)
      } else if (flip) pen.text(text, tip + (value < 0 ? -1 : 1) * s.size * 0.35, by + bh / 2 + s.size * 0.35, { anchor: value < 0 ? 'end' : 'start' })
      else pen.text(text, bx + bw / 2, value < 0 ? tip + s.size : tip - s.size * 0.35, { room: Math.max(bw, (gap * along) / (x.hi - x.lo) / group) })
    }))
    if (y.lo < 0 && y.hi > 0) {
      if (flip) pen.line(amount(0), b.top, amount(0), b.bottom, s.ink)
      else pen.line(b.left, amount(0), b.right, amount(0), s.ink)
    }
  }

  return {
    x: across, y: up, shape: 1.5, grid: { x: grid && !across.category, y: grid && !up.category },
    boxes: [...boxes].map(([spot, blocks]) => ({ spot, blocks })),
    entries: [
      ...visible.map((v, i): Entry => ({ label: v.name, color: styles[i].color, dash: v.fit ? '' : styles[i].dash, mark: bars ? 'bar' : o.view === 'line' || v.fit ? 'line' : 'dot', dots: !!v.marker || !!v.fit, shape: v.marker, open: v.open })),
      ...refs.entries,
    ],
    paint(b, pen) {
      if (bars) drawBars(b, pen)
      else {
        refs.draw(b, pen, x)
        const spans = fits.map((f) => {
          const xs = f.v.points.map((t) => t[0])
          const from = Math.max(x.lo, xs.reduce((a, v) => Math.min(a, v), Infinity)), to = Math.min(x.hi, xs.reduce((a, v) => Math.max(a, v), -Infinity))
          return { ...f, from, to }
        })
        for (const { fit, result, color, from, to } of spans) {
          if (!fit.band || to <= from) continue
          const held = (v: number) => b.y(Math.max(y.lo, Math.min(y.hi, v)))
          const band = fitBand(result, from, to)
          pen.area([...band.map(([u, low]): Point => [b.x(u), held(low)]), ...band.map(([u, , high]): Point => [b.x(u), held(high)]).reverse()], color, 0.18)
        }
        let marks = 0
        const inside = ([u, v]: Point) => u >= b.left - 0.01 && u <= b.right + 0.01 && v >= b.top - 0.01 && v <= b.bottom + 0.01
        visible.forEach((v, i) => {
          const points = v.points.map(([a, c]): Point => [b.x(a), b.y(c)])
          const { color, dash } = styles[i]
          const dots = (some: Point[]) => some.filter(inside).forEach(([a, c]) => { pen.dot(a, c, color, v.marker, v.open); marks++ })
          v.points.forEach((point, j) => {
            if (!inside(points[j])) return
            if (v.xErrors?.[j] != null) whisker(pen, b, points[j][1], errorEnds(point[0], v.xErrors[j]), color, true)
            if (v.yErrors?.[j] != null) whisker(pen, b, points[j][0], errorEnds(point[1], v.yErrors[j]), color)
          })
          if (o.view === 'scatter') return dots(points)
          let start = 0
          for (let j = 1; j <= points.length; j++) {
            if (j < points.length && (!o.maxGap || Math.abs(v.points[j][0] - v.points[j - 1][0]) <= o.maxGap)) continue
            if (j === start + 1) dots([points[start]])
            else if (pen.path(points.slice(start, j), b, color, s.line, dash)) marks++
            start = j
          }
          if (v.marker) dots(points)
        })
        for (const { result: r, color, from, to } of spans)
          if (to > from) pen.path([from, to].map((v): Point => [b.x(v), b.y(r.slope * v + r.intercept)]), b, color)
        check(marks, 'no measurements inside the selected range')
      }
      const notes = o.annotations ?? []
      uprights(pen, b, notes.filter((n) => (n.axis === 'x') !== flip))
      for (const n of notes) {
        if ((n.axis === 'x') !== flip) continue
        const at = b.y(n.value)
        if (at < b.top - 0.01 || at > b.bottom + 0.01) continue
        pen.path([[b.left, at], [b.right, at]], b, s.ink, s.rule, pen.dash('4 3'))
        if (n.label.trim()) pen.note(n.label, b.right - s.size * 0.6, at - s.size * 0.45 < b.top + s.size ? at + s.size * 1.1 : at - s.size * 0.45, b, 'end')
      }
    },
  }
}

function distributionFrame(chart: DistributionChart, p: Publication, s: Style, pen: Pen): Frame {
  const o = chart.options
  const { curves, xTicks, ticks, ceiling, low, high } = project(chart)
  const styles = curves.map((c) => ({ ...c, dash: pen.dash(c.dash) }))
  const grid = p.grid ? p.grid === 'major' : p.preset !== 'journal' && !!o.grid
  return {
    x: { lo: low, hi: high, log: true, title: o.xLabel, fixed: xTicks.major.map((value) => ({ value, label: String(value) })), minor: xTicks.minor },
    y: { lo: 0, hi: ceiling, title: o.yLabel, fixed: numbers(ticks) },
    shape: 1.5, grid: { x: grid, y: grid },
    entries: styles.map((c) => ({ label: c.name, color: c.color, dash: c.dash, mark: 'line' })),
    paint(b, pen) {
      for (const c of styles) {
        const points = c.points.map(([u, v]): Point => [b.x(u), b.y(v)])
        if (points.length > 1) pen.path(points, b, c.color, s.line, c.dash)
        else if (points[0][0] >= b.left && points[0][0] <= b.right && points[0][1] >= b.top) pen.dot(...points[0], c.color)
      }
    },
  }
}

function panelFrames(a: Panels, p: Publication, s: Style, pen: Pen): Frame[] {
  const all = a.panels.flatMap((q) => q.series.flatMap((v) => v.points.map((t) => t.x)))
  const equal = p.aspect?.mode === 'equal'
  const seen = a.panels.map((panel) => {
    const visible = panel.series.filter((v) => !v.hidden)
    const values = visible.flatMap((v) => v.points.flatMap((t) => (t.y === null ? [] : [t.y, ...(t.range ?? [])])))
    const more = [
      ...(a.zeroBaseline && !panel.domain && values.length ? [0] : []),
      ...(panel.references ?? []).filter((r) => r.extendScale && !panel.domain).map((r) => r.value),
    ]
    const [lo, hi] = limits([...values, ...more], panel.domain)
    // Limits that were chosen stay exact. The room for markers applies to automatic ones.
    const marks = visible.every((v) => v.marksOnly || v.bandOnly)
    const up: Reach = panel.domain ? { lo, hi, min: lo, max: hi } : { lo, hi, pad: marks }
    return { panel, visible, values, up, marks }
  })
  const [from, to] = limits(all, a.domain)
  const across: Reach = a.domain ? { lo: from, hi: to, min: from, max: to } : { lo: from, hi: to, pad: seen.every((v) => v.marks), round: seen.every((v) => v.marks) && !a.ticks }
  // All panels share X, so equal axes give every panel the same limits too.
  const shared = equal ? seen.map((v) => together(across, v.up)).reduce((m, v): Extent => [Math.min(m[0], v[0]), Math.max(m[1], v[1])]) : undefined
  const domain = shared ?? reach(across)
  const refs = referenceLines(p, s, pen)
  return seen.map(({ panel, visible, values, up }, index): Frame => {
    const yd = shared ?? reach(up)
    const guides = (panel.references ?? []).filter((r) => r.value >= yd[0] && r.value <= yd[1])
    const title = panel.yLabel ?? (panel.unit && panel.label ? panel.label + (/[()]/.test(panel.unit) ? ', ' + panel.unit : ` (${panel.unit})`) : panel.label || panel.unit)
    const short = visible.map((v) => {
      const runs = traceRuns(v.points, false, a.maxGap)
      return { v, runs, dash: v.dashed ? pen.dash('7 5') : '', dots: (run: { length: number }) => v.marksOnly || !!v.marker || (run.length < 45 && !v.dashed && !v.area && !v.lineOnly) || run.length === 1 }
    })
    const xAxis: Axis = { lo: domain[0], hi: domain[1], title: index === seen.length - 1 ? a.xLabel : undefined, fixed: a.ticks?.filter((t) => t.value >= domain[0] && t.value <= domain[1]) }
    const graded = visible.some((v) => v.grades)
    const strip = graded ? s.size * 2.4 : 0
    const on = p.grid ? p.grid === 'major' : p.preset !== 'journal' && a.grid !== false
    return {
      heading: panel.yLabel !== undefined ? panel.label : undefined,
      x: xAxis,
      y: { lo: yd[0], hi: yd[1], title },
      shape: p.preset === 'journal' ? (seen.length > 1 ? 2 : 1.5) : seen.length > 1 ? 934 / 164 : 934 / 288,
      grid: { x: p.grid ? on : p.preset !== 'journal' && !!a.verticalGrid, y: on },
      strip,
      entries: a.legend === false && !p.legend ? [] : [
        ...short.map(({ v, runs, dash, dots }): Entry => ({
          label: [v.name, v.band].filter(Boolean).join(', '),
          color: v.color!, dash, shape: v.marker, open: v.open,
          mark: v.bandOnly ? 'fill' : v.marksOnly ? 'dot' : 'line',
          dots: !v.bandOnly && !v.marksOnly && runs.some((r) => r.length > 1 && dots(r)),
        })),
        ...guides.filter((g) => g.label.trim()).map((g): Entry => ({ label: g.label, color: g.color!, mark: 'line', dash: g.dashed ? pen.dash('6 4') : '', width: s.rule })),
        ...refs.entries,
      ],
      paint(b, pen) {
        const at = (x: number, y: number): Point => [b.x(x), b.y(y)]
        if (yd[0] < 0 && yd[1] > 0) pen.line(b.left, b.y(0), b.right, b.y(0), s.faint)
        for (const { v } of short) {
          if (!v.band || (v.marksOnly && !v.bandOnly)) continue
          for (const run of traceRuns(v.points, true, a.maxGap)) {
            if (run.length > 1) pen.area([...run.map((t) => at(t.x, t.range![0])), ...run.map((t) => at(t.x, t.range![1])).reverse()], v.color!, v.bandOnly ? 0.3 : 0.18)
            else pen.path(run[0].range!.map((y) => at(run[0].x, y)), b, v.color!, s.line * 2)
          }
        }
        refs.draw(b, pen, xAxis)
        for (const g of guides) pen.path([at(domain[0], g.value), at(domain[1], g.value)], b, g.color!, s.rule, g.dashed ? pen.dash('6 4') : '')
        if (a.marker != null && a.marker >= domain[0] && a.marker <= domain[1]) pen.line(b.x(a.marker), b.top, b.x(a.marker), b.bottom, s.ink, s.rule, pen.dash('4 3'))
        if (graded) {
          const foot = b.bottom + strip * 0.55
          for (const { v, runs } of short) if (v.grades) for (const run of runs) run.slice(1).forEach((t, i) => {
            const from = run[i]
            if (t.x <= from.x) return
            const h = (gradeBar(((t.y! - from.y!) / (t.x - from.x)) * 100) / 21) * strip * 0.42
            pen.rect(b.x(from.x), foot - Math.max(0, h), b.x(t.x) - b.x(from.x), Math.abs(h), v.color!, 0.48)
          })
          pen.line(b.left, foot, b.right, foot, s.ink)
        }
        // Lines first, so that no line crosses the marks of another series.
        for (const { v, runs, dash } of short) for (const run of runs) {
          const points = run.map((t) => at(t.x, t.y!))
          if (v.area && run.length > 1) pen.area([[points[0][0], b.bottom], ...points, [points[points.length - 1][0], b.bottom]], v.color!, 0.14)
          if (run.length > 1 && !v.marksOnly && !v.bandOnly) pen.path(points, b, v.color!, s.line, dash)
        }
        for (const { v, runs, dots } of short) {
          if (v.bandOnly) continue
          if (v.marksOnly && v.band) for (const run of traceRuns(v.points, true, a.maxGap)) for (const t of run) whisker(pen, b, b.x(t.x), t.range!, v.color!)
          for (const run of runs) if (dots(run)) for (const t of run) pen.dot(...at(t.x, t.y!), v.color!, v.marker, v.open)
          if (v.ends && runs.length) {
            const last = runs[runs.length - 1].slice(-1)[0], r = s.marker * 0.8
            pen.dot(...at(runs[0][0].x, runs[0][0].y!), '#16a34a')
            pen.rect(b.x(last.x) - r, b.y(last.y!) - r, 2 * r, 2 * r, '#dc2626')
          }
        }
        if (!values.length) pen.text('No observations', (b.left + b.right) / 2, (b.top + b.bottom) / 2)
        uprights(pen, b, a.markers ?? [])
      },
    }
  })
}

/** An interval with caps as wide as the marker it belongs to. */
function whisker(pen: Pen, b: Box, at: number, ends: Extent, stroke: string, level = false) {
  const { rule, marker } = pen.s
  const half = marker / 2
  const [from, to] = level ? [b.left, b.right] : [b.top, b.bottom]
  const [p, q] = ends.map(level ? b.x : b.y)
  pen.path(level ? [[p, at], [q, at]] : [[at, p], [at, q]], b, stroke, rule)
  for (const v of [p, q]) {
    if (v < from - 0.01 || v > to + 0.01) continue
    if (level) pen.line(v, at - half, v, at + half, stroke, rule)
    else pen.line(at - half, v, at + half, v, stroke, rule)
  }
}

function histogramFrame(a: Bins, p: Publication, s: Style): Frame {
  const last = a.bins[a.bins.length - 1]
  // Room above the tallest bar, and for the names of the marked values.
  const spare = 1.04 + Math.min(3, a.markers?.length ?? 0) * 0.08
  const high = niceRange(0, Math.max(4, ...a.bins.map((v) => v.count * spare)), 5)[1]
  const aside = [a.below && a.below + ' below', a.above && a.above + ' above', a.missing && a.missing + ' missing'].filter(Boolean).join(', ')
  return {
    // Readings outside the bins are part of the result and stay on the figure.
    x: { lo: a.bins[0].from, hi: last.to, title: a.unit + (aside ? ` (${aside})` : '') },
    y: { lo: 0, hi: high, title: 'Count' },
    shape: p.preset === 'journal' ? 1.5 : 934 / 300, entries: [], grid: { x: false, y: p.grid ? p.grid === 'major' : p.preset !== 'journal' },
    paint(b, pen) {
      for (const bin of a.bins) if (bin.count) pen.rect(b.x(bin.from), b.y(bin.count), b.x(bin.to) - b.x(bin.from), b.bottom - b.y(bin.count), bin.color!, 1, a.bins.length > 80 ? '' : s.ink)
      uprights(pen, b, (a.markers ?? []).map((m) => ({ value: m.value, label: m.label })))
    },
  }
}

const boxReach = (boxes: Boxes['boxes']) => {
  const [lo, hi] = limits(boxes.flatMap((v) => (v.summary ? [v.summary.min, v.summary.max] : [])))
  return { lo, hi }
}

function boxFrame(a: Boxes, p: Publication, s: Style): Frame {
  const upright = p.orientation === 'vertical'
  const [lo, hi] = reach({ ...boxReach(a.boxes), pad: true })
  const n = a.boxes.length
  const groups: Axis = { lo: -0.5, hi: n - 0.5, category: true, reverse: !upright, fixed: a.boxes.map((v, value) => ({ value, label: v.label + (v.summary ? ` (n\u00a0=\u00a0${v.summary.n})` : ' (none)') })) }
  const values: Axis = { lo, hi, title: a.unit }
  const on = p.grid === 'major'
  return {
    x: upright ? groups : values, y: upright ? values : groups,
    shape: upright ? 1.5 : 10, entries: [], grid: { x: on && !upright, y: on && upright },
    paint(b, pen) {
      const half = Math.min(s.size * 1.5, (0.3 * (upright ? b.right - b.left : b.bottom - b.top)) / n)
      const at = upright ? b.y : b.x, row = upright ? b.x : b.y
      const across = (v: number, c: number, r: number, width: number) => upright ? pen.line(c - r, at(v), c + r, at(v), s.ink, width) : pen.line(at(v), c - r, at(v), c + r, s.ink, width)
      const along = (v: number, w: number, c: number) => upright ? pen.line(c, at(v), c, at(w), s.ink) : pen.line(at(v), c, at(w), c, s.ink)
      a.boxes.forEach(({ summary: v }, i) => {
        if (!v) return
        const c = row(i)
        along(v.min, v.q1, c)
        along(v.q3, v.max, c)
        across(v.min, c, half * 0.5, s.rule)
        across(v.max, c, half * 0.5, s.rule)
        const near = Math.min(at(v.q1), at(v.q3)), span = Math.abs(at(v.q3) - at(v.q1))
        if (upright) pen.rect(c - half, near, 2 * half, span, '#d5e5e2', 1, s.ink)
        else pen.rect(near, c - half, span, 2 * half, '#d5e5e2', 1, s.ink)
        across(v.median, c, half, s.rule * 2.2)
      })
    },
  }
}

function matrixArt(a: Matrix, p: Publication, s: Style, pen: Pen) {
  const { size, width: W } = s
  let top = s.title ? heading(pen, a, 1) : 1
  if (p.panelLabel) {
    pen.text(p.panelLabel, 1, top + size, { anchor: 'start', bold: true })
    top += size * 1.5
  }
  const rows = a.rows.map((r) => wrapText(r, W * 0.32, pen.type, size, 2))
  const left = 1 + Math.max(...rows.flat().map((r) => Math.min(W * 0.32, textWidth(r, pen.type)))) + size * 0.5
  const cell = (W - left - 1) / a.columns.length
  const values = a.cells.flat().filter((v): v is number => v !== null)
  const [lo, hi] = limits(values)
  const show = (v: number | null) => (v === null ? '—' : String(Number(v.toPrecision(4))).replace('-', '−'))
  const widest = Math.max(...a.cells.flat().map((v) => textWidth(show(v), pen.type)))
  check(cell >= widest * 0.75, `${a.columns.length} columns need a greater printed width or smaller text`)
  let heads = a.columns.map((c) => wrapText(c, cell - size * 0.3, pen.type, size, 3))
  const turned = heads.some((h) => h.some((l) => textWidth(l, pen.type) > cell))
  if (turned) heads = a.columns.map((c) => [c])
  const deep = turned ? Math.max(...a.columns.map((c) => textWidth(c, pen.type))) + size * 0.4 : Math.max(...heads.map((h) => h.length)) * size * 1.15 + size * 0.3
  heads.forEach((h, j) => {
    const x = left + (j + 0.5) * cell
    if (turned) pen.text(h[0], x + size * 0.35, top + deep - size * 0.4, { anchor: 'start', angle: -90 })
    else h.forEach((l, k) => pen.text(l, x, top + deep - size * (0.5 + (h.length - 1 - k) * 1.15)))
  })
  top += deep
  const tall = size * (rows.some((r) => r.length > 1) ? 2.5 : 1.7)
  const start = top
  a.cells.forEach((row, i) => {
    rows[i].forEach((l, k) => pen.text(l, left - size * 0.5, top + tall / 2 + size * (0.35 + (k - (rows[i].length - 1) / 2) * 1.1), { anchor: 'end', room: W * 0.32 }))
    row.forEach((v, j) => {
      const share = v === null ? 0 : (v - lo) / (hi - lo)
      pen.rect(left + j * cell, top, cell, tall, v === null ? '#f0f1f3' : '#025452', v === null ? 1 : Number((0.06 + 0.94 * share).toFixed(3)))
      pen.text(show(v), left + (j + 0.5) * cell, top + tall / 2 + size * 0.35, { fill: share > 0.52 ? '#ffffff' : s.ink, room: cell - 1 })
    })
    top += tall
  })
  pen.parts.push(`<rect x="${place(left)}" y="${place(start)}" width="${place(W - left - 1)}" height="${place(top - start)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  for (const l of wrapText(a.unit + (values.length < a.cells.flat().length ? ' (— missing)' : ''), W - left, pen.type)) {
    top += size * 1.25
    pen.text(l, (left + W) / 2, top, { room: W - left })
  }
  if (s.title && a.source) top = source(pen, a.source, top)
  return top + size * 0.4
}

function radarArt(a: Radar, p: Publication, s: Style, pen: Pen) {
  const { size, width: W } = s
  let top = s.title ? heading(pen, a, 1) : 1
  if (p.panelLabel) {
    pen.text(p.panelLabel, 1, top + size, { anchor: 'start', bold: true })
    top += size * 1.5
  }
  const names = a.axes.map((v) => v.label + (v.weight == null ? '' : ` (weight ${Number(v.weight.toPrecision(4))})`))
  const numbered = a.axes.length > 14
  const labels = names.map((n, i) => (numbered ? [String(i + 1)] : wrapText(n, W * 0.24, pen.type, size, 3)))
  const entries = a.series.map((v): Entry => ({ label: v.name, color: v.color!, mark: 'line', dots: true }))
  const spot = s.legend ?? 'auto'
  const legend = spot === 'none' || (spot === 'auto' && entries.length < 2) ? undefined : legendRows(entries, spot === 'right' ? W * 0.3 : W - 2, spot === 'right', pen.type)
  const above = legend && spot !== 'right' && spot !== 'bottom'
  if (above) {
    drawLegend(pen, legend, 1, top)
    top += legend.height + size * 0.5
  }
  const side = legend && spot === 'right' ? legend.width + size : 0
  const wide = Math.max(...labels.flat().map((l) => textWidth(l, pen.type)))
  const lines = Math.max(...labels.map((l) => l.length))
  const R = Math.min((W - side) / 2 - Math.min(wide, W * 0.24) - size, pt(60))
  check(R >= size * 3, 'the printed width leaves no room for the plot')
  const cx = (W - side) / 2, cy = top + lines * size * 1.15 + size * 0.5 + R
  const at = (i: number, v: number): Point => {
    const angle = (i * 2 * Math.PI) / a.axes.length
    return [cx + R * v * Math.sin(angle), cy - R * v * Math.cos(angle)]
  }
  if (legend && spot === 'right') drawLegend(pen, legend, W - legend.width - 1, top)
  for (const v of [0.25, 0.5, 0.75, 1])
    pen.parts.push(`<polygon points="${a.axes.map((_, i) => at(i, v).map(place).join(',')).join(' ')}" fill="none" stroke="${v === 1 ? s.ink : '#b9bec2'}" stroke-width="${place(s.rule)}"/>`)
  labels.forEach((l, i) => {
    pen.line(cx, cy, ...at(i, 1), '#b9bec2')
    const [x, y] = at(i, 1 + (size * 0.6) / R)
    const middle = Math.abs(x - cx) < size
    const rise = y < cy - R * 0.9 ? -(l.length - 1) * 1.15 : y > cy + R * 0.9 ? 0.75 : 0.35 - ((l.length - 1) * 1.15) / 2
    l.forEach((t, k) => pen.text(t, x, y + size * (rise + k * 1.15), { anchor: middle ? 'middle' : x < cx ? 'end' : 'start', room: middle ? W : W * 0.24 }))
  })
  for (const v of a.series) {
    const points = v.values.map((n, i) => (n === null ? null : at(i, n)))
    if (!points.includes(null)) pen.area(points as Point[], v.color!, 0.08)
    points.forEach((c, i) => {
      const next = points[(i + 1) % points.length]
      if (!c) return
      if (next) pen.line(...c, ...next, v.color!, s.line)
      pen.dot(...c, v.color!)
    })
  }
  for (const v of [0.5, 1]) {
    pen.rect(cx + size * 0.2, cy - R * v - size * 0.5, size * 1.5, size, paper, 0.8)
    pen.text(v.toFixed(1), cx + size * 0.3, cy - R * v + size * 0.35, { anchor: 'start' })
  }
  top = cy + R + lines * size * 1.15 + size * 0.6
  if (legend && spot === 'bottom') {
    drawLegend(pen, legend, 1, top)
    top += legend.height + size * 0.3
  }
  if (numbered) {
    const list = names.map((n, i) => i + 1 + '. ' + n)
    const cols = Math.max(1, Math.floor(W / (Math.max(...list.map((l) => textWidth(l, pen.type))) + size)))
    const rows = Math.ceil(list.length / cols)
    list.forEach((l, i) => pen.text(l, 1 + Math.floor(i / rows) * (W / cols), top + size * (1 + (i % rows) * 1.2), { anchor: 'start', room: W / cols - 2 }))
    top += rows * size * 1.2 + size * 0.3
  }
  if (s.title && a.source) top = source(pen, a.source, top)
  return top + 1
}

/** Whether this renderer draws a figure: it has settings for print, or marks that only this renderer has. */
export const printed = (figure: Source): boolean =>
  isPublication(figure.publication) ||
  (figure.kind === 'xy' && figure.series.some((s) => s.marker || s.open || s.xErrors || s.yErrors || s.fit)) ||
  (figure.kind === 'panels' && figure.panels.some((q) => q.series.some((s) => s.marker || s.open)))

/** Draw a validated figure at its printed size. The SVG says how wide it is in millimetres, and its plain
 * width and height are the same size in CSS pixels. */
export function publicationArtwork(figure: Source, font?: ReportFont) {
  const p = figure.publication ?? {}
  const s = styleOf(figure, p)
  // A chart that hides its own legend keeps it hidden, and on screen settings the chart's own place is used.
  if (!p.legend && 'legend' in figure.options) {
    const own = figure.options.legend
    if (own === 'none' || p.preset !== 'journal') s.legend = own
  } else if (!p.legend && p.preset !== 'journal' && figure.kind !== 'xy') s.legend = 'top'
  const type: Type = { size: s.size, family: s.family, font }
  let pen = new Pen(s, type)
  let height: number
  let plots: PlotArea[] = []
  if (figure.kind === 'matrix') height = matrixArt(figure, p, s, pen)
  else if (figure.kind === 'radar') height = radarArt(figure, p, s, pen)
  else {
    const frames = figure.kind === 'xy' ? [xyFrame(figure, p, s, pen)]
      : figure.kind === 'distribution' ? [distributionFrame(figure, p, s, pen)]
      : figure.kind === 'panels' ? panelFrames(figure, p, s, pen)
      : figure.kind === 'histogram' ? [histogramFrame(figure, p, s)] : [boxFrame(figure, p, s)]
    ;({ pen, plots, height } = layout(frames, figure, p, s, type))
  }
  // Whole CSS pixels for hosts that read the size from the tag. The view box takes up the rounding.
  const wide = Math.round((s.width * 96) / 72)
  const tall = Math.ceil((height * wide) / s.width - 1e-6)
  check(tall <= 7100, 'reduce the number of series or panels')
  const viewHeight = (tall * s.width) / wide
  const mm = (points: number) => Number(((points * 25.4) / 72).toFixed(2))
  const o = figure.options
  const name = o.title || (figure.kind === 'xy' ? [figure.options.yLabel, figure.options.xLabel].filter(Boolean).join(' vs ') : '') || o.description || publicationTarget(figure)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${tall}" viewBox="0 0 ${place(s.width)} ${place(viewHeight)}"${isPublication(p) ? ` data-width-mm="${mm(s.width)}" data-height-mm="${mm(viewHeight)}"` : ''} role="img">` +
    `<title>${escape(plainText(name))}</title>${o.description ? `<desc>${escape(o.description)}</desc>` : ''}` +
    `<rect width="100%" height="100%" fill="${paper}"/><g font-family="${escape(s.family)}">${pen.parts.join('')}</g></svg>`
  return { svg, width: wide, height: tall, widthMm: mm(s.width), heightMm: mm(viewHeight), plots }
}
