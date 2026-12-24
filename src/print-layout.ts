/** Plots with their axes, labels, legends and boxes of statistics, measured and placed on a page. */
import type { AnalysisFigure } from './analysis.js'
import { bottomLabels, minorTicks, scale, scaleBack, sideLabels, span, type Axis, type Labels, type Tick } from './print-axes.js'
import { paper, Pen, place, tidy, type Box, type Source, type Style } from './print-pen.js'
import type { Hatch } from './print-hatch.js'
import type { PlotArea } from './profile.js'
import type { Publication, PublicationAspect, PublicationLegend } from './publication.js'
import { check, type MarkerShape, type Point } from './report-core.js'
import { colourFindings } from './report-check.js'
import { textWidth, wrapText, type Type } from './report-text.js'
import { unitOf } from './report-units.js'
import { plainText } from './rich-text.js'

export type Corner = 'inside-top-left' | 'inside-top-right' | 'inside-bottom-right' | 'inside-bottom-left'
export const corners: Corner[] = ['inside-top-left', 'inside-top-right', 'inside-bottom-right', 'inside-bottom-left']
export type Area = { x: number; y: number; w: number; h: number }
export interface Entry {
  label: string
  color: string
  mark: 'line' | 'dot' | 'fill' | 'bar'
  dash?: string
  /** A line that also carries its observations. */
  dots?: boolean
  shape?: MarkerShape
  open?: boolean
  width?: number
  /** Marker diameter, when it is not the figure's own. */
  size?: number
  /** Of a filled patch or of the markers. */
  opacity?: number
  hatch?: Hatch
}
/** A scale of colours beside the plot. */
export interface ColourBar {
  axis: Axis
  color: (value: number) => string
  /** The values are counts, which have no unit. */
  counts?: boolean
  /** Some values lie past an end of the scale. */
  under?: boolean
  over?: boolean
}
export interface Frame {
  heading?: string
  /** Narrow panels print a long heading on several lines. */
  wrapHeading?: boolean
  x: Axis
  y: Axis
  /** A second scale on the right. */
  y2?: Axis
  bar?: ColourBar
  entries: Entry[]
  /** Plot area width over height when nothing else decides it. */
  shape: number
  grid: { x: boolean; y: boolean }
  /** Paragraphs of statistics for a corner of the plot. */
  boxes?: { spot: Corner | 'auto'; blocks: string[][] }[]
  /** A small plot within this one, as shares of its width and height. */
  inset?: { spot: Corner | 'auto'; width: number; height: number; draw: (w: number, h: number) => Pen }
  /** Rows side by side within each row of a category axis. */
  lanes?: number
  /** Room between the plot and its tick labels. */
  strip?: number
  paint: (at: Box, pen: Pen) => void
}

/** Entries wrapped to the room, in rows. */
export function legendRows(entries: Entry[], room: number, stacked: boolean, type: Type) {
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
/** The corners of a rectangle in turn. */
export const corner4 = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
export function drawLegend(pen: Pen, rows: ReturnType<typeof legendRows>, x: number, y: number) {
  const { size, line } = pen.s
  for (const { entry: e, lines, ...c } of rows.placed) {
    const l = x + c.x, mid = y + c.y + size * 0.62
    if (e.hatch) pen.hatched(corner4(l, mid - size * 0.35, rows.sample, size * 0.7), e.color, e.hatch, e.mark === 'fill' ? e.opacity ?? 0.3 : 1)
    else if (e.mark === 'fill') pen.rect(l, mid - size * 0.35, rows.sample, size * 0.7, e.color, e.opacity ?? 0.3)
    else if (e.mark === 'bar') pen.rect(l + rows.sample * 0.2, mid - size * 0.35, rows.sample * 0.6, size * 0.7, e.color, e.opacity)
    else {
      if (e.mark === 'line') pen.line(l, mid, l + rows.sample, mid, e.color, e.width ?? line, e.dash)
      if (e.mark === 'dot' || e.dots) pen.dot(l + rows.sample / 2, mid, e.color, e.shape, e.open, { size: e.size, opacity: e.opacity === undefined ? undefined : Math.max(0.5, e.opacity) })
    }
    lines.forEach((t, i) => pen.text(t, l + rows.sample + rows.gap, y + c.y + size * (0.95 + i * 1.2), { anchor: 'start', room: c.w - rows.sample - rows.gap + 0.01 }))
  }
}

/** '(a)' for the first panel, '(b)' for the next. A label without a letter to advance repeats. */
export const nextLabel = (value: string, i: number) =>
  value.replace(/([a-z])(?!.*[a-z])/i, (c) => {
    const start = c < 'a' ? 65 : 97
    const at = c.charCodeAt(0) - start + i, letter = (n: number) => String.fromCharCode(start + n)
    // After (z) come (aa) and (ab).
    return at < 26 ? letter(at) : letter((Math.floor(at / 26) - 1) % 26) + letter(at % 26)
  })

/** Height of a plot whose shape is settled by its aspect, else undefined. */
export function shapedHeight(aspect: PublicationAspect, f: Frame, pw: number): number | undefined {
  if (aspect.mode === 'equal') return pw
  if (aspect.mode === 'panel') return pw / aspect.ratio
  if (aspect.mode !== 'units') return undefined
  const ph = (aspect.ratio * span(f.y) * pw) / span(f.x)
  check(pw / ph >= 0.2 && pw / ph <= 5, `this unit ratio makes a panel ${tidy(Number((pw / ph).toPrecision(3)))} times as wide as tall, set other limits or another ratio`)
  return ph
}

/** Rows of a category axis need this much height. */
export const rowsHeight = (f: Frame, size: number) => (f.y.category ? (f.y.fixed?.length ?? 1) * (f.lanes ?? 1) * size * 1.35 : 0)

export interface Plan {
  x: Labels
  y: Labels
  y2?: Labels
  bar?: { labels: Labels; title: string[]; at: number; wide: number; end: number }
  heading: string[]
  yTitle: string[]
  xTitle: string[]
  y2Title: string[]
  left: number
  right: number
  above: number
  below: number
  ticksAt: number
  titleAt: number
  legendAt: number
  /** From the right edge of the plot to a legend beside it. */
  sideAt: number
  band?: ReturnType<typeof legendRows>
  side?: ReturnType<typeof legendRows>
  label: string
}

const insideShare = 0.6
/** Measures and draws plots in one style. `W` is the width of the page or of one column of plots. */
export function engine(s: Style, type: Type, aspect: PublicationAspect, W: number) {
  const { size, titleSize } = s
  const tick = s.ticks === 'none' ? 0 : size * 0.4
  const inset = Math.max(s.rule, 1)
  const out = s.ticks === 'out' ? tick : 0
  const widestOf = (l: Labels) => Math.max(0, ...l.lines.flatMap((t, j) => (l.shown[j] ? t.map((v) => textWidth(v, type)) : [])))

  /** A bar of colours that starts `from` right of the plot, and where it ends. */
  function measureBar(b: ColourBar, ph: number, from = 0) {
    const labels = sideLabels(b.axis, ph, W * 0.42, type)
    const title = b.axis.title ? wrapText(b.axis.title, ph, type, titleSize, 3) : []
    const at = from + size * 0.8, wide = size * 0.9
    return { labels, title, at, wide, end: at + wide + size * 0.4 + widestOf(labels) + (title.length ? size * 0.4 + title.length * titleSize * 1.2 : 0) }
  }

  function measure(f: Frame, label: string, spot: PublicationLegend, pw: number, ph: number): Plan {
    const y = sideLabels(f.y, ph, W * 0.42, type)
    const x = bottomLabels(f.x, pw, type)
    if (aspect.mode === 'equal' && !f.x.fixed && !f.y.fixed) {
      y.ticks = x.ticks
      y.lines = x.lines
      y.shown = x.shown
      y.minor = x.minor
    }
    const yTitle = f.y.title && !f.y.bare && !f.y.once ? wrapText(f.y.title, ph, type, titleSize, 3) : []
    const xTitle = f.x.title && !f.x.bare && !f.x.once ? wrapText(f.x.title, pw, type, titleSize, 3) : []
    const widest = f.y.bare ? 0 : widestOf(y)
    const left = f.y.bare ? inset + out : inset + yTitle.length * titleSize * 1.2 + (yTitle.length ? size * 0.4 : 0) + widest + size * 0.45 + out
    const at = scale(f.x, 0, pw)
    const over = f.x.bare ? 0 : Math.max(0, ...x.ticks.map((t, j) => (x.shown[j] && !x.turned ? at(t.value) + Math.max(...x.lines[j].map((l) => textWidth(l, type))) / 2 - pw : 0)))
    // To the right of the plot: a second axis, a scale of colours, a legend.
    const y2 = f.y2 && sideLabels(f.y2, ph, W * 0.42, type)
    const y2Title = f.y2?.title && !f.y2.bare ? wrapText(f.y2.title, ph, type, titleSize, 3) : []
    let beside = !y2 ? 0 : f.y2!.bare ? out : size * 0.45 + out + widestOf(y2) + (y2Title.length ? size * 0.4 + y2Title.length * titleSize * 1.2 : 0)
    const bar = f.bar && measureBar(f.bar, ph, beside)
    if (bar) beside = bar.end
    const side = spot === 'right' ? legendRows(f.entries, W * 0.36, true, type) : undefined
    const right = inset + Math.max(over, s.marker / 2, beside + (side ? side.width + size : 0))
    const band = spot === 'top' || spot === 'bottom' ? legendRows(f.entries, pw, false, type) : undefined
    const labelled = !!(label || f.heading)
    const heading = !f.heading ? [] : f.wrapHeading ? wrapText(f.heading, pw - (label ? textWidth(label + ' ', type, size, true) : 0), type, size, 4) : [f.heading]
    const above = (labelled ? size * (1.5 + Math.max(0, heading.length - 1) * 1.15) : 0) + (spot === 'top' ? band!.height + size * 0.35 : 0) + (labelled || spot === 'top' ? 0 : size * (f.bar?.over ? 0.75 : 0.4))
    const depth = f.x.bare ? 0 : x.turned
      ? Math.max(...x.lines.map((l, j) => (x.shown[j] ? textWidth(l[0], type) : 0)))
      : Math.max(...x.lines.map((l) => l.length)) * size * 1.15
    const ticksAt = (f.strip ?? 0) + out + (f.x.bare ? 0 : size * 0.35)
    const titleAt = ticksAt + depth + (xTitle.length ? size * 0.25 : 0)
    const legendAt = titleAt + xTitle.length * titleSize * 1.2 + (spot === 'bottom' ? size * 0.4 : 0)
    const below = legendAt + (spot === 'bottom' ? band!.height : 0) + size * 0.2
    return { x, y, y2, bar, heading, yTitle, xTitle, y2Title, left, right, above, below, ticksAt, titleAt, legendAt, sideAt: beside + size * 0.8, band, side, label }
  }

  const area = (f: Frame, at: { left: number; top: number }, { pw, ph }: { pw: number; ph: number }): Box => {
    const right = at.left + pw, bottom = at.top + ph
    const y = scale(f.y, bottom, at.top)
    return { left: at.left, right, top: at.top, bottom, x: scale(f.x, at.left, right), y, y2: f.y2 ? scale(f.y2, bottom, at.top) : y }
  }
  const corner = (w: number, h: number, spot: string, b: Box): Area => {
    const pad = tick + size * 0.5
    return { x: spot.endsWith('left') ? b.left + pad : b.right - pad - w, y: spot.includes('top') ? b.top + pad : b.bottom - pad - h, w, h }
  }
  const margin = size * 0.4 + s.marker / 2
  const count = (busy: Point[], a: Area) => busy.filter(([u, v]) => u > a.x - margin && u < a.x + a.w + margin && v > a.y - margin && v < a.y + a.h + margin).length
  const meets = (a: Area, c: Area) => a.x < c.x + c.w + size * 0.4 && c.x < a.x + a.w + size * 0.4 && a.y < c.y + c.h + size * 0.4 && c.y < a.y + a.h + size * 0.4
  const insideLegend = (f: Frame, spot: PublicationLegend, b: Box) => {
    const rows = legendRows(f.entries, (b.right - b.left) * insideShare, true, type)
    return { rows, at: corner(rows.width, rows.height, spot, b) }
  }

  /** Give a block its corner. An automatic one takes a corner without data, else the emptiest. */
  function settle(spot: Corner | 'auto', w: number, h: number, b: Box, busy: Point[], taken: Area[]): Area {
    const options = (spot === 'auto' ? corners : [spot]).map((c) => {
      const at = corner(w, h, c, b)
      for (const t of taken) if (meets(at, t)) at.y = c.includes('top') ? t.y + t.h + size * 0.6 : t.y - h - size * 0.6
      return { at, busy: count(busy, at) + (at.y < b.top || at.y + h > b.bottom ? 1e9 : 0) }
    })
    const { at } = options.reduce((best, o) => (o.busy < best.busy ? o : best))
    taken.push(at)
    return at
  }
  const placeInset = (f: Frame, b: Box, busy: Point[], taken: Area[]) =>
    f.inset && settle(f.inset.spot, (b.right - b.left) * f.inset.width, (b.bottom - b.top) * f.inset.height, b, busy, taken)
  function placeBoxes(f: Frame, b: Box, busy: Point[], taken: Area[]) {
    return [...(f.boxes ?? [])].sort((p, q) => Number(p.spot === 'auto') - Number(q.spot === 'auto')).map(({ spot, blocks }) => {
      const room = (b.right - b.left) * insideShare
      const lines = blocks.flatMap((block, i) => [...(i ? [''] : []), ...block.flatMap((t) => wrapText(t, room, type))])
      const w = Math.min(room, Math.max(...lines.map((t) => textWidth(t, type)))), h = lines.length * size * 1.2 + size * 0.2
      return { at: settle(spot, w, h, b, busy, taken), lines }
    })
  }

  /** A place for an automatic legend, once the plot has its size: a corner the data leave free, else above. */
  function freeSpot(f: Frame, { pw, ph }: { pw: number; ph: number }): PublicationLegend {
    const b = area(f, { left: 0, top: 0 }, { pw, ph })
    const probe = new Pen(s, type)
    f.paint(b, probe)
    const taken: Area[] = []
    placeInset(f, b, probe.busy, taken)
    placeBoxes(f, b, probe.busy, taken)
    return corners.find((spot) => {
      const { at } = insideLegend(f, spot, b)
      return at.h <= ph * 0.45 && !count(probe.busy, at) && !taken.some((t) => meets(at, t))
    }) ?? 'top'
  }

  /** Draw a measured plot whose labels begin at `top`. `edge` is the right end of its room. */
  function draw(pen: Pen, f: Frame, q: Plan, b: Box, spot: PublicationLegend, top: number, edge: number) {
    const head = top + size * 1.05
    if (q.label) pen.text(q.label, b.left, head, { anchor: 'start', bold: true })
    if (f.heading) {
      const shift = q.label ? textWidth(q.label + ' ', type, size, true) + size * 0.2 : 0
      q.heading.forEach((l, k) => pen.text(l, b.left + shift, head + k * size * 1.15, { anchor: 'start', room: edge - b.left - shift - inset }))
    }
    if (spot === 'top') drawLegend(pen, q.band!, b.left, top + (q.label || f.heading ? size * (1.5 + Math.max(0, q.heading.length - 1) * 1.15) : 0))
    if (f.grid.x) for (const t of q.x.ticks) pen.line(b.x(t.value), b.top, b.x(t.value), b.bottom, s.faint)
    if (f.grid.y) for (const t of q.y.ticks) pen.line(b.left, b.y(t.value), b.right, b.y(t.value), s.faint)
    pen.busy = []
    f.paint(b, pen)
    border(pen, f, q, b, tick)
    if (!f.x.bare) q.x.ticks.forEach((t, j) => {
      if (!q.x.shown[j]) return
      const x = b.x(t.value), y = b.bottom + q.ticksAt
      if (q.x.turned) pen.text(q.x.lines[j][0], x + size * 0.35, y, { anchor: 'end', angle: -90 })
      else q.x.lines[j].forEach((l, k) => pen.text(l, x, y + size * (0.8 + k * 1.15)))
    })
    if (!f.y.bare) q.y.ticks.forEach((t, j) => {
      if (!q.y.shown[j]) return
      const lines = q.y.lines[j]
      const x = b.left - size * 0.45 - (s.ticks === 'out' ? tick : 0)
      lines.forEach((l, k) => pen.text(l, x, b.y(t.value) + size * (0.35 + (k - (lines.length - 1) / 2) * 1.1), { anchor: 'end', room: W * 0.42 }))
    })
    q.xTitle.forEach((l, k) => pen.text(l, (b.left + b.right) / 2, b.bottom + q.titleAt + titleSize * (0.95 + k * 1.2), { size: titleSize, room: b.right - b.left }))
    q.yTitle.forEach((l, k) => pen.text(l, b.left - q.left + inset + titleSize * (0.85 + k * 1.2), (b.top + b.bottom) / 2, { size: titleSize, angle: -90, room: b.bottom - b.top }))
    if (q.y2 && !f.y2!.bare) {
      const x = b.right + size * 0.45 + out
      q.y2.ticks.forEach((t, j) => {
        if (q.y2!.shown[j]) pen.text(q.y2!.lines[j][0], x, b.y2(t.value) + size * 0.35, { anchor: 'start', room: W * 0.42 })
      })
      q.y2Title.forEach((l, k) => pen.text(l, x + widestOf(q.y2!) + size * 0.4 + titleSize * (0.85 + k * 1.2), (b.top + b.bottom) / 2, { size: titleSize, angle: -90, room: b.bottom - b.top }))
    }
    if (q.bar) drawBar(pen, f.bar!, q.bar, b)
    for (const [name, axis] of [['X', f.x], ['Y', f.y], ['right Y', f.y2], ['colour', f.bar?.axis]] as const) if (axis && !axis.bare && !(name === 'colour' && f.bar!.counts && axis.title)) titleFindings(pen, name, axis)
    for (const v of colourFindings(f.entries)) pen.found.push(v)
    if (spot === 'bottom') drawLegend(pen, q.band!, b.left, b.bottom + q.legendAt)
    if (spot === 'right') drawLegend(pen, q.side!, b.right + q.sideAt, b.top)
    const taken: Area[] = []
    const patch = ({ x, y, w, h }: Area) => pen.rect(x - size * 0.25, y - size * 0.1, w + size * 0.5, h + size * 0.2, paper, 0.8)
    if (spot.startsWith('inside')) {
      const { rows, at } = insideLegend(f, spot, b)
      taken.push(at)
      patch(at)
      drawLegend(pen, rows, at.x, at.y)
    }
    const within = placeInset(f, b, pen.busy, taken)
    if (within) {
      pen.rect(within.x - size * 0.2, within.y - size * 0.2, within.w + size * 0.4, within.h + size * 0.4, paper)
      const small = f.inset!.draw(within.w, within.h)
      // An inset leaves out titles and points on purpose. Its text and lines are still measured.
      small.found = []
      pen.embed(small, within.x, within.y)
    }
    for (const { at, lines } of placeBoxes(f, b, pen.busy, taken)) {
      patch(at)
      lines.forEach((t, k) => pen.text(t, at.x, at.y + size * (0.95 + k * 1.2), { anchor: 'start', room: at.w + 0.01 }))
    }
  }

  function drawBar(pen: Pen, bar: ColourBar, q: NonNullable<Plan['bar']>, b: Pick<Box, 'right' | 'top' | 'bottom'>) {
    const left = b.right + q.at, tall = b.bottom - b.top
    const at = scale(bar.axis, b.bottom, b.top)
    const parts = 64, step = tall / parts
    const value = scaleBack(bar.axis)
    // Each step reaches under the next, so that no seam shows between them.
    for (let i = 0; i < parts; i++) {
      const top = b.bottom - (i + 1) * step
      pen.rect(left, top, q.wide, i ? Math.min(step * 1.5, b.bottom - top) : step, bar.color(value((i + 0.5) / parts)))
    }
    const tip = size * 0.6
    const point = (y: number, way: number, v: number) => pen.parts.push(`<polygon points="${place(left)},${place(y)} ${place(left + q.wide)},${place(y)} ${place(left + q.wide / 2)},${place(y + way * tip)}" fill="${bar.color(v)}" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
    if (bar.over) point(b.top, -1, bar.axis.hi)
    if (bar.under) point(b.bottom, 1, bar.axis.lo)
    pen.parts.push(`<rect x="${place(left)}" y="${place(b.top)}" width="${place(q.wide)}" height="${place(tall)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
    const edge = left + q.wide
    for (const [j, t] of q.labels.ticks.entries()) {
      const y = at(t.value)
      pen.line(edge, y, edge - size * 0.25, y, s.ink)
      if (q.labels.shown[j]) pen.text(q.labels.lines[j][0], edge + size * 0.4, y + size * 0.35, { anchor: 'start' })
    }
    q.title.forEach((l, k) => pen.text(l, edge + size * 0.8 + widestOf(q.labels) + titleSize * (0.85 + k * 1.2), (b.top + b.bottom) / 2, { size: titleSize, angle: -90, room: tall }))
  }
  return { measure, measureBar, drawBar, area, freeSpot, draw, inset, size }
}
export type Engine = ReturnType<typeof engine>

/** A number needs a name and a unit. Dates and names of groups explain themselves. */
function titleFindings(pen: Pen, name: string, axis: Axis) {
  const title = axis.title?.trim()
  if (axis.auto === 'time' || axis.category) return
  if (!title) return pen.tell('problem', 'axis-title', `The ${name} axis has no title.`)
  const bare = title.replace(/ \(\d+ (at or below|below|above|missing).*$/, '')
  if (unitOf(bare).unit || /%|\b(counts?|number|n|ratio|fraction|share|index|score|rank|probability|p.value|year|hour|day|month|percent|quantile)\b/i.test(plainText(bare))) return
  pen.tell('advice', 'unit', `The ${name} axis title “${plainText(bare)}” names no unit. Add it in brackets, or (–) for a number without one.`)
}

/** Where an automatic legend is wanted, and where the figure chose a place itself. */
export const wantedSpot = (f: Frame, s: Style): PublicationLegend => {
  if (!f.entries.length || s.shared) return 'none'
  const spot = s.legend ?? 'auto'
  return spot === 'auto' && f.entries.length === 1 ? 'none' : spot
}

/** Plots of one figure under each other, all as wide as the page. */
export function layout(frames: Frame[], figure: Source, p: Publication, s: Style, type: Type) {
  const pen = new Pen(s, type)
  const plots: PlotArea[] = []
  const { width: W, size } = s
  const aspect = p.aspect ?? { mode: 'free' }
  const { measure, area, freeSpot, draw, inset } = engine(s, type, aspect, W)
  let top = inset
  if (s.title) top = heading(pen, figure, top)

  const keys = frames.map((f) => JSON.stringify(f.entries))
  const same = frames.length > 1 && keys.every((k) => k === keys[0])
  /** Where each legend goes. Automatic ones wait until the data has been laid out. */
  const wanted = frames.map((f, i): PublicationLegend => (same && i ? 'none' : wantedSpot(f, s)))

  function settled(spots: PublicationLegend[]) {
    let pw = W - 6 * size
    let sizes = frames.map((f) => ({ pw, ph: Math.max(pw * 0.7, rowsHeight(f, size)) }))
    let plans: Plan[] = []
    const gaps = size * 1.2 * (frames.length - 1)
    // Labels decide the margins and the margins decide which labels fit. This settles within a few rounds.
    for (let round = 0; round < 4; round++) {
      plans = frames.map((f, i) => measure(f, p.panelLabel ? nextLabel(p.panelLabel, i) : '', spots[i], sizes[i].pw, sizes[i].ph))
      const left = Math.max(...plans.map((q) => q.left)), right = Math.max(...plans.map((q) => q.right))
      pw = W - left - right
      check(pw >= size * 5, 'the printed width leaves no room for the plot')
      const spare = plans.reduce((sum, q) => sum + q.above + q.below, 0) + gaps + top + inset
      sizes = frames.map((f) => {
        const rows = rowsHeight(f, size)
        let ph = shapedHeight(aspect, f, pw)
        if (ph !== undefined) return { pw, ph }
        if (s.height !== undefined) {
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

  // First without the automatic legends, to find a corner the data leaves free.
  const auto = wanted.includes('auto')
  const trial = settled(wanted.map((w) => (w === 'auto' ? 'none' : w)))
  const spots = !auto ? wanted : wanted.map((w, i) => (w === 'auto' ? freeSpot(frames[i], trial.sizes[i]) : w))
  const { plans, sizes } = auto ? settled(spots) : trial

  frames.forEach((f, i) => {
    const q = plans[i]
    const b = area(f, { left: q.left, top: top + q.above }, sizes[i])
    draw(pen, f, q, b, spots[i], top, W)
    if (figure.kind === 'panels') plots.push({ left: b.left, right: b.right, top: b.top, bottom: b.bottom, domain: [f.x.lo, f.x.hi], ...(f.x.reverse ? { reverse: true } : {}) })
    top = b.bottom + q.below + (i + 1 < frames.length ? size * 1.2 : 0)
  })
  if (s.title && figure.source) top = source(pen, figure.source, top)
  return { pen, plots, height: top + inset }
}

export function heading(pen: Pen, figure: Source, top: number) {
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
  if (figure.kind !== 'xy' && figure.kind !== 'distribution' && (figure as AnalysisFigure).options.description) put(figure.options.description!, size, false)
  return top + (title ? size * 0.4 : 0)
}
export function source(pen: Pen, value: string, top: number) {
  const { size, width } = pen.s
  for (const l of wrapText(value, width - 4, pen.type)) {
    top += size * 1.2
    pen.text(l, 2, top, { anchor: 'start', room: width - 4 })
  }
  return top + size * 0.3
}

function border(pen: Pen, f: Frame, q: Pick<Plan, 'x' | 'y' | 'y2'>, b: Box, tick: number) {
  const { s } = pen
  if (s.frame === 'box')
    pen.parts.push(`<rect x="${place(b.left)}" y="${place(b.top)}" width="${place(b.right - b.left)}" height="${place(b.bottom - b.top)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  else if (s.frame === 'axes') pen.parts.push(`<path d="M${place(b.left)} ${place(b.top)}V${place(b.bottom)}H${place(b.right)}${f.y2 ? 'V' + place(b.top) : ''}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  if (!tick) return
  const way = s.ticks === 'in' ? 1 : -1
  const mirror = s.frame === 'box' && s.ticks === 'in'
  const at = (axis: Axis, values: number[], long: number, vertical: boolean) => {
    if (axis.category) return
    for (const v of values) {
      if (vertical) {
        const y = b.y(v)
        pen.line(b.left, y, b.left + way * long, y, s.ink)
        if (mirror && !f.y2) pen.line(b.right, y, b.right - long, y, s.ink)
      } else {
        const x = b.x(v)
        pen.line(x, b.bottom, x, b.bottom - way * long, s.ink)
        if (mirror) pen.line(x, b.top, x, b.top + long, s.ink)
      }
    }
  }
  const values = (ticks: Tick[]) => ticks.map((t) => t.value)
  at(f.x, values(q.x.ticks), tick, false)
  at(f.y, values(q.y.ticks), tick, true)
  if (s.minor || f.x.log || f.x.auto) at(f.x, q.x.minor ?? minorTicks(f.x, q.x.ticks), tick * 0.55, false)
  if (s.minor || f.y.log) at(f.y, q.y.minor ?? minorTicks(f.y, q.y.ticks), tick * 0.55, true)
  if (!f.y2 || !q.y2) return
  const right = (vs: number[], long: number) => { for (const v of vs) pen.line(b.right, b.y2(v), b.right - way * long, b.y2(v), s.ink) }
  right(values(q.y2.ticks), tick)
  if (s.minor || f.y2.log) right(q.y2.minor ?? minorTicks(f.y2, q.y2.ticks), tick * 0.55)
}
