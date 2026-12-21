import { outlinedLabel, type ReportFont, check, escape, frameOptions, label, number, px, readStyle, record, renderSeriesLine, reportLimits, seriesStyle } from './report-core.js'
import type { FrameOptions, Point, SeriesStyle } from './report-core.js'

export interface XYSeries extends SeriesStyle { points: Point[] }
export interface XYChart {
  kind: 'xy'
  version: 1
  source?: string
  series: XYSeries[]
  options: FrameOptions & {
    view: 'line' | 'scatter' | 'bar'
    yMin?: number
    categories?: string[]
    dataLabels?: boolean
    yStep?: number
    yFormat?: 'percent' | 'currency' | 'number'
  }
}

/** Read untrusted JSON into a fresh spec. A bad measurement rejects the entire series and chart. */
export function readXYChart(input: unknown): XYChart {
  return parseChart(input).spec
}

function parseChart(input: unknown) {
  const data = record(input)
  check(data.kind === 'xy' && data.version === 1, 'unsupported chart kind or version')
  const raw = record(data.options)
  const { view } = raw
  check(view === 'line' || view === 'scatter' || view === 'bar', 'unknown view')
  const options: XYChart['options'] = { ...frameOptions(raw), view }
  if (raw.categories !== undefined) {
    check(view === 'bar' && Array.isArray(raw.categories) && raw.categories.length > 0 && raw.categories.length <= 64,
      'categories require 1 to 64 bar labels')
    options.categories = raw.categories.map(label)
    check(options.categories.every(v => v.trim()) && new Set(options.categories).size === options.categories.length,
      'categories must be nonempty and unique')
    check(options.xMin === undefined && options.xMax === undefined, 'categories define the horizontal range')
  }
  if (raw.dataLabels !== undefined) {
    check(view === 'bar' && typeof raw.dataLabels === 'boolean', 'data labels require bars')
    options.dataLabels = raw.dataLabels
  }
  if (raw.yStep !== undefined) {
    check(number(raw.yStep) && raw.yStep > 0, 'invalid yStep')
    options.yStep = raw.yStep
  }
  if (raw.yFormat !== undefined) {
    check(raw.yFormat === 'number' || raw.yFormat === 'percent' || raw.yFormat === 'currency', 'invalid yFormat')
    options.yFormat = raw.yFormat
  }
  if (raw.yMin !== undefined) {
    check(number(raw.yMin), 'invalid yMin')
    options.yMin = raw.yMin
  }
  check(Array.isArray(data.series) && data.series.length > 0 && data.series.length <= reportLimits.series, 'invalid series count')
  let count = 0
  const series = data.series.map((item, i): XYSeries => {
    const s = record(item)
    check(Array.isArray(s.points) && s.points.length > 0 && (count += s.points.length) <= reportLimits.points, 'missing or too many points')
    const points = s.points.map((p, j): Point => {
      check(Array.isArray(p) && p.length === 2 && number(p[0]) && number(p[1]), 'invalid point ' + (j + 1) + ' in series ' + (i + 1))
      if (options.categories) check(Number.isInteger(p[0]) && p[0] >= 0 && p[0] < options.categories.length, 'invalid category index')
      return [p[0], p[1]]
    })
    return { ...readStyle(s), points }
  })
  const spec: XYChart = { kind: 'xy', version: 1, series, options }
  if (data.source !== undefined) spec.source = label(data.source)
  return { spec, domain: ranges(spec) }
}

function ranges({ series, options: o }: XYChart) {
  const visible = series.filter(s => !s.hidden)
  check(visible.length, 'show at least one series')
  const xs = new Set<number>()
  let low = Infinity, high = -Infinity
  for (const s of visible) {
    const seen = new Set<number>()
    for (const [x, y] of s.points) {
      if (o.view === 'bar') {
        check(!seen.has(x), 'bar positions must be unique within each series')
        seen.add(x)
      }
      xs.add(x)
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
  }
  if (o.categories) o.categories.forEach((_, i) => xs.add(i))
  const sorted = [...xs].sort((a, b) => a - b)
  let gap = Infinity
  for (let i = 1; i < sorted.length; i++) gap = Math.min(gap, sorted[i] - sorted[i - 1])
  if (!Number.isFinite(gap)) gap = 1
  const pad = o.view === 'bar' ? gap / 2 : 0
  const axis = (a: number, b: number, min?: number, max?: number) => {
    const delta = a === b ? Math.max(1, Math.abs(a) * 0.05) : 0
    const from = min ?? a - delta, to = max ?? b + delta
    check(to > from && to - from > 1e-100, 'axis maximum must exceed minimum')
    return [from, to]
  }
  const [x0, x1] = axis(sorted[0] - pad, sorted.at(-1)! + pad, o.xMin, o.xMax)
  const [y0, y1] = axis(o.view === 'bar' ? Math.min(0, low) : low, o.view === 'bar' ? Math.max(0, high) : high, o.yMin, o.yMax)
  if (o.yStep !== undefined) check((y1 - y0) / o.yStep <= 100 && y0 + o.yStep > y0, 'too many ticks')
  return { x0, x1, y0, y1, gap, visible, sorted }
}

/** Draw a versioned report specification as a standalone SVG for preview or rasterization. */
export function renderXYChartSvg(input: unknown, face?: ReportFont): string {
  const { spec: chart, domain } = parseChart(input)
  const { options: o, series } = chart
  const { x0, x1, y0, y1, gap, visible, sorted } = domain
  const { width: w } = o
  const ink = o.axisColor ?? '#000000'
  const tick = o.tickLabelSize ?? 14, font = o.axisTitleSize ?? 16
  const longest = Math.max(...visible.map(s => s.name.length))
  const side = o.legend === 'right'
  const colWidth = Math.min(side ? w * 0.36 : w - 24, 52 + longest * 7)
  const cols = side ? 1 : Math.min(visible.length, Math.max(1, Math.floor((w - 24) / colWidth)))
  const rows = o.legend === 'none' ? 0 : Math.ceil(visible.length / cols)
  const format = (v: number) => o.yFormat === 'percent' ? v + '%' : o.yFormat === 'currency'
    ? v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' }) : String(v)
  const top = (o.title ? 42 : 20) + (o.dataLabels ? tick : 0)
  const bottom = Math.max(o.height - 36 - font - tick, top + 65)
  const left = Math.min(w / 3, 34 + tick * 3 + font)
  const right = w - 26 - (side ? colWidth : 0)
  const h = Math.max(o.height, side ? rows * 21 + top + 16 : bottom + 36 + font + tick + rows * 21)
  if (o.categories) check((right - left) / o.categories.length >= 12, 'chart too narrow for categories')
  const x = (v: number) => left + (v - x0) / (x1 - x0) * (right - left)
  const y = (v: number) => bottom - (v - y0) / (y1 - y0) * (bottom - top)
  const box = { top, right, bottom, left }
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">`,
    `<title>${escape(o.title || [o.yLabel, o.xLabel].filter(Boolean).join(' vs ') || visible[0].name)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/><g fill="${ink}" font-family="Arial,sans-serif" text-anchor="middle">`,
  ]
  function text(cx: number, cy: number, value: string, size: number, space: number, rotate = false) {
    if (face) {
      svg.push(outlinedLabel(face, value, size, cx, cy, ink, space, rotate))
      return
    }
    const fit = value.length * size * 0.6 > space ? ` textLength="${px(space)}" lengthAdjust="spacingAndGlyphs"` : ''
    svg.push(`<text transform="translate(${px(cx)} ${px(cy)})${rotate ? ' rotate(-90)' : ''}" font-size="${size}"${fit}>${escape(value)}</text>`)
  }
  if (o.title) text(w / 2, 24, o.title, 18, w - 24)
  if (o.xLabel) text((left + right) / 2, bottom + tick + font + 15, o.xLabel, font, right - left)
  if (o.yLabel) text(font + 2, (top + bottom) / 2, o.yLabel, font, bottom - top, true)
  for (const horizontal of [true, false]) {
    const [lo, hi] = horizontal ? [x0, x1] : [y0, y1]
    const steps = Math.max(1, Math.min(6, Math.floor(horizontal ? (right - left) / (tick * 5) : (bottom - top) / (tick * 1.8))))
    // Label bar centres when the readings fit without collisions.
    const centres = horizontal && o.view === 'bar' ? sorted.filter(v => v >= lo && v <= hi) : []
    const values = !horizontal && o.yStep
      ? Array.from({ length: Math.floor((hi - lo) / o.yStep + 1e-9) + 1 }, (_, i) => lo + i * o.yStep!)
      : horizontal && o.categories ? centres : centres.length && (centres.length === 1 || gap / (hi - lo) * (right - left) >= 52)
      ? centres
      : Array.from({ length: steps + 1 }, (_, i) => lo + (hi - lo) * (i / steps))
    let precision = 5
    while (precision < 17 && new Set(values.map(v => v.toPrecision(precision))).size !== values.length) precision++
    for (const v of values) {
      const label = String(Number(v.toPrecision(precision)))
      if (horizontal) {
        const cx = px(x(v))
        if (o.grid) svg.push(`<line x1="${cx}" x2="${cx}" y1="${top}" y2="${bottom}" stroke="#dddddd"/>`)
        const slot = (right - left) / (o.categories?.length ?? steps)
        text(x(v), bottom + tick + 6, o.categories?.[v] ?? label, tick, o.categories ? slot - 4 : Math.min(48, slot - 4))
      } else {
        const cy = px(y(v))
        if (o.grid) svg.push(`<line x1="${left}" x2="${right}" y1="${cy}" y2="${cy}" stroke="#dddddd"/>`)
        text((left + font + 3) / 2, y(v) + tick / 3, format(Number(label)), tick, left - font - 12)
      }
    }
  }
  svg.push(`<path d="M${left} ${top}V${bottom}H${right}" stroke="${ink}" fill="none"/>`)
  if (o.view === 'bar' && y0 < 0 && y1 > 0)
    svg.push(`<line x1="${left}" x2="${right}" y1="${px(y(0))}" y2="${px(y(0))}" stroke="${ink}"/>`)
  const clampY = (v: number) => Math.max(top, Math.min(bottom, y(v)))
  const bar = Math.min(70, 0.8 * gap / (x1 - x0) * (right - left)) / visible.length
  let marks = 0
  visible.forEach((s, i) => {
    const slot = series.indexOf(s)
    const { color, dash } = seriesStyle(s, slot)
    const points = s.points.map(([a, b]): Point => [x(a), y(b)])
    if (o.view === 'line' && points.length > 1) {
      const path = renderSeriesLine(points, box, color, dash)
      if (path) { svg.push(path); marks++ }
    } else if (o.view === 'bar') {
      for (const [a, b] of s.points) {
        const start = x(a) + (i - visible.length / 2) * bar
        const l = Math.max(left, start), r = Math.min(right, start + bar)
        if (r <= l) continue
        const base = clampY(0), end = clampY(b)
        svg.push(`<rect x="${l}" y="${Math.min(base, end)}" width="${r - l}" height="${Math.abs(base - end)}" fill="${color}"/>`)
        if (o.dataLabels && b >= y0 && b <= y1) {
          const cy = b < 0 && end + tick + 4 < bottom ? end + tick + 4 : end - 6
          text((l + r) / 2, cy, format(b), tick, r - l)
        }
        marks++
      }
    } else {
      for (const [cx, cy] of points) {
        if (cx < left || cx > right || cy < top || cy > bottom) continue
        svg.push(`<circle cx="${px(cx)}" cy="${px(cy)}" r="3" fill="${color}"/>`)
        marks++
      }
    }
    if (!rows) return
    const lx = side ? right + 14 : (w - cols * colWidth) / 2 + (i % cols) * colWidth
    const ly = (side ? top + 8 : bottom + font + tick + 37) + Math.floor(i / cols) * 21
    const style = dash && o.view === 'line' ? ` stroke-dasharray="${dash}"` : ''
    svg.push(`<line x1="${lx}" x2="${lx + 22}" y1="${ly}" y2="${ly}" stroke="${color}" stroke-width="3"${style}/>`)
    text(lx + 26 + Math.min(colWidth - 34, s.name.length * 7) / 2, ly + 4, s.name, 12, colWidth - 34)
  })
  check(marks, 'no measurements inside the selected range')
  return svg.join('') + '</g></svg>'
}
