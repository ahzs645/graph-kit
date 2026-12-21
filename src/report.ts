/** Portable report charts. No DOM, React, font metrics or global renderer state. */
export type Point = [number, number]
export type PlotBox = { left: number; right: number; top: number; bottom: number }
export interface XYSeries {
  name: string
  points: Point[]
  color?: string
  dash?: string
  hidden?: boolean
}
export interface XYChart {
  kind: 'xy'
  version: 1
  source?: string
  series: XYSeries[]
  options: {
    view: 'line' | 'scatter' | 'bar'
    width: number
    height: number
    legend: 'bottom' | 'right' | 'none'
    title?: string
    xLabel?: string
    yLabel?: string
    xMin?: number
    xMax?: number
    yMin?: number
    yMax?: number
    grid?: boolean
    axisColor?: string
    axisTitleSize?: number
    tickLabelSize?: number
  }
}

export const reportColors = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'] as const
export const reportDashes = ['', '6 3', '2 3', '10 3 2 3', '6 3 2 3', '1 3'] as const
export const reportLimits = { series: 32, points: 50000, text: 200 } as const
const hex = /^#[a-f0-9]{6}$/i
const pattern = /^[0-9. ]{0,40}$/
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e100
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error('GraphKit: ' + message)
}
function record(value: unknown): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), 'expected an object')
  return value as Record<string, unknown>
}
function label(value: unknown): string {
  check(typeof value === 'string' && value.length <= reportLimits.text && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(value), 'invalid label or source')
  return value
}
function size(value: unknown, min: number, max: number) {
  check(number(value) && Number.isInteger(value) && value >= min && value <= max, 'invalid size')
  return value
}
function color(value: unknown) {
  check(typeof value === 'string' && hex.test(value), 'expected #rrggbb')
  return value
}

/** Read untrusted JSON into a fresh spec. A bad measurement rejects the entire series and chart. */
export function readChart(input: unknown): XYChart {
  return parseChart(input).spec
}

function parseChart(input: unknown) {
  const data = record(input)
  check(data.kind === 'xy' && data.version === 1, 'unsupported chart kind or version')
  const raw = record(data.options)
  const { view, legend } = raw
  check(view === 'line' || view === 'scatter' || view === 'bar', 'unknown view')
  check(legend === 'right' || legend === 'bottom' || legend === 'none', 'unknown legend position')
  const options: XYChart['options'] = { view, legend, width: size(raw.width, 320, 2400), height: size(raw.height, 200, 1800) }
  for (const key of ['title', 'xLabel', 'yLabel'] as const) {
    if (raw[key] !== undefined) options[key] = label(raw[key])
  }
  for (const key of ['xMin', 'xMax', 'yMin', 'yMax'] as const) {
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
  check(Array.isArray(data.series) && data.series.length > 0 && data.series.length <= reportLimits.series, 'invalid series count')
  let count = 0
  const series = data.series.map((item, i): XYSeries => {
    const s = record(item)
    check(Array.isArray(s.points) && s.points.length > 0 && (count += s.points.length) <= reportLimits.points, 'missing or too many points')
    const points = s.points.map((p, j): Point => {
      check(Array.isArray(p) && p.length === 2 && number(p[0]) && number(p[1]), 'invalid point ' + (j + 1) + ' in series ' + (i + 1))
      return [p[0], p[1]]
    })
    const result: XYSeries = { name: label(s.name), points }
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
  })
  const spec: XYChart = { kind: 'xy', version: 1, series, options }
  if (data.source !== undefined) spec.source = label(data.source)
  return { spec, domain: ranges(spec) }
}

const px = (n: number) => String(Math.round(n * 10) / 10)
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** A line in pixel coordinates for a custom frame. Intersect each segment with the
 * two axis intervals so the exported image needs no SVG ids or clip references. */
export function renderSeriesLine(points: Point[], box: PlotBox, stroke: string, dash = ''): string {
  color(stroke)
  check(pattern.test(dash), 'invalid dash pattern')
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
    if (!connected || start > 0) commands.push(`M${px(x + start * dx)} ${px(y + start * dy)}`)
    commands.push(`L${px(x + end * dx)} ${px(y + end * dy)}`)
    connected = end === 1
  }
  return commands.length ? `<path d="${commands.join(' ')}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : ''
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
  return { x0, x1, y0, y1, gap, visible, sorted }
}

/** Draw a versioned report specification as a standalone SVG for preview or rasterization. */
export function renderChartSvg(input: unknown): string {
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
  const top = o.title ? 42 : 20
  const bottom = Math.max(o.height - 36 - font - tick, top + 65)
  const left = Math.min(w / 3, 34 + tick * 3 + font)
  const right = w - 26 - (side ? colWidth : 0)
  const h = Math.max(o.height, side ? rows * 21 + top + 16 : bottom + 36 + font + tick + rows * 21)
  const x = (v: number) => left + (v - x0) / (x1 - x0) * (right - left)
  const y = (v: number) => bottom - (v - y0) / (y1 - y0) * (bottom - top)
  const box = { top, right, bottom, left }
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">`,
    `<title>${escape(o.title || [o.yLabel, o.xLabel].filter(Boolean).join(' vs ') || visible[0].name)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/><g fill="${ink}" font-family="Arial,sans-serif" text-anchor="middle">`,
  ]
  function text(cx: number, cy: number, value: string, size: number, space: number, rotate = false) {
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
    const values = centres.length && (centres.length === 1 || gap / (hi - lo) * (right - left) >= 52)
      ? centres
      : Array.from({ length: steps + 1 }, (_, i) => lo + (hi - lo) * (i / steps))
    let precision = 5
    while (precision < 17 && new Set(values.map(v => v.toPrecision(precision))).size !== values.length) precision++
    for (const v of values) {
      const label = String(Number(v.toPrecision(precision)))
      if (horizontal) {
        const cx = px(x(v))
        if (o.grid) svg.push(`<line x1="${cx}" x2="${cx}" y1="${top}" y2="${bottom}" stroke="#dddddd"/>`)
        text(x(v), bottom + tick + 6, label, tick, Math.min(48, (right - left) / steps - 4))
      } else {
        const cy = px(y(v))
        if (o.grid) svg.push(`<line x1="${left}" x2="${right}" y1="${cy}" y2="${cy}" stroke="#dddddd"/>`)
        text((left + font + 3) / 2, y(v) + tick / 3, label, tick, left - font - 12)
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
    const color = s.color ?? reportColors[slot % reportColors.length]
    const dash = s.dash ?? reportDashes[slot % reportDashes.length]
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
