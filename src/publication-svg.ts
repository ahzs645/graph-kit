/** Artwork for a printed page. One point is one SVG unit, so type and line sizes hold at the printed width.
 * Every kind of figure is described as panels with two axes and drawn by the same code. */
import type { Bins, Extent, Grid, Matrix, Panels, PlainFigure, Radar } from './analysis.js'
import { gradeBar, limits, traceRuns } from './analysis-svg.js'
import { numbers, reach, together, type Axis, type Reach } from './print-axes.js'
import { layoutGrid } from './print-grid.js'
import { corner4, drawLegend, engine, heading, layout, legendRows, source, type ColourBar, type Entry, type Frame } from './print-layout.js'
import { colorScale, textOn } from './report-color.js'
import { nText, splitChart } from './report-split.js'
import { paper, Pen, place, pt, styleOf, uprights, whisker, type Source, type Style } from './print-pen.js'
import { referenceLines, xyFrame } from './print-xy.js'
import type { PlotArea } from './profile.js'
import { isPublication, pageSettings, publicationTarget, type Publication } from './publication.js'
import { check, escape, niceRange, type Point, type ReportFont } from './report-core.js'
import { project, type DistributionChart } from './report-distribution.js'
import { colourFindings, pageFindings, sortFindings, type CheckOptions, type Finding } from './report-check.js'
import { boxFrame } from './print-box.js'
import { textWidth, wrapText, type Type } from './report-text.js'
import { needsPrint } from './report-xy.js'
import { plainText } from './rich-text.js'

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
    const xAxis: Axis = { lo: domain[0], hi: domain[1], title: index === seen.length - 1 ? a.xLabel : undefined, reverse: !!a.xReverse, fixed: a.ticks?.filter((t) => t.value >= domain[0] && t.value <= domain[1]) }
    const graded = visible.some((v) => v.grades)
    const strip = graded ? s.size * 2.4 : 0
    const on = p.grid ? p.grid === 'major' : p.preset !== 'journal' && a.grid !== false
    return {
      heading: panel.yLabel !== undefined ? panel.label : undefined,
      x: xAxis,
      y: { lo: yd[0], hi: yd[1], title, reverse: !!panel.yReverse },
      shape: p.preset === 'journal' ? (seen.length > 1 ? 2 : 1.5) : seen.length > 1 ? 934 / 164 : 934 / 288,
      grid: { x: p.grid ? on : p.preset !== 'journal' && !!a.verticalGrid, y: on },
      strip,
      entries: a.legend === false && !p.legend ? [] : [
        ...short.map(({ v, runs, dash, dots }): Entry => ({
          label: [v.name, v.band].filter(Boolean).join(', '),
          color: v.color!, dash, shape: v.marker, open: v.open,
          mark: v.bandOnly ? 'fill' : v.marksOnly ? 'dot' : 'line', ...(v.bandOnly && v.hatch ? { hatch: v.hatch } : {}),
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
            const shape = [...run.map((t) => at(t.x, t.range![0])), ...run.map((t) => at(t.x, t.range![1])).reverse()]
            if (run.length > 1) pen.area(shape, v.color!, v.bandOnly ? 0.3 : 0.18)
            if (run.length > 1 && v.hatch) pen.hatch(shape, v.color!, v.hatch)
            if (run.length === 1) pen.path(run[0].range!.map((y) => at(run[0].x, y)), b, v.color!, s.line * 2)
          }
        }
        refs.draw(b, pen, xAxis, { lo: yd[0], hi: yd[1] })
        for (const g of guides) pen.path([at(domain[0], g.value), at(domain[1], g.value)], b, g.color!, s.rule, g.dashed ? pen.dash('6 4') : '')
        if (a.marker != null && a.marker >= domain[0] && a.marker <= domain[1]) pen.line(b.x(a.marker), b.top, b.x(a.marker), b.bottom, s.ink, s.rule, pen.dash('4 3'))
        if (graded) {
          const foot = b.bottom + strip * 0.55
          for (const { v, runs } of short) if (v.grades) for (const run of runs) run.slice(1).forEach((t, i) => {
            const from = run[i]
            if (t.x <= from.x) return
            const h = (gradeBar(((t.y! - from.y!) / (t.x - from.x)) * 100) / 21) * strip * 0.42
            pen.rect(Math.min(b.x(from.x), b.x(t.x)), foot - Math.max(0, h), Math.abs(b.x(t.x) - b.x(from.x)), Math.abs(h), v.color!, 0.48)
          })
          pen.line(b.left, foot, b.right, foot, s.ink)
        }
        // Lines first, so that no line crosses the marks of another series.
        for (const { v, runs, dash } of short) for (const run of runs) {
          const points = run.map((t) => at(t.x, t.y!))
          const shape: Point[] = [[points[0][0], b.bottom], ...points, [points[points.length - 1][0], b.bottom]]
          if (v.area && run.length > 1) pen.area(shape, v.color!, 0.14)
          if (v.area && run.length > 1 && v.hatch) pen.hatch(shape, v.color!, v.hatch)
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
        const off = visible.reduce((n, v) => n + v.points.filter((t) => t.y !== null && t.x >= domain[0] && t.x <= domain[1] && (t.y < yd[0] || t.y > yd[1])).length, 0)
        if (off) pen.tell('problem', 'outside', `${off} observations lie outside the Y axis and are not shown. Widen the limits, or say so in the caption.`)
        if (!values.length) pen.text('No observations', (b.left + b.right) / 2, (b.top + b.bottom) / 2)
        uprights(pen, b, a.markers ?? [])
      },
    }
  })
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
    y: { lo: 0, hi: high, title: 'Count' + (a.showN ? ` (${nText([a.bins.reduce((n, v) => n + v.count, a.below + a.above)])})` : '') },
    shape: p.preset === 'journal' ? 1.5 : 934 / 300, entries: [], grid: { x: false, y: p.grid ? p.grid === 'major' : p.preset !== 'journal' },
    paint(b, pen) {
      for (const bin of a.bins) if (bin.count) if (a.hatch) pen.hatched(corner4(b.x(bin.from), b.y(bin.count), b.x(bin.to) - b.x(bin.from), b.bottom - b.y(bin.count)), bin.color!, a.hatch)
      else pen.rect(b.x(bin.from), b.y(bin.count), b.x(bin.to) - b.x(bin.from), b.bottom - b.y(bin.count), bin.color!, 1, a.bins.length > 80 ? '' : s.ink)
      uprights(pen, b, (a.markers ?? []).map((m) => ({ value: m.value, label: m.label })))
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
  const values = a.cells.flat().filter((v): v is number => v !== null)
  const [lo, hi] = limits(values)
  const printed = a.showValues !== false
  // Rounded to zero, a small negative number has no minus sign.
  const text = (v: number) => (a.decimals === undefined ? String(Number(v.toPrecision(4))) : v.toFixed(a.decimals).replace(/^-(?=[0.]*$)/, ''))
  const show = (v: number | null) => (v === null ? '—' : text(v).replace('-', '−'))
  const colours = a.colorScale && colorScale(a.colorScale, values)
  const lines = size * (rows.some((r) => r.length > 1) ? 2.5 : 1.7)
  let cell = (W - left - 1) / a.columns.length, tall = lines
  // The bar takes its room from the cells, and their height settles which of its numbers fit.
  const sheet = engine(s, pen.type, { mode: 'free' }, W)
  let bar: ColourBar | undefined, plan: ReturnType<typeof sheet.measureBar> | undefined
  if (colours && a.colorScale!.bar !== false) bar = {
    axis: { lo: colours.lo, hi: colours.hi, title: a.colorScale!.label ?? a.unit, ...(colours.log ? { log: true, auto: 'decades' as const } : {}) },
    color: colours.color, under: colours.under, over: colours.over,
  }
  if (colours) for (let round = 0; round < 3; round++) {
    if (bar) plan = sheet.measureBar(bar, tall * a.rows.length)
    cell = (W - left - 1 - (plan?.end ?? 0)) / a.columns.length
    // Close to square, as such tables of a method against itself usually are.
    tall = Math.max(lines, Math.min(cell, size * 4))
  }
  const right = left + cell * a.columns.length
  const widest = printed ? Math.max(...a.cells.flat().map((v) => textWidth(show(v), pen.type))) : size * 1.4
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
  const start = top
  a.cells.forEach((row, i) => {
    rows[i].forEach((l, k) => pen.text(l, left - size * 0.5, top + tall / 2 + size * (0.35 + (k - (rows[i].length - 1) / 2) * 1.1), { anchor: 'end', room: W * 0.32 }))
    row.forEach((v, j) => {
      if (colours) {
        // Each cell reaches under the next, so that no seam shows between them.
        const fill = v === null ? '#f0f1f3' : colours.color(v)
        pen.rect(left + j * cell, top, cell + (j < row.length - 1 ? 0.3 : 0), tall + (i < a.cells.length - 1 ? 0.3 : 0), fill)
        if (printed || v === null) pen.text(show(v), left + (j + 0.5) * cell, top + tall / 2 + size * 0.35, { fill: textOn(fill), room: cell - 1 })
        return
      }
      const share = v === null ? 0 : (v - lo) / (hi - lo)
      pen.rect(left + j * cell, top, cell, tall, v === null ? '#f0f1f3' : '#025452', v === null ? 1 : Number((0.06 + 0.94 * share).toFixed(3)))
      if (printed || v === null) pen.text(show(v), left + (j + 0.5) * cell, top + tall / 2 + size * 0.35, { fill: share > 0.52 ? '#ffffff' : s.ink, room: cell - 1 })
    })
    top += tall
  })
  pen.parts.push(`<rect x="${place(left)}" y="${place(start)}" width="${place(right - left)}" height="${place(top - start)}" fill="none" stroke="${s.ink}" stroke-width="${place(s.rule)}"/>`)
  if (bar && plan) {
    sheet.drawBar(pen, bar, plan, { right, top: start, bottom: top })
    top += size * 0.35 + (bar.under ? size * 0.3 : 0)
  }
  const gone = values.length < a.cells.flat().length
  if (!bar || gone) for (const l of wrapText(bar ? '— missing' : a.unit + (gone ? ' (— missing)' : ''), colours ? right - left : W - left, pen.type)) {
    top += size * 1.25
    pen.text(l, colours ? (left + right) / 2 : (left + W) / 2, top, { room: colours ? right - left : W - left })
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
  for (const v of colourFindings(entries)) pen.found.push(v)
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
  isPublication(figure.publication) || figure.kind === 'grid' ||
  (figure.kind === 'xy' && needsPrint(figure)) ||
  (figure.kind === 'box' && (!!figure.whiskers || !!figure.colors || !!figure.labelTitle || !!figure.scale || !!figure.domain ||
    figure.boxes.some((v) => v.group !== undefined || v.summary?.mean !== undefined || v.summary?.outliers))) ||
  (figure.kind === 'box' && (!!figure.hatches || figure.showN === false || figure.boxes.some((v) => v.color))) ||
  (figure.kind === 'histogram' && (!!figure.hatch || !!figure.showN)) ||
  (figure.kind === 'matrix' && (!!figure.colorScale || figure.showValues === false || figure.decimals !== undefined)) ||
  (figure.kind === 'panels' && (!!figure.xReverse || figure.panels.some((q) => q.yReverse || q.series.some((s) => s.marker || s.open || s.hatch))))

/** The style of a figure, with the place its own options give the legend. */
function styled(figure: PlainFigure, p: Publication): Style {
  const s = styleOf(figure, p)
  // A chart that hides its own legend keeps it hidden, and on screen settings the chart's own place is used.
  if (!p.legend && 'legend' in figure.options) {
    const own = figure.options.legend
    if (own === 'none' || p.preset !== 'journal') s.legend = own
  } else if (!p.legend && p.preset !== 'journal' && figure.kind !== 'xy') s.legend = 'top'
  return s
}
function framesOf(figure: Exclude<PlainFigure, Matrix | Radar>, p: Publication, s: Style, pen: Pen): Frame[] {
  if (figure.kind === 'xy') {
    const frame = xyFrame(figure, p, s, pen), { inset } = figure.options
    if (inset) frame.inset = {
      spot: inset.corner ?? 'auto', width: inset.width ?? 0.4, height: inset.height ?? 0.4,
      draw(width, height) {
        const own: Publication = { ...p, ...inset.chart.publication, showTitle: false, aspect: { mode: 'free' } }
        const size = inset.chart.publication?.fontSizePt ?? s.size * 0.85
        const style: Style = { ...styled(inset.chart, own), width, height, size, titleSize: size, family: s.family, marker: inset.chart.publication?.markerSizePt ?? s.marker * 0.8 }
        try {
          return layout(framesOf(inset.chart, { ...own, panelLabel: undefined }, style, pen), inset.chart, { ...own, panelLabel: undefined }, style, { ...pen.type, size }).pen
        } catch (e) {
          throw new Error(String((e as Error).message).replace('GraphKit: ', 'GraphKit: the inset cannot be drawn, ') + '. Make it larger or its text smaller')
        }
      },
    }
    return [frame]
  }
  return figure.kind === 'distribution' ? [distributionFrame(figure, p, s, pen)]
    : figure.kind === 'panels' ? panelFrames(figure, p, s, pen)
    : figure.kind === 'histogram' ? [histogramFrame(figure, p, s)] : [boxFrame(figure, p, s)]
}

function gridArt(grid: Grid, p: Publication, s: Style, type: Type) {
  return layoutGrid(grid, p, s, type, (figure, limits) => {
    const { heightMm: _h, panelLabel: _l, ...page } = p
    const own: Publication = { ...page, ...figure.publication }
    for (const key of pageSettings) {
      delete own[key]
      if (p[key] !== undefined) Object.assign(own, { [key]: p[key] })
    }
    delete own.panelLabel
    own.showTitle = false
    const { size, titleSize, family } = s
    const style: Style = { ...styled(figure, own), width: s.width, size, titleSize, family }
    if (grid.legend && grid.legend !== 'each') Object.assign(style, { shared: true, legend: 'auto' })
    const pen = new Pen(style, type)
    const art = { p: own, s: style }
    if (figure.kind === 'matrix' || figure.kind === 'radar' || (figure.kind === 'panels' && figure.panels.length > 1))
      return { ...art, block(width) {
        const page = { ...style, width, height: own.heightMm === undefined ? undefined : pt(own.heightMm) }
        const pen = new Pen(page, type)
        if (figure.kind === 'matrix') return { pen, height: matrixArt(figure, own, page, pen) }
        if (figure.kind === 'radar') return { pen, height: radarArt(figure, own, page, pen) }
        return layout(framesOf(figure, own, page, pen), figure, own, page, type)
      } }
    const [frame] = framesOf(withLimits(figure, limits), own, style, pen)
    // Counts and summaries take their range from the figure, so a shared one is set on the axis.
    for (const side of ['x', 'y'] as const) {
      const range = limits?.[side], axis = frame[side]
      if (!range || axis.category || (axis.lo === range[0] && axis.hi === range[1])) continue
      axis.lo = range[0]
      axis.hi = range[1]
      if (figure.kind === 'distribution' && side === 'y') axis.fixed = undefined
    }
    return { ...art, frame }
  })
}
/** The figure at the limits it shares with its neighbours. */
function withLimits<F extends PlainFigure>(figure: F, limits: { x?: Extent; y?: Extent } = {}): F {
  const { x, y } = limits
  if (figure.kind === 'panels') return { ...figure, ...(x ? { domain: x } : {}), ...(y ? { panels: figure.panels.map((q) => ({ ...q, domain: y })) } : {}) }
  if (figure.kind !== 'xy') return figure
  const [across, up] = figure.options.horizontal ? [y, x] : [x, y]
  return { ...figure, options: {
    ...figure.options,
    ...(across && !figure.options.categories ? { xMin: across[0], xMax: across[1] } : {}),
    ...(up ? { yMin: up[0], yMax: up[1] } : {}),
  } }
}

/** Draw a validated figure at its printed size. The SVG says how wide it is in millimetres, and its plain
 * width and height are the same size in CSS pixels. */
export function publicationArtwork(figure: Source, font?: ReportFont) {
  const { pen: _, ...art } = compose(figure, font)
  return art
}
/** Problems of a validated figure at its printed size. */
export function figureFindings(figure: Source, options: CheckOptions, font?: ReportFont): Finding[] {
  const { pen, widthMm } = compose(figure, font)
  const sized = figure.kind === 'grid' || (figure.kind === 'xy' && !!figure.options.split) || figure.publication?.widthMm !== undefined || figure.publication?.preset === 'journal'
  const height = pen.height
  const out = [...pen.found, ...pageFindings(pen.texts, pen.thin, pen.s.width, height, options, sized)]
  if (!sized) out.push({ rule: 'size', level: 'advice', message: `The figure has no printed width, and would take ${Math.round(widthMm)} mm. Choose the journal style or set a width, to check text and lines at that size.` })
  const widths = [...(options.widthsMm ?? [])].sort((a, b) => a - b), most = widths[widths.length - 1]
  if (sized && widths.length && !widths.some((w) => Math.abs(w - widthMm) < 0.5)) {
    const wide = widthMm > most, own = Number(widthMm.toFixed(1))
    out.push({ rule: 'size', level: wide ? 'problem' : 'advice', message: `The figure prints ${own} mm wide, and the journal's columns are ${widths.join(' and ')} mm. ${wide ? 'It will be made smaller, and its text with it.' : 'It may be scaled to fit.'} Set one of these widths.` })
  }
  return sortFindings(out)
}
/** A split chart is drawn as the grid it stands for. */
function splitArt({ grid, notes }: ReturnType<typeof splitChart>, font?: ReportFont): ReturnType<typeof compose> {
  const art = compose(grid, font)
  // The panels are alike, so what holds for several is said once.
  const all = art.pen.found, once = all.filter((v, i) => all.findIndex((o) => o.rule === v.rule && o.message === v.message) === i)
  for (const v of once) if (all.filter((o) => o.rule === v.rule && o.message === v.message).length > 1) delete v.panel
  all.splice(0, all.length, ...once)
  for (const note of notes) art.pen.tell('advice', 'few-readings', note)
  return art
}
function compose(figure: Source, font?: ReportFont): { svg: string; width: number; height: number; widthMm: number; heightMm: number; plots: PlotArea[]; pen: Pen & { height: number } } {
  const p = figure.publication ?? {}
  const s = figure.kind === 'grid' ? styleOf(figure, p) : styled(figure, p)
  const type: Type = { size: s.size, family: s.family, font }
  let pen = new Pen(s, type)
  let height: number
  let plots: PlotArea[] = []
  const split = figure.kind === 'xy' && figure.options.split ? splitChart(figure) : undefined
  if (split) return splitArt(split, font)
  if (figure.kind === 'matrix') height = matrixArt(figure, p, s, pen)
  else if (figure.kind === 'radar') height = radarArt(figure, p, s, pen)
  else if (figure.kind === 'grid') ({ pen, height } = gridArt(figure, p, s, type))
  else ({ pen, plots, height } = layout(framesOf(figure, p, s, pen), figure, p, s, type))
  // Whole CSS pixels for hosts that read the size from the tag. The view box takes up the rounding.
  const wide = Math.round((s.width * 96) / 72)
  const tall = Math.ceil((height * wide) / s.width - 1e-6)
  check(tall <= 7100, 'reduce the number of series or panels')
  const viewHeight = (tall * s.width) / wide
  const mm = (points: number) => Number(((points * 25.4) / 72).toFixed(2))
  const o = figure.options
  const name = o.title || (figure.kind === 'xy' ? [figure.options.yLabel, figure.options.xLabel].filter(Boolean).join(' vs ') : '') || o.description || publicationTarget(figure)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${tall}" viewBox="0 0 ${place(s.width)} ${place(viewHeight)}"${isPublication(p) || figure.kind === 'grid' ? ` data-width-mm="${mm(s.width)}" data-height-mm="${mm(viewHeight)}"` : ''} role="img">` +
    `<title>${escape(plainText(name))}</title>${o.description ? `<desc>${escape(o.description)}</desc>` : ''}` +
    `<rect width="100%" height="100%" fill="${paper}"/><g font-family="${escape(s.family)}">${pen.parts.join('')}</g></svg>`
  return { svg, width: wide, height: tall, widthMm: mm(s.width), heightMm: mm(viewHeight), plots, pen: Object.assign(pen, { height: viewHeight }) }
}
