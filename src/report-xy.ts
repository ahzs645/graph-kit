import { agreement, readAgreement, type Agreement } from './report-agreement.js'
import { withTimes } from './report-time.js'
import { readColorScale, type ColorScale } from './report-color.js'
import { readMarker, labelBody, shownLength, grouped, niceRange, niceTicks, outlinedLabel, type ReportFont, check, color, escape, frameOptions, label, number, px, readStyle, record, renderSeriesLine, reportLimits, seriesStyle } from './report-core.js'
import type { FrameOptions, MarkerStyle, Point, SeriesStyle } from './report-core.js'
import { plainText } from './rich-text.js'
import { fitBoxes, readFit, type FitLayer } from './report-fit.js'
import { readPublication, type Publication } from './publication.js'
import { readHatch, type Hatch } from './print-hatch.js'
import { readSplit, type Split } from './report-split.js'

export type AxisLabel = { value: number; label: string }
/** A line across the plot at one value. The label may be empty. */
export type ChartAnnotation = AxisLabel & { axis: 'x' | 'y'; color?: string; dash?: string }
/** A range of one axis, shaded behind the data. Without one end it reaches the edge of the plot. */
export interface ChartShade {
  axis: 'x' | 'y'
  from?: number
  to?: number
  color?: string
  /** 0.05 to 1. The default is 0.25. */
  opacity?: number
  /** An entry in the legend. */
  label?: string
  hatch?: Hatch
}
export const labelSides = ['right', 'left', 'above', 'below'] as const
/** Text beside one point, by its place in `points`, from 0. Without a side it takes one that is free. */
export interface PointLabel {
  point: number
  text: string
  side?: (typeof labelSides)[number]
}
export interface Inset {
  /** A line, scatter or bar chart. The corner decides its place, and width and height its shape. */
  chart: XYChart
  /** The default is the corner with the fewest data. */
  corner?: (typeof fitBoxes)[number]
  /** Shares of the plot with labels and all, 0.2 to 0.7. The default is 0.4. */
  width?: number
  height?: number
  /** Outline the part of this chart that the limits of the inset cover. */
  outline?: boolean
}
/** Counts of a cloud of points in cells, coloured by `options.colorScale`. */
export interface Density {
  shape?: 'hex' | 'square'
  /** Cells in the width of the plot, 10 to 150. The default is 40. */
  across?: number
}
export const seriesDraws = ['points', 'line', 'both'] as const
/** How a series of a line or scatter chart is drawn. */
export type SeriesDraw = (typeof seriesDraws)[number]
/** A distance either side of a point, or one below and one above. Null has none. */
export type ErrorBar = number | [below: number, above: number] | null
export interface XYSeries extends SeriesStyle, MarkerStyle {
  points: Point[]
  /** One for each point, in the units of the axis. */
  xErrors?: ErrorBar[]
  yErrors?: ErrorBar[]
  /** A straight line through the points of a scatter series. */
  fit?: FitLayer
  /** Points, a line or both, whatever the view, so that one chart holds observations and curves. */
  draw?: SeriesDraw
  /** Higher numbers are drawn later, on top. Series of one number, 0 by default, keep their order. */
  order?: number
  lineWidthPt?: number
  /** Diameter. */
  markerSizePt?: number
  labels?: PointLabel[]
  /** Shade between the ends of the Y errors along the series instead of a bar at each point. */
  band?: boolean
  /** 0.05 to 1, of the markers and of a stacked area. */
  opacity?: number
  /** Measured on the right-hand axis. */
  axis?: 'right'
  /** For differences against means: the bias and the limits of agreement of the points. */
  agreement?: Agreement
  /** Draw cells instead of the points. */
  density?: Density
  /** A third variable, one value for each point, coloured by `options.colorScale`. Null has no value. */
  colorValues?: (number | null)[]
  /** One colour per bar, in point order. The series colour fills in for any left out. */
  colors?: string[]
  /** Lines over a light tint of the colour, for bars, stacked areas and bands. Told apart without colour. */
  hatch?: Hatch
  /** One for each point: the group that `options.split` reads, such as a site, a month or a date. */
  groups?: (string | number | null)[]
  /** One for each point: the readings behind it, when it is a mean or another summary. */
  counts?: (number | null)[]
}
export interface XYChart {
  kind: 'xy'
  version: 1
  source?: string
  /** Artwork for a printed page. Absent draws the chart as on screen. */
  publication?: Publication
  series: XYSeries[]
  options: FrameOptions & {
    view: 'line' | 'scatter' | 'bar'
    yMin?: number
    categories?: string[]
    dataLabels?: boolean
    description?: string
    stacked?: boolean
    horizontal?: boolean
    xTicks?: AxisLabel[]
    yTicks?: AxisLabel[]
    xStep?: number
    /** Leave gaps in time series instead of connecting across missing samples. */
    maxGap?: number
    annotations?: ChartAnnotation[]
    shades?: ChartShade[]
    /** A small chart within this one. */
    inset?: Inset
    /** For series with `density` or `colorValues`. */
    colorScale?: ColorScale
    /** Log axes are for line and scatter charts. A time axis holds milliseconds since 1970 in UTC, and written dates such
     * as 2024-03-05 are read into them. */
    xScale?: 'log' | 'time'
    yScale?: 'log'
    /** Run an axis the other way, such as wavenumbers from 4000 down to 1500. The limits stay the lower and the upper one. */
    xReverse?: boolean
    yReverse?: boolean
    y2Reverse?: boolean
    /** Print the number of readings: under bars from `counts`, and with the name of a series of points. */
    showN?: boolean
    /** Draw the chart as a grid of panels, one for each group. */
    split?: Split
    /** The right-hand axis, for series with axis: 'right'. */
    y2Label?: string
    y2Min?: number
    y2Max?: number
    y2Scale?: 'log'
    /** A log axis has no place for zero or less. Such values are refused, or with 'omit' left out and counted on the
     * axis title. */
    nonPositive?: 'omit'
    yStep?: number
    yFormat?: 'percent' | 'currency' | 'number'
  }
}

/** Read untrusted JSON into a fresh spec. A bad measurement rejects the entire series and chart. */
export function readXYChart(input: unknown): XYChart {
  return parseChart(input).spec
}

function parseChart(input: unknown) {
  const data = withTimes(record(input))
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
  if (raw.description !== undefined) options.description = label(raw.description)
  for (const key of ['horizontal', 'stacked'] as const) {
    if (raw[key] === undefined) continue
    check((view === 'bar' || (key === 'stacked' && view === 'line')) && typeof raw[key] === 'boolean', key + (key === 'stacked' ? ' requires bars or lines' : ' requires bars'))
    options[key] = raw[key]
  }
  for (const key of ['xStep', 'yStep', 'maxGap'] as const) {
    const value = raw[key]
    if (value === undefined) continue
    check(number(value) && value > 0, 'invalid ' + key)
    options[key] = value
  }
  check(!options.maxGap || view === 'line', 'maxGap requires lines')
  const labelledValue = (entry: unknown): AxisLabel => {
    const { value, label: text } = record(entry)
    check(number(value) && label(text).trim(), 'expected a value and label')
    return { value, label: label(text) }
  }
  for (const key of ['xTicks', 'yTicks'] as const) {
    const ticks = raw[key]
    if (ticks === undefined) continue
    check(Array.isArray(ticks) && ticks.length > 0 && ticks.length <= 101, 'invalid tick count')
    const parsed = ticks.map(labelledValue)
    check(parsed.every((t, i) => !i || t.value > parsed[i - 1].value), 'ticks must be strictly increasing')
    options[key] = parsed
  }
  check(!(options.categories && (options.xStep || options.xTicks)), 'categories define tick labels')
  check(!(options.xStep && options.xTicks || options.yStep && options.yTicks), 'choose a tick interval or custom labels')
  if (raw.annotations !== undefined) {
    check(Array.isArray(raw.annotations) && raw.annotations.length <= 16, 'invalid annotations')
    options.annotations = raw.annotations.map(entry => {
      const { axis, value, label: text = '', color: ink, dash } = record(entry)
      check(axis === 'x' || axis === 'y', 'invalid annotation axis')
      check(number(value), 'a reference line needs a value')
      return { axis, value, label: label(text), ...(ink === undefined ? {} : { color: color(ink) }), ...(dash === undefined ? {} : { dash: dashes(dash) }) }
    })
  }
  if (raw.shades !== undefined) {
    check(Array.isArray(raw.shades) && raw.shades.length <= 16, 'a chart takes up to 16 shaded ranges')
    options.shades = raw.shades.map((entry): ChartShade => {
      const { axis, from, to, color: ink, opacity, label: text, hatch } = record(entry)
      check(axis === 'x' || axis === 'y', 'a shaded range is on the x or the y axis')
      check(!(axis === 'x' && options.categories), 'a shaded range needs a numeric axis')
      const shade: ChartShade = { axis }
      if (from !== undefined) { check(number(from), 'invalid start of a shaded range'); shade.from = from }
      if (to !== undefined) { check(number(to), 'invalid end of a shaded range'); shade.to = to }
      check(shade.from !== undefined || shade.to !== undefined, 'a shaded range needs a start or an end')
      check(shade.from === undefined || shade.to === undefined || shade.from < shade.to, 'a shaded range ends after it starts')
      if (ink !== undefined) shade.color = color(ink)
      if (opacity !== undefined) shade.opacity = within(opacity, 0.05, 1, 'the opacity of a shaded range')
      if (text !== undefined) shade.label = label(text)
      if (hatch !== undefined) shade.hatch = readHatch(hatch)
      return shade
    })
  }
  if (raw.yFormat !== undefined) {
    check(raw.yFormat === 'number' || raw.yFormat === 'percent' || raw.yFormat === 'currency', 'invalid yFormat')
    options.yFormat = raw.yFormat
  }
  if (raw.yMin !== undefined) {
    check(number(raw.yMin), 'invalid yMin')
    options.yMin = raw.yMin
  }
  readScales(raw, options)
  check(Array.isArray(data.series) && data.series.length > 0 && data.series.length <= reportLimits.series, 'invalid series count')
  for (const key of ['xReverse', 'yReverse', 'y2Reverse', 'showN'] as const) {
    if (raw[key] === undefined) continue
    check(typeof raw[key] === 'boolean', `${key} is true or false`)
    options[key] = raw[key]
  }
  if (raw.split !== undefined) options.split = readSplit(raw.split)
  let count = 0, binned = 0
  if (raw.inset !== undefined) options.inset = readInset(raw.inset, options)
  if (raw.colorScale !== undefined) options.colorScale = readColorScale(raw.colorScale)
  const series = data.series.map((item, i): XYSeries => {
    const s = record(item)
    check(Array.isArray(s.points) && s.points.length > 0, 'missing or too many points')
    if (s.density === undefined) check((count += s.points.length) <= reportLimits.points, 'missing or too many points')
    else check((binned += s.points.length) <= reportLimits.density, `cells take up to ${reportLimits.density} points`)
    const points = s.points.map((p, j): Point => {
      check(Array.isArray(p) && p.length === 2 && number(p[0]) && number(p[1]), 'invalid point ' + (j + 1) + ' in series ' + (i + 1))
      if (options.categories) check(Number.isInteger(p[0]) && p[0] >= 0 && p[0] < options.categories.length, 'invalid category index')
      return [p[0], p[1]]
    })
    const result: XYSeries = { ...readStyle(s), ...readMarker(s), points, ...readErrors(s, points.length, options), ...readLayers(s, points.length, view), ...readColours(s, points.length, view), ...readRows(s, points.length) }
    if (s.agreement !== undefined) {
      check((result.draw ?? (view === 'scatter' ? 'points' : '')) === 'points', 'limits of agreement need a series drawn as points')
      check(!options.xScale && !options.yScale && !result.axis, 'limits of agreement need linear axes on the left')
      result.agreement = readAgreement(s.agreement)
      agreement(points.map((p) => p[1]))
    }
    if (s.fit !== undefined) result.fit = readFit(s.fit, result, result.draw === 'points' ? 'scatter' : result.draw ? 'line' : view)
    checkLogs(result, options)
    if (s.colors !== undefined) {
      check(Array.isArray(s.colors) && s.colors.length <= points.length, 'more colours than points')
      result.colors = s.colors.map(color)
    }
    if (s.hatch !== undefined) {
      result.hatch = readHatch(s.hatch)
      check(takesHatch(result, options), 'hatching needs bars, stacked areas or a band')
    }
    return result
  })
  check(!series.some((s) => s.density) || !series.some((s) => s.colorValues), 'one chart has one colour scale. Put cells and coloured points in two panels')
  const spec: XYChart = { kind: 'xy', version: 1, series, options }
  if (data.source !== undefined) spec.source = label(data.source)
  if (data.publication !== undefined) spec.publication = readPublication(data.publication, view)
  checkAxes(spec)
  check(!options.split || !options.inset, 'a chart that is split into panels has no inset')
  check(!options.showN || view !== 'bar' || series.some((s) => s.counts), 'the number of readings under bars needs counts, one for each bar')
  return { spec, domain: ranges(spec) }
}

function readScales(raw: Record<string, unknown>, o: XYChart['options']) {
  if (raw.y2Label !== undefined) o.y2Label = label(raw.y2Label)
  for (const key of ['y2Min', 'y2Max'] as const) {
    if (raw[key] === undefined) continue
    check(number(raw[key]), 'invalid ' + key)
    o[key] = raw[key] as number
  }
  if (raw.y2Scale !== undefined && raw.y2Scale !== 'linear') {
    check(raw.y2Scale === 'log', 'the right Y scale is linear or log')
    check((o.y2Min ?? 1) > 0 && (o.y2Max ?? 1) > 0, 'limits of a log right Y axis are above zero')
    o.y2Scale = 'log'
  }
  for (const axis of ['x', 'y'] as const) {
    const key = `${axis}Scale` as const, scale = raw[key]
    if (scale === undefined || scale === 'linear') continue
    if (axis === 'x' && scale === 'time') {
      check(!o.categories && !o.xStep, 'a date axis chooses its own interval. List its ticks to have others')
      o.xScale = 'time'
      continue
    }
    check(scale === 'log', axis === 'x' ? 'the X scale is linear, log or time' : 'the Y scale is linear or log')
    check(axis === 'x' || !o.stacked, 'stacked areas start at zero, which a log axis does not have')
    check(o.view !== 'bar', 'bars start at zero, which a log axis does not have. Use points')
    o[key] = 'log'
    const name = axis.toUpperCase()
    check(!o[`${axis}Step`], `a log ${name} axis has no even interval. Leave its ticks to the chart or list them`)
    const chosen = [o[`${axis}Min`], o[`${axis}Max`], ...(o[`${axis}Ticks`] ?? []).map((t) => t.value), ...(o.annotations ?? []).filter((a) => a.axis === axis).map((a) => a.value),
      ...(o.shades ?? []).filter((a) => a.axis === axis).flatMap((a) => [a.from, a.to])]
    check(chosen.every((v) => v === undefined || v > 0), `limits, ticks, lines and ranges of a log ${name} axis are above zero`)
  }
  if (raw.nonPositive === undefined || raw.nonPositive === 'refuse') return
  check(raw.nonPositive === 'omit', 'values at or below zero are refused or omitted')
  if (o.xScale === 'log' || o.yScale || o.y2Scale) o.nonPositive = 'omit'
}
const logsOf = ({ xScale, yScale, y2Scale }: XYChart['options'], s: Pick<XYSeries, 'axis'>) => ({ x: xScale === 'log', y: (s.axis ? y2Scale : yScale) === 'log' })
function checkLogs(s: XYSeries, o: XYChart['options']) {
  const { name, points, fit } = s, { nonPositive } = o, { x: xScale, y: yScale } = logsOf(o, s)
  if (!xScale && !yScale) return
  check(!fit || fit.space, `say where the line of "${name}" is fitted: set its space to linear, log-log, log-y or log-x`)
  if (nonPositive) return
  for (const [scale, i, axis] of [[xScale, 0, 'X'], [yScale, 1, 'Y']] as const) {
    const bad = scale ? points.filter((p) => p[i] <= 0).length : 0
    check(!bad, `${bad} of ${points.length} ${axis} values of "${name}" are zero or below, which a log axis cannot show. Remove them, or omit them and print how many`)
  }
}
/** Points without a place on a log axis, counted by the axis that has none for them. */
export function offLog(series: readonly XYSeries[], o: XYChart['options']) {
  const count = (some: readonly XYSeries[], i: 0 | 1, log: boolean) => (log ? some.reduce((n, s) => n + s.points.filter((p) => p[i] <= 0).length, 0) : 0)
  return { x: count(series, 0, o.xScale === 'log'), y: count(series.filter((s) => !s.axis), 1, !!o.yScale), y2: count(series.filter((s) => s.axis), 1, !!o.y2Scale) }
}
/** Series that are piled into areas: those of a stacked line chart that do not say how they are drawn. */
export const isStacked = (s: XYSeries, o: XYChart['options']) => !!o.stacked && o.view === 'line' && !s.draw

/** Whether a series has an area that lines can fill. */
export const takesHatch = (s: XYSeries, o: XYChart['options']) => o.view === 'bar' || !!s.band || isStacked(s, o)

/** What the parts of a chart ask of each other. */
function checkAxes(spec: XYChart) {
  const { series, options: o, publication: p } = spec
  const right = series.filter((s) => s.axis), mode = p?.aspect?.mode
  if (right.length) {
    check(right.length < series.length, 'a right-hand axis needs a series on the left as well')
    check(mode !== 'equal' && mode !== 'units', 'a chart with a right-hand axis has no 1:1 or unit shape. Choose a free shape or a width and height')
  }
  if (o.xScale === 'time') {
    check(mode !== 'equal' && mode !== 'units', 'a date axis has no 1:1 or unit shape. Choose a free shape or a width and height')
    check(!p?.referenceLines?.length, 'a sloped line needs a numeric X axis, not dates')
    check(!series.some((s) => s.fit), 'a fit needs a numeric X axis, not dates. Give X as years, or another unit of time, to fit a trend')
    check(!series.some((s) => s.xErrors), 'a date axis takes no X errors')
  }
  if (!o.stacked || o.view !== 'line') return
  const areas = series.filter((s) => isStacked(s, o))
  check(areas.length, 'nothing to stack. Series with a draw setting lie over the areas')
  const [first] = areas
  for (const s of areas) {
    const say = `stacked areas need the same X values in every series, and "${s.name}" differs from "${first.name}". Fill the gaps, or draw it as a line`
    check(s.points.length === first.points.length && s.points.every((q, i) => q[0] === first.points[i][0]), say)
    check(s.points.length > 1 && s.points.every((q, i) => !i || q[0] > s.points[i - 1][0]), 'stacked areas need two or more X values in rising order')
    check(s.points.every((q) => q[1] >= 0), `stacked areas need values of zero or more, and "${s.name}" has some below`)
    check(!s.axis && !s.yErrors && !s.xErrors, 'stacked areas have no error bars and stand on the left axis')
  }
  check(!o.maxGap, 'stacked areas have no gaps')
}

function readInset(value: unknown, o: XYChart['options']): Inset {
  const { chart, corner, width, height, outline } = record(value)
  check(record(record(chart).options).inset === undefined, 'an inset has no inset of its own')
  check(record(record(chart).options).split === undefined, 'an inset is one chart, not a split one')
  const out: Inset = { chart: readXYChart(chart) }
  if (corner !== undefined) {
    check(fitBoxes.includes(corner as (typeof fitBoxes)[number]), 'an inset stands in a corner such as inside-top-left')
    out.corner = corner as Inset['corner']
  }
  if (width !== undefined) out.width = within(width, 0.2, 0.7, 'the width of an inset')
  if (height !== undefined) out.height = within(height, 0.2, 0.7, 'the height of an inset')
  if (outline !== undefined && outline !== false) {
    const { xMin, xMax, yMin, yMax, xScale, yScale } = out.chart.options
    check(outline === true && [xMin, xMax, yMin, yMax].every((v) => v !== undefined), 'the outline of an inset needs both limits of its X and Y axes')
    check(xScale === o.xScale && yScale === o.yScale && o.view !== 'bar', 'the outline of an inset needs the same scales in both charts')
    out.outline = true
  }
  return out
}

const within = (value: unknown, min: number, max: number, name: string) => {
  check(number(value) && value >= min && value <= max, `${name} is ${min} to ${max}`)
  return value
}
const dashes = (value: unknown) => {
  check(typeof value === 'string' && /^[0-9. ]{0,40}$/.test(value), 'invalid dash pattern')
  return value
}
function readLayers(s: Record<string, unknown>, count: number, view: string) {
  const out: Pick<XYSeries, 'draw' | 'order' | 'lineWidthPt' | 'markerSizePt' | 'labels' | 'band' | 'opacity' | 'axis'> = {}
  for (const key of ['draw', 'order', 'lineWidthPt', 'markerSizePt', 'labels', 'band', 'axis'] as const) check(s[key] === undefined || view !== 'bar' || s[key] === 'left', key + ' needs a line or scatter chart')
  if (s.draw !== undefined) {
    check(seriesDraws.includes(s.draw as SeriesDraw), 'a series is drawn as points, line or both')
    out.draw = s.draw as SeriesDraw
  }
  if (s.order !== undefined) out.order = within(s.order, -100, 100, 'the draw order')
  if (s.lineWidthPt !== undefined) out.lineWidthPt = within(s.lineWidthPt, 0.25, 6, 'a line width')
  if (s.markerSizePt !== undefined) out.markerSizePt = within(s.markerSizePt, 0.5, 20, 'a marker size')
  if (s.opacity !== undefined) {
    check(view !== 'bar', 'opacity needs a line or scatter chart')
    out.opacity = within(s.opacity, 0.05, 1, 'opacity')
  }
  if (s.axis !== undefined && s.axis !== 'left') {
    check(s.axis === 'right', 'a series is on the left or the right axis')
    out.axis = 'right'
  }
  if (s.band !== undefined) {
    check(typeof s.band === 'boolean' && (!s.band || s.yErrors !== undefined), 'a band is drawn from yErrors')
    if (s.band) out.band = true
  }
  if (s.labels !== undefined) {
    check(Array.isArray(s.labels) && s.labels.length <= 100, 'a series takes up to 100 point labels')
    out.labels = s.labels.map((entry): PointLabel => {
      const { point, text, side } = record(entry)
      check(Number.isInteger(point) && (point as number) >= 0 && (point as number) < count, `a point label names a point from 0 to ${count - 1}`)
      check(side === undefined || labelSides.includes(side as PointLabel['side'] & string), 'a point label stands right, left, above or below')
      return { point: point as number, text: label(text), ...(side === undefined ? {} : { side: side as PointLabel['side'] }) }
    })
  }
  return out
}

function readColours(s: Record<string, unknown>, count: number, view: string) {
  const out: Pick<XYSeries, 'density' | 'colorValues'> = {}
  if (s.density === undefined && s.colorValues === undefined) return out
  const draw = s.draw ?? (view === 'scatter' ? 'points' : view)
  if (s.density !== undefined) {
    const { shape, across } = record(s.density)
    check(draw === 'points', 'cells need a series drawn as points')
    check(s.colorValues === undefined, 'a series is drawn as cells or as coloured points')
    check(s.xErrors === undefined && s.yErrors === undefined, 'cells have no error bars')
    check(shape === undefined || shape === 'hex' || shape === 'square', 'cells are hex or square')
    out.density = {}
    if (shape) out.density.shape = shape
    if (across !== undefined) {
      check(Number.isInteger(across), 'the cells across are a whole number')
      out.density.across = within(across, 10, 150, 'the number of cells across')
    }
  } else {
    check(draw === 'points' || draw === 'both', 'colours by value need a series with points')
    check(Array.isArray(s.colorValues) && s.colorValues.length === count, 'colorValues needs one entry for each point')
    out.colorValues = s.colorValues.map((v) => {
      check(v === null || number(v), 'a colour value is a number or null')
      return v as number | null
    })
  }
  return out
}

/** What the data say about each point beside its place. */
function readRows(s: Record<string, unknown>, count: number) {
  const out: Pick<XYSeries, 'groups' | 'counts'> = {}
  if (s.groups !== undefined) {
    check(Array.isArray(s.groups) && s.groups.length === count, 'groups needs one entry for each point')
    out.groups = s.groups.map((v) => (v === null || number(v) ? v : label(v)))
  }
  if (s.counts !== undefined) {
    check(Array.isArray(s.counts) && s.counts.length === count, 'counts needs one entry for each point')
    out.counts = s.counts.map((v) => {
      check(v === null || (Number.isSafeInteger(v) && v >= 0), 'a count of readings is a whole number or null')
      return v as number | null
    })
  }
  return out
}

/** Whether a chart holds something that only the publication renderer draws. */
export const needsPrint = ({ series, options: o }: XYChart): boolean =>
  !!o.shades?.length || !!o.inset || !!o.split || !!o.showN || !!o.xReverse || !!o.yReverse || !!o.xScale || !!o.yScale || !!o.annotations?.some((a) => a.color || a.dash !== undefined || !a.label.trim()) ||
  series.some((s) => s.marker || s.open || s.xErrors || s.yErrors || s.fit || s.draw || s.order || s.lineWidthPt || s.markerSizePt || s.labels?.length || s.band || s.density || s.agreement || s.colorValues || s.axis || s.opacity || s.hatch) || (o.view === 'line' && !!o.stacked)

/** How a series is drawn when it does not say: as the view, and with points on a line that has a marker. */
export const drawOf = (s: XYSeries, view: string): SeriesDraw => s.draw ?? (view === 'scatter' ? 'points' : s.marker ? 'both' : 'line')
/** The dash of a series. Curves over a scatter plot or over areas are solid unless they say otherwise. */
export const dashOf = (s: XYSeries, o: Pick<XYChart['options'], 'view' | 'stacked'>): Partial<SeriesStyle> => ((o.view === 'scatter' || o.stacked) && s.draw && s.dash === undefined ? { ...s, dash: '' } : s)

function readErrors(s: Record<string, unknown>, count: number, { view, stacked }: XYChart['options']) {
  const result: Pick<XYSeries, 'xErrors' | 'yErrors'> = {}
  const size = (v: unknown) => {
    check(number(v) && v >= 0, 'an error bar needs a length of zero or more')
    return v
  }
  for (const key of ['xErrors', 'yErrors'] as const) {
    const raw = s[key]
    if (raw === undefined) continue
    check(Array.isArray(raw) && raw.length === count, key + ' needs one entry for each point')
    check(view !== 'bar' || (key === 'yErrors' && !stacked), 'bars take Y error bars when they stand side by side')
    result[key] = raw.map((v): ErrorBar => {
      if (v === null) return null
      if (!Array.isArray(v)) return size(v)
      check(v.length === 2, 'an error bar is one length or a pair')
      return [size(v[0]), size(v[1])]
    })
  }
  return result
}

/** The ends of an error bar around a value. */
export const errorEnds = (value: number, error: ErrorBar | undefined): [number, number] =>
  error == null ? [value, value] : typeof error === 'number' ? [value - error, value + error] : [value - error[0], value + error[1]]

export function ranges({ series, options: o }: XYChart) {
  const visible = series.filter(s => !s.hidden)
  check(visible.length, 'show at least one series')
  const xs = new Set<number>()
  // Accumulate each side of zero separately, by coordinate rather than point order.
  const totals = [new Map<number, number>(), new Map<number, number>()]
  const starts = new Map<Point, number>()
  let low = Infinity, high = -Infinity
  for (const s of visible) {
    const seen = new Set<number>()
    for (const [i, point] of s.points.entries()) {
      const [x, y] = point
      const stack = totals[y < 0 ? 0 : 1], piled = o.stacked && (o.view === 'bar' || isStacked(s, o))
      const start = piled ? stack.get(x) ?? 0 : 0
      if (piled) {
        starts.set(point, start)
        stack.set(x, start + y)
      }
      if (o.view === 'bar') {
        check(!seen.has(x), 'bar positions must be unique within each series')
        seen.add(x)
      }
      xs.add(x)
      if (s.axis) continue
      if (piled) low = Math.min(low, 0)
      const [from, to] = errorEnds(start + y, s.yErrors?.[i])
      low = Math.min(low, from)
      high = Math.max(high, to)
    }
  }
  check(low <= high, 'show a series on the left axis as well')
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
  const [x0, x1] = axis(sorted[0] - pad, sorted[sorted.length - 1] + pad, o.xMin, o.xMax)
  const [low1, high1] = axis(o.view === 'bar' ? Math.min(0, low) : low, o.view === 'bar' ? Math.max(0, high) : high, o.yMin, o.yMax)
  // A live axis ends on round values. Chosen limits and ticks stay as they are.
  const nice = o.yStep || o.yTicks ? [low1, high1] : niceRange(low1, high1)
  const y0 = o.yMin ?? nice[0], y1 = o.yMax ?? nice[1]
  if (o.xStep !== undefined) check((x1 - x0) / o.xStep <= 100 && x0 + o.xStep > x0, 'too many ticks')
  if (o.yStep !== undefined) check((y1 - y0) / o.yStep <= 100 && y0 + o.yStep > y0, 'too many ticks')
  return { x0, x1, y0, y1, gap, visible, sorted, starts }
}

/** Draw a versioned report specification as a standalone SVG for preview or rasterization. */
export function renderXYChartSvg(input: unknown, face?: ReportFont): string {
  const { spec: chart, domain } = parseChart(input)
  const { options: o, series } = chart
  const { x0, x1, y0, y1, gap, visible, sorted, starts } = domain
  const { width: w } = o
  const ink = o.axisColor ?? '#000000'
  const tick = o.tickLabelSize ?? 14, font = o.axisTitleSize ?? 16
  const longest = Math.max(...visible.map(s => shownLength(s.name)))
  const side = o.legend === 'right'
  const colWidth = Math.min(side ? w * 0.36 : w - 24, 52 + longest * 7)
  const cols = side ? 1 : Math.min(visible.length, Math.max(1, Math.floor((w - 24) / colWidth)))
  const rows = o.legend === 'none' ? 0 : Math.ceil(visible.length / cols)
  const format = (v: number) => o.yFormat === 'percent' ? v + '%' : o.yFormat === 'currency'
    ? v.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' }) : grouped(v)
  const flip = !!o.horizontal
  const top = (o.title ? 42 : 20) + (o.dataLabels ? tick : 0)
  const wide = (s: string) => shownLength(s) * tick * 0.6
  const names = flip ? sorted.map(v => o.categories?.[v] ?? String(v)) : [y0, y1].map(v => format(Number(v.toPrecision(5))))
  const left = Math.min(w / 3, Math.max(34 + tick * 3 + font, font + 26 + Math.max(...names.map(wide))))
  const tickRoom = (flip ? o.yTicks : o.xTicks) ? Math.min(80, w * 0.14) : 26
  const right = w - tickRoom - (side ? colWidth : 0)
  // Long category names break between words before they are condensed.
  const slot = (right - left) / Math.max(1, o.categories?.length ?? 1) - 4
  const wrapped = flip ? [] : (o.categories ?? []).map(name => {
    const lines = ['']
    for (const word of name.split(/ (?![^{}]*\})/)) {
      const last = lines[lines.length - 1]
      if (last && wide(last + ' ' + word) > slot && lines.length < 3) lines.push(word)
      else lines[lines.length - 1] = last ? last + ' ' + word : word
    }
    return lines
  })
  // Years and classes read well at intervals, names do not.
  const widest = Math.max(0, ...wrapped.flat().map(wide))
  const every = widest > slot && wrapped.every(([s]) => /^[-\d]/.test(s)) ? Math.ceil(widest / slot) : 1
  const under = (Math.max(1, ...wrapped.map(l => l.length)) - 1) * (tick + 2)
  const bottom = Math.max(o.height - 36 - font - tick - under, top + 65, flip ? top + sorted.length * (tick + 6) : 0)
  check(bottom <= 2200, 'too many horizontal bars')
  const h = Math.max(o.height, side ? rows * 21 + top + 16 : bottom + under + 36 + font + tick + rows * 21)
  check(right - left >= 50, 'increase the width or move the legend')
  if (!flip && o.categories) check((right - left) / o.categories.length >= 12, 'chart too narrow for categories')
  const x = (v: number) => left + (v - x0) / (x1 - x0) * (right - left)
  const y = (v: number) => bottom - (v - y0) / (y1 - y0) * (bottom - top)
  const category = flip ? (v: number) => top + (v - x0) / (x1 - x0) * (bottom - top) : x
  const amount = flip ? (v: number) => left + (v - y0) / (y1 - y0) * (right - left) : y
  const box = { top, right, bottom, left }
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">`,
    `<title>${escape(plainText(o.title || [o.yLabel, o.xLabel].filter(Boolean).join(' vs ') || visible[0].name))}</title>`,
    o.description ? `<desc>${escape(o.description)}</desc>` : '',
    `<rect width="100%" height="100%" fill="#ffffff"/><g fill="${ink}" font-family="Arial,sans-serif" text-anchor="middle">`,
  ]
  function text(cx: number, cy: number, value: string, size: number, space: number, rotate = false, anchor = 'middle') {
    if (face) {
      svg.push(outlinedLabel(face, value, size, cx, cy, ink, space, rotate, anchor))
      return
    }
    const fit = shownLength(value) * size * 0.6 > space ? ` textLength="${px(space)}" lengthAdjust="spacingAndGlyphs"` : ''
    svg.push(`<text transform="translate(${px(cx)} ${px(cy)})${rotate ? ' rotate(-90)' : ''}" font-size="${size}"${anchor === 'middle' ? '' : ` text-anchor="${anchor}"`}${fit}>${labelBody(value, size)}</text>`)
  }
  if (o.title) text(w / 2, 24, o.title, 18, w - 24)
  const [across, down] = flip ? [o.yLabel, o.xLabel] : [o.xLabel, o.yLabel]
  if (across) text((left + right) / 2, bottom + under + tick + font + 15, across, font, right - left)
  if (down) text(font + 2, (top + bottom) / 2, down, font, bottom - top, true)
  function rule(isX: boolean, v: number, style: string) {
    const at = px(isX ? category(v) : amount(v))
    svg.push(isX !== flip
      ? `<line x1="${at}" x2="${at}" y1="${top}" y2="${bottom}" ${style}/>`
      : `<line x1="${left}" x2="${right}" y1="${at}" y2="${at}" ${style}/>`)
  }
  for (const isX of [true, false]) {
    const horizontal = isX !== flip
    const [lo, hi] = isX ? [x0, x1] : [y0, y1]
    const steps = Math.max(1, Math.min(6, Math.floor(horizontal ? (right - left) / (tick * 5) : (bottom - top) / (tick * 1.8))))
    const centres = isX && o.view === 'bar' ? sorted.filter(v => v >= lo && v <= hi) : []
    const interval = isX ? o.xStep : o.yStep
    const custom = (isX ? o.xTicks : o.yTicks)?.filter(t => t.value >= lo && t.value <= hi)
    const values = custom ? custom.map(t => t.value)
      : interval ? Array.from({ length: Math.floor((hi - lo) / interval + 1e-9) + 1 }, (_, i) => lo + i * interval)
      : centres.length && (o.categories || flip || centres.length === 1 || gap / (hi - lo) * (right - left) >= 52)
      ? centres : niceTicks(lo, hi, steps)
    let precision = 5
    while (precision < 17 && new Set(values.map(v => v.toPrecision(precision))).size !== values.length) precision++
    values.forEach((v, i) => {
      const n = Number(v.toPrecision(precision))
      const title = custom?.[i].label ?? (isX ? o.categories?.[v] ?? String(n) : format(n))
      if (o.grid && !(isX && o.categories)) rule(isX, v, 'stroke="#dddddd"')
      const at = isX ? category(v) : amount(v)
      if (horizontal) {
        const gapTo = (j: number) => values[j] === undefined ? Infinity : Math.abs((isX ? category(values[j]) : amount(values[j])) - at)
        const room = Math.max(4, Math.min(isX && o.categories ? slot : Math.min(gapTo(i - 1), gapTo(i + 1)) - 4, at * 2 - 4, (w - at) * 2 - 4))
        const lines = isX && o.categories ? (v % every ? [] : wrapped[v]) : [title]
        lines.forEach((part, j) => text(at, bottom + tick + 6 + j * (tick + 2), part, tick, isX && o.categories ? Math.max(room, slot * every) : room))
      } else text(left - 8, at + tick / 3, title, tick, left - font - 18, false, 'end')
    })
  }
  svg.push(`<path d="M${left} ${top}V${bottom}H${right}" stroke="${ink}" fill="none"/>`)
  if (o.view === 'bar' && y0 < 0 && y1 > 0) rule(false, 0, `stroke="${ink}"`)
  const group = o.stacked ? 1 : visible.length
  const bar = Math.min(70, 0.8 * gap / (x1 - x0) * (flip ? bottom - top : right - left)) / group
  let marks = 0
  visible.forEach((s, i) => {
    const slot = series.indexOf(s)
    const { color, dash } = seriesStyle(s, slot)
    const points = s.points.map(([a, b]): Point => [x(a), y(b)])
    if (o.view === 'line' && points.length > 1) {
      let start = 0
      for (let j = 1; j <= points.length; j++) {
        if (j < points.length && (!o.maxGap || Math.abs(s.points[j][0] - s.points[j - 1][0]) <= o.maxGap)) continue
        const path = renderSeriesLine(points.slice(start, j), box, color, dash)
        if (path) { svg.push(path); marks++ }
        else if (j === start + 1) {
          const [cx, cy] = points[start]
          if (cx >= left && cx <= right && cy >= top && cy <= bottom) {
            svg.push(`<circle cx="${px(cx)}" cy="${px(cy)}" r="3" fill="${color}"/>`)
            marks++
          }
        }
        start = j
      }
    } else if (o.view === 'bar') {
      for (const [j, point] of s.points.entries()) {
        const [a, b] = point
        const start = category(a) + ((o.stacked ? 0 : i) - group / 2) * bar
        const l = Math.max(flip ? top : left, start), r = Math.min(flip ? bottom : right, start + bar)
        const origin = starts.get(point) ?? 0, total = origin + b
        if (r <= l || Math.max(origin, total) < y0 || Math.min(origin, total) > y1) continue
        const bound = (v: number) => amount(Math.max(y0, Math.min(y1, v)))
        const base = bound(origin), end = bound(total)
        const near = Math.min(base, end), span = Math.abs(base - end)
        const [bx, by, bw, bh] = flip ? [near, l, span, r - l] : [l, near, r - l, span]
        svg.push(`<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${s.colors?.[j] ?? color}"/>`)
        if (o.dataLabels && total >= y0 && total <= y1) {
          const mid = (l + r) / 2
          if (o.stacked || flip) {
            if (bw >= 12 && bh >= tick + 3) {
              const space = Math.min(bw, Math.max(18, format(b).length * tick * .65 + 6))
              svg.push(`<rect x="${bx + (bw-space)/2}" y="${by + (bh-tick)/2 - 1}" width="${space}" height="${tick+2}" fill="white"/>`)
              text(bx + bw/2, by + bh/2 + tick/3, format(b), tick, space - 4)
            }
          } else text(mid, b < 0 && end + tick + 4 < bottom ? end + tick + 4 : end - 6, format(b), tick, r - l)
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
    const ly = (side ? top + 8 : bottom + under + font + tick + 37) + Math.floor(i / cols) * 21
    const style = dash && o.view === 'line' ? ` stroke-dasharray="${dash}"` : ''
    svg.push(`<line x1="${lx}" x2="${lx + 22}" y1="${ly}" y2="${ly}" stroke="${color}" stroke-width="3"${style}/>`)
    text(lx + 26 + Math.min(colWidth - 34, shownLength(s.name) * 7) / 2, ly + 4, s.name, 12, colWidth - 34)
  })
  for (const note of o.annotations ?? []) {
    const isX = note.axis === 'x'
    const at = isX ? category(note.value) : amount(note.value)
    if (isX ? note.value < x0 || note.value > x1 : note.value < y0 || note.value > y1) continue
    rule(isX, note.value, `stroke="${ink}" stroke-dasharray="4 3"`)
    const room = Math.min(right - left, Math.max(40, shownLength(note.label) * tick * .65 + 8))
    const cx = isX !== flip ? Math.max(left + room/2, Math.min(right - room/2, at)) : right - room/2
    const cy = isX !== flip ? top + tick : Math.max(top + tick, at - 5)
    svg.push(`<rect x="${cx-room/2}" y="${cy-tick}" width="${room}" height="${tick+3}" fill="white"/>`)
    text(cx, cy, note.label, tick, room - 4)
  }
  check(marks, 'no measurements inside the selected range')
  return svg.join('') + '</g></svg>'
}
