import { labelBody, shownLength, outlinedLabel, type ReportFont, check, escape, frameOptions, label, number, px, readStyle, record, renderSeriesLine, reportLimits, seriesStyle } from './report-core.js'
import type { FrameOptions, Point, SeriesStyle } from './report-core.js'
import { plainText } from './rich-text.js'
import { readPublication, type Publication } from './publication.js'

export interface DistributionSeries extends SeriesStyle {
  edges: number[]
  values: number[]
}
export interface DistributionChart {
  kind: 'distribution'
  version: 1
  source?: string
  publication?: Publication
  series: DistributionSeries[]
  options: FrameOptions & {
    view: 'bins' | 'cumulative'
    /** Percent values use a 100% cumulative scale, including a rounding allowance. */
    percent?: boolean
    /** Accessible name if the host prints the visible title in a separate caption. */
    description?: string
  }
}

export function readDistribution(input: unknown): DistributionChart {
  const data = record(input)
  check(data.kind === 'distribution' && data.version === 1, 'unsupported distribution format')
  const raw = record(data.options)
  check(raw.view === 'bins' || raw.view === 'cumulative', 'unknown distribution view')
  const options: DistributionChart['options'] = { ...frameOptions(raw), view: raw.view }
  if (raw.percent !== undefined) {
    check(typeof raw.percent === 'boolean', 'invalid percent option')
    options.percent = raw.percent
  }
  if (raw.description !== undefined) options.description = label(raw.description)
  for (const v of [options.xMin, options.xMax, options.yMax])
    check(v === undefined || v >= 1e-100, 'expected positive axis bounds')
  check(options.xMin === undefined || options.xMax === undefined || options.xMin < options.xMax, 'invalid X range')
  check(Array.isArray(data.series) && data.series.length && data.series.length <= reportLimits.series, 'invalid series count')
  let count = 0
  const series = data.series.map((item): DistributionSeries => {
    const s = record(item)
    check(Array.isArray(s.values) && s.values.length && (count += s.values.length) <= reportLimits.points, 'invalid bin count')
    check(Array.isArray(s.edges) && s.edges.length === s.values.length + 1, 'expected one more edge than values')
    const edges = Array.from(s.edges, (v, i) => {
      check(number(v) && v >= 1e-100 && (!i || v > (s.edges as number[])[i - 1]), 'edges must be positive and increasing')
      return v
    })
    const values = Array.from(s.values, v => {
      check(number(v) && v >= 0, 'bin values must be finite and nonnegative')
      return v
    })
    return { ...readStyle(s), edges, values }
  })
  check(series.some(s => !s.hidden), 'show at least one series')
  const result: DistributionChart = { kind: 'distribution', version: 1, options, series }
  if (data.source !== undefined) result.source = label(data.source)
  if (data.publication !== undefined) result.publication = readPublication(data.publication, 'distribution')
  return result
}

/** Cumulative totals belong to upper boundaries. A bin itself is centred in log space. */
export function distributionPoints({ edges, values }: DistributionSeries, view: 'bins' | 'cumulative'): Point[] {
  if (view === 'bins') return values.map((v, i) => [Math.sqrt(edges[i] * edges[i + 1]), v])
  let sum = 0
  const points: Point[] = [[edges[0], 0]]
  values.forEach((v, i) => points.push([edges[i + 1], sum += v]))
  return points
}

function logTicks(low: number, high: number) {
  const ticks: { value: number; tier: number }[] = []
  for (let power = Math.floor(Math.log10(low)); power <= Math.ceil(Math.log10(high)); ++power) {
    for (let digit = 1; digit < 10; ++digit) {
      const value = Number((digit * 10 ** power).toPrecision(12))
      if (value >= low * (1 - 1e-9) && value <= high * (1 + 1e-9))
        ticks.push({ value, tier: digit === 1 ? 0 : digit === 2 || digit === 5 ? 1 : 2 })
    }
  }
  const level = [0, 1].find(n => ticks.filter(t => t.tier <= n).length >= 2) ?? 2
  const major = ticks.filter(t => t.tier <= level).map(t => t.value)
  const minor = ticks.filter(t => t.tier > level && t.value > low && t.value < high).map(t => t.value)
  return { major: major.length ? major : [low, high], minor }
}

function yScale(peak: number, limit?: number) {
  const target = limit ?? peak
  if (target <= 0) return { ceiling: 1, ticks: [0, 0.5, 1] }
  const rough = Math.max(1e-102, target / 5)
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(k => k * unit).find(v => v >= rough) ?? unit * 10
  const ceiling = limit ?? Math.max(1, Math.ceil(target / step - 1e-9)) * step
  const ticks = Array.from({ length: 1 + Math.floor(ceiling / step + 1e-9) }, (_, i) => i * step)
  return { ceiling, ticks }
}

export function project(chart: DistributionChart) {
  const o = chart.options
  let min = Infinity, max = 0, occupiedMin = Infinity, occupiedMax = 0, peak = 0
  const curves = chart.series.flatMap((s, i) => {
    if (s.hidden) return []
    const centres = distributionPoints(s, 'bins')
    for (const [x, y] of centres) {
      min = Math.min(min, x)
      max = Math.max(max, x)
      if (y > 0) {
        occupiedMin = Math.min(occupiedMin, x)
        occupiedMax = Math.max(occupiedMax, x)
      }
    }
    const points = o.view === 'bins' ? centres : distributionPoints(s, o.view)
    for (const [, v] of points) peak = Math.max(peak, v)
    return [{ name: s.name, ...seriesStyle(s, i), points }]
  })
  // Both views share one domain. Leave half a decade on either side of occupied bins.
  if (occupiedMax) {
    min = Math.max(min, occupiedMin / Math.sqrt(10))
    max = Math.min(max, occupiedMax * Math.sqrt(10))
  }
  if (min === max) {
    min /= Math.sqrt(10)
    max *= Math.sqrt(10)
  }
  const low = o.xMin ?? min, high = o.xMax ?? max
  const start = Math.log10(low), span = Math.log10(high) - start
  check(span > 0, 'the selected log range has no width')
  const percent = o.view === 'cumulative' && o.percent && peak <= 100.5
  return {
    curves, low, high, xTicks: logTicks(low, high), ...yScale(percent ? 100 : peak, o.yMax),
    position: (v: number) => (Math.log10(v) - start) / span,
  }
}

/** Standalone vector artwork with a positive logarithmic abscissa and zero-based ordinate. */
export function renderDistributionSvg(input: unknown, face?: ReportFont): string {
  const chart = readDistribution(input)
  const o = chart.options
  const { curves, xTicks, ticks, ceiling, position } = project(chart)
  const w = o.width
  const ink = '#1a1a19', axis = o.axisColor ?? '#000000', grid = '#e4e3df'
  const tick = o.tickLabelSize ?? 14, font = o.axisTitleSize ?? 16
  const longest = Math.max(...curves.map(c => shownLength(c.name)))
  const below = o.legend === 'bottom', side = o.legend === 'right'
  const capacity = Math.min(5, Math.max(1, Math.floor((w - 74) / (46 + longest * 6.8))))
  const rows = below ? Math.ceil(curves.length / capacity) : 1
  const height = o.height + 18 * (rows - 1)
  const tickBaseline = 6 + tick * 0.92
  const titleBaseline = tickBaseline + 6 + font * 0.92
  const growth = Math.max(0, titleBaseline - 36)
  const offset = Math.max(42, 9 + tick * 0.55 * 3 + 4 + font * 0.25)
  const top = o.title ? 42 : 18, left = Math.max(58, Math.ceil(offset + font * 0.8 + 6))
  const bottom = o.height - (below ? 74 : 50) - growth
  const perColumn = Math.max(1, Math.floor((bottom - top - 8) / 18))
  const columns = Math.ceil(curves.length / (side ? perColumn : rows))
  const reserve = side ? Math.min(columns * Math.min(w * 0.4, 42 + longest * 6.8), w * 0.66 - 58) : 0
  const right = w - 16 - reserve
  const x = (v: number) => left + position(v) * (right - left)
  const y = (v: number) => bottom - v / ceiling * (bottom - top)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}" role="img">`,
    `<title>${escape(plainText(o.title || o.description || 'Distribution'))}</title>`,
    o.description ? `<desc>${escape(o.description)}</desc>` : '',
    `<rect width="${w}" height="${height}" fill="#ffffff"/><g font-family="Times New Roman, Times, serif" font-size="13">`,
  ]
  function line(a: number, b: number, c: number, d: number, stroke = axis, weight = 1, extra = '') {
    parts.push(`<line x1="${px(a)}" y1="${px(b)}" x2="${px(c)}" y2="${px(d)}" stroke="${stroke}" stroke-width="${weight}"${extra}/>`)
  }
  function text(a: number, b: number, value: string, size: number, anchor = 'middle', fill = axis) {
    if (face) {
      parts.push(outlinedLabel(face, value, size, a, b, fill, Infinity, false, anchor))
      return
    }
    parts.push(`<text x="${px(a)}" y="${px(b)}" text-anchor="${anchor}" font-size="${size}" fill="${fill}">${labelBody(value, size)}</text>`)
  }
  if (o.title) text(w / 2, 18, o.title, 15, 'middle', ink)
  if (o.grid) {
    for (const v of xTicks.minor) line(x(v), top, x(v), bottom, grid, 0.5)
    for (const v of xTicks.major) line(x(v), top, x(v), bottom, grid)
    for (const v of ticks) line(left, y(v), right, y(v), grid)
  }
  line(left, bottom, right, bottom)
  line(left, top, left, bottom)
  for (const v of xTicks.minor) line(x(v), bottom, x(v), bottom + 3)
  for (const v of xTicks.major) {
    line(x(v), bottom, x(v), bottom + 6)
    text(x(v), bottom + tickBaseline, String(v), tick)
  }
  for (const v of ticks) {
    line(left - 6, y(v), left, y(v))
    text(left - 9, y(v) + tick * 0.31, String(Number(v.toPrecision(12))), tick, 'end')
  }
  if (o.xLabel) text((left + right) / 2, bottom + titleBaseline, o.xLabel, font)
  if (o.yLabel && face) parts.push(outlinedLabel(face, o.yLabel, font, left - offset, (top + bottom) / 2, axis, bottom - top, true))
  else if (o.yLabel) parts.push(`<text transform="translate(${px(left - offset)} ${px((top + bottom) / 2)}) rotate(-90)" text-anchor="middle" font-size="${font}" fill="${axis}">${labelBody(o.yLabel, font)}</text>`)
  for (const c of curves) {
    const points = c.points.map(([a, b]): Point => [x(a), y(b)])
    if (points.length === 1) {
      const [a, b] = points[0]
      if (a >= left && a <= right && b >= top && b <= bottom)
        parts.push(`<circle cx="${px(a)}" cy="${px(b)}" r="2" fill="${c.color}"/>`)
    } else parts.push(renderSeriesLine(points, { left, right, top, bottom }, c.color, c.dash))
  }
  if (below || side) curves.forEach(({ name, color, dash }, i) => {
    const a = side ? right + 16 + Math.floor(i / perColumn) * (reserve / columns) : left + (i % columns) * ((right - left) / columns)
    const b = side ? top + 8 + (i % perColumn) * 18 : bottom + 48 + growth + Math.floor(i / columns) * 18
    line(a, b, a + 22, b, color, 2, ' stroke-linecap="round"' + (dash ? ` stroke-dasharray="${dash}"` : ''))
    if (face) parts.push(outlinedLabel(face, name, 13, a + 28, b + 4, ink, (side ? reserve : right - left) / columns - 32, false, 'start'))
    else parts.push(`<text x="${px(a + 28)}" y="${px(b + 4)}" fill="${ink}">${labelBody(name, 13)}</text>`)
  })
  return parts.join('') + '</g></svg>'
}
