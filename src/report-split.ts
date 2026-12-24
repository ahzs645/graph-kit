/** One chart as a grid of small ones, a panel for each value of a column. The chart keeps its data in one piece. */
import type { Grid, GridPanel } from './analysis.js'
import { agreement } from './report-agreement.js'
import { pageSettings, type Publication } from './publication.js'
import { check, label, number, record, seriesStyle, type Point } from './report-core.js'
import { fitBand, fitText, seriesFit } from './report-fit.js'
import { monthNames, parseTime, weekdayNames as days } from './report-time.js'
import { plainText } from './rich-text.js'
import { dashOf, drawOf, errorEnds, type XYChart, type XYSeries } from './report-xy.js'

export const splitKinds = ['value', 'month', 'season', 'year', 'weekday', 'series'] as const
/** What makes a panel: the text of `groups`, the part of a date, or the series itself. */
export type SplitBy = (typeof splitKinds)[number]
export type Season = { name: string; months: number[] }
export interface Split {
  by: SplitBy
  /** Names of panels in the order wanted. Others follow in their usual order. */
  order?: string[]
  /** 1 to 12. The default suits the number of panels. */
  columns?: number
  /** Print the number of readings after each name. */
  showN?: boolean
  /** Months from 1 to 12 of each season. The default is Dec–Feb, Mar–May, Jun–Aug and Sep–Nov. */
  seasons?: Season[]
  /** One range for all panels, which is the default. Dates have a range for each panel unless this is true. */
  shareX?: boolean
  shareY?: boolean
  /** Space between panels, 3 mm by default. */
  gapMm?: number
}
export const splitLimits = { panels: 48, columns: 12 } as const
/** The last panel, for points whose group is not given. */
export const noGroup = 'No group'
const months = (...list: number[]) => list
export const usualSeasons: readonly Season[] = [
  { name: 'Dec–Feb', months: months(12, 1, 2) }, { name: 'Mar–May', months: months(3, 4, 5) },
  { name: 'Jun–Aug', months: months(6, 7, 8) }, { name: 'Sep–Nov', months: months(9, 10, 11) },
]

export function readSplit(value: unknown): Split {
  const raw = record(value)
  for (const key of Object.keys(raw)) check(['by', 'order', 'columns', 'showN', 'seasons', 'shareX', 'shareY', 'gapMm'].includes(key), 'unknown setting of a split ' + JSON.stringify(key.slice(0, 40)))
  check(splitKinds.includes(raw.by as SplitBy), 'a chart is split by ' + splitKinds.join(', '))
  const out: Split = { by: raw.by as SplitBy }
  if (raw.order !== undefined) {
    check(Array.isArray(raw.order) && raw.order.length <= 200, 'the order of panels is a list of up to 200 names')
    out.order = raw.order.map(label)
    check(new Set(out.order).size === out.order.length, 'the order of panels names each once')
  }
  if (raw.columns !== undefined) {
    check(Number.isInteger(raw.columns) && (raw.columns as number) >= 1 && (raw.columns as number) <= splitLimits.columns, `a split chart has 1 to ${splitLimits.columns} columns`)
    out.columns = raw.columns as number
  }
  for (const key of ['showN', 'shareX', 'shareY'] as const) {
    if (raw[key] === undefined) continue
    check(typeof raw[key] === 'boolean', `${key} is true or false`)
    out[key] = raw[key] as boolean
  }
  if (raw.gapMm !== undefined) {
    check(number(raw.gapMm) && raw.gapMm >= 0 && raw.gapMm <= 30, 'the space between panels is 0 to 30 mm')
    out.gapMm = raw.gapMm
  }
  if (raw.seasons !== undefined) {
    check(Array.isArray(raw.seasons) && raw.seasons.length > 0 && raw.seasons.length <= 12, 'a year has 1 to 12 seasons')
    out.seasons = raw.seasons.map((entry) => {
      const { name, months: list } = record(entry)
      check(label(name).trim(), 'a season needs a name')
      check(Array.isArray(list) && list.length > 0 && list.every((m) => Number.isInteger(m) && m >= 1 && m <= 12), 'the months of a season are numbers from 1 to 12')
      return { name: name as string, months: [...list] as number[] }
    })
    const all = out.seasons.flatMap((s) => s.months)
    check(new Set(all).size === all.length && new Set(out.seasons.map((s) => s.name)).size === out.seasons.length, 'a month belongs to one season, and each season has its own name')
  }
  return out
}

const monthOf = (text: string) => monthNames.findIndex((m) => new RegExp(`^${m}[a-z]*\\.?$`, 'i').test(text)) + 1

/** The panel of one point, or null without a group. */
function namer({ by, seasons = usualSeasons as Season[] }: Split, o: XYChart['options']) {
  return (s: XYSeries, i: number): string | null => {
    if (by === 'series') return s.name
    const own = s.groups ? s.groups[i] : o.xScale === 'time' ? s.points[i][0] : null
    if (own === null || (typeof own === 'string' && !own.trim())) return null
    if (by === 'value') return typeof own === 'number' ? String(own) : own.trim()
    const text = String(own).trim()
    let month = typeof own === 'string' && (by === 'month' || by === 'season') ? monthOf(text) || (/^(1[0-2]|0?[1-9])$/.test(text) ? Number(text) : 0) : 0
    if (by === 'year' && /^\d{4}$/.test(text)) return text
    if (!month) {
      const at = typeof own === 'number' ? own : parseTime(text)
      check(at !== undefined, `cannot read the date ${JSON.stringify(text.slice(0, 30))} of a group, write it as 2024-03-05`)
      const date = new Date(at)
      if (by === 'year') return String(date.getUTCFullYear())
      if (by === 'weekday') return days[(date.getUTCDay() + 6) % 7]
      month = date.getUTCMonth() + 1
    }
    return by === 'month' ? monthNames[month - 1] : (seasons.find((q) => q.months.includes(month))?.name ?? null)
  }
}

/** Names in the order asked for, then in their usual one: the calendar, numbers by size, or as the data have them. */
function sorted(names: string[], { by, order = [], seasons = usualSeasons as Season[] }: Split): string[] {
  const calendar = by === 'month' ? monthNames : by === 'weekday' ? days : by === 'season' ? seasons.map((s) => s.name) : names.every((n) => monthOf(n)) ? [...names].sort((a, b) => monthOf(a) - monthOf(b)) : undefined
  const usual = calendar ? names.slice().sort((a, b) => calendar.indexOf(a) - calendar.indexOf(b))
    : by !== 'series' && names.every((n) => n.trim() && Number.isFinite(Number(n))) ? names.slice().sort((a, b) => Number(a) - Number(b)) : names
  return [...order.filter((n) => names.includes(n)), ...usual.filter((n) => !order.includes(n))]
}

/** How many columns suit a number of panels. */
export const splitColumns = (n: number) => (n <= 3 ? n : n === 4 ? 2 : Math.min(splitLimits.columns, Math.ceil(Math.sqrt(n * 1.3))))

/** Names of the panels a chart is split into, in order. */
export function splitNames(chart: XYChart, split: Split | undefined = chart.options.split): string[] {
  if (!split) return []
  const name = namer(split, chart.options), found = new Set<string>()
  let missing = false
  for (const s of chart.series) {
    if (s.hidden || !splits(s, split, chart.options)) continue
    if (split.by === 'series') found.add(s.name)
    else s.points.forEach((_, i) => {
      const own = name(s, i)
      if (own === null) missing = true
      else found.add(own)
    })
  }
  const names = sorted([...found], split)
  return missing ? [...names.filter((n) => n !== noGroup), noGroup] : names
}
/** Whether a series is cut into the panels. One without groups is repeated in each, such as a curve for comparison. */
const splits = (s: XYSeries, { by }: Split, o: XYChart['options']) => by === 'series' || !!s.groups || (o.xScale === 'time' && by !== 'value')

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
/** Readings behind some points: the points themselves, or the counts they carry. */
export const readingsOf = (s: Pick<XYSeries, 'points' | 'counts'>, at: readonly number[]) => (s.counts ? at.reduce((n, i) => n + (s.counts![i] ?? 0), 0) : at.length)
export const nText = (counts: readonly (number | string)[]) => `n\u00a0=\u00a0${counts.join(counts.length > 3 ? ', ' : ',\u00a0')}`

/** The same data as a panel grid, whose panels can be edited one by one. `notes` say what a panel had to leave out. */
export function splitChart(chart: XYChart): { grid: Grid; notes: string[] } {
  const { split, inset, showN, ...rest } = chart.options, notes: string[] = []
  check(split, 'the chart has no split')
  check(!inset, 'a chart that is split into panels has no inset')
  const o = chart.options, name = namer(split, o)
  check(split.by === 'series' || chart.series.some((s) => !s.hidden && splits(s, split, o)), split.by === 'value' ? 'splitting by a column needs groups, one for each point of a series' : `splitting by ${split.by} needs dates, on the X axis or as the groups of a series`)
  const names = splitNames(chart, split)
  check(names.length, 'no points to split into panels')
  check(names.length <= splitLimits.panels, `this splits the chart into ${names.length} panels, and a figure holds up to ${splitLimits.panels}. Split it by something with fewer values`)
  const lost = (split.order ?? []).filter((n) => !names.includes(n))
  if (lost.length) notes.push(`No data for ${lost.slice(0, 3).map((n) => `“${n}”`).join(', ')}${lost.length > 3 ? ` and ${lost.length - 3} more` : ''} in the order of the panels.`)

  // A curve may well stand in every panel. Points without a group are more likely an oversight.
  const everywhere = chart.series.filter((s) => !s.hidden && !splits(s, split, o) && drawOf(s, o.view) !== 'line')
  if (everywhere.length) notes.push(`${everywhere.slice(0, 3).map((s) => `“${plainText(s.name)}”`).join(', ')}${everywhere.length > 3 ? ` and ${everywhere.length - 3} more` : ''} ${everywhere.length > 1 ? 'have' : 'has'} no groups, so every panel shows all the points. Give each point its group.`)

  const p = chart.publication ?? {}
  const page: Publication = {}, own: Publication = {}
  for (const [key, value] of Object.entries(p)) Object.assign((pageSettings as readonly string[]).includes(key) || key === 'heightMm' || key === 'panelLabel' ? page : own, { [key]: value })
  // The legend of the figure draws its marks in the sizes of the panels.
  for (const key of ['lineWidthPt', 'markerSizePt'] as const) if (p[key] !== undefined) page[key] = p[key]
  const wanted = p.legend ?? (o.legend === 'none' ? 'none' : p.preset === 'journal' ? 'auto' : o.legend)
  delete own.legend
  // The names of the series are the headings of their panels.
  const legend: NonNullable<Grid['legend']> | 'none' = split.by === 'series' && !['top', 'bottom', 'right'].includes(p.legend ?? '') ? 'none'
    : wanted === 'none' || wanted === 'top' || wanted === 'bottom' || wanted === 'right' ? wanted : 'auto'
  if (legend === 'none') own.legend = 'none'

  const options: XYChart['options'] = { ...rest, legend: legend === 'none' ? 'none' : 'bottom' }
  delete options.title
  delete options.description
  // Bars have their counts under them. For points the count is in the heading.
  if (showN && (o.view === 'bar' || !split.showN)) options.showN = true
  const shown = chart.series.flatMap((s, i) => (s.hidden ? [] : [{ s, look: seriesStyle(dashOf(s, o), i) }]))
  fixScales(options, shown.map(({ s }) => s), o)
  const columns = split.columns ?? splitColumns(names.length)

  const panels = names.map((title, k): GridPanel => {
    const counts: number[] = []
    const series = shown.flatMap(({ s, look }): XYSeries[] => {
      if (!splits(s, split, o)) return [{ ...s, ...look }]
      const at = s.points.flatMap((_, i) => ((name(s, i) ?? noGroup) === title ? [i] : []))
      if (at.length || split.by !== 'series') counts.push(readingsOf(s, at))
      return at.length ? [{ ...part({ ...s, ...look }, at, title, notes) }] : []
    })
    const mine = { ...options }
    if (o.view === 'line' && !o.stacked && !o.maxGap) {
      const gap = keptGap(shown.map(({ s }) => s), (s, i) => !splits(s, split, o) || (name(s, i) ?? noGroup) === title)
      if (gap) mine.maxGap = gap
    }
    // One bar of colours, beside the last plot of the first row, when all panels share its scale.
    if (mine.colorScale && mine.colorScale.max !== undefined && mine.colorScale.bar !== false && k !== Math.min(columns, names.length) - 1) mine.colorScale = { ...mine.colorScale, bar: false }
    const figure: XYChart = { kind: 'xy', version: 1, series, options: mine }
    if (Object.keys(own).length) figure.publication = own
    return { figure, title: split.showN ? `${title} (${nText(counts)})` : title }
  })
  const grid: Grid = {
    kind: 'grid', version: 1, options: { title: o.title ?? '', ...(o.description === undefined ? {} : { description: o.description }) },
    columns, panels, axisTitles: 'outer', publication: page,
  }
  if (chart.source !== undefined) grid.source = chart.source
  // Categories with counts under them differ from panel to panel, so each panel prints its own.
  const tallied = options.showN && o.view === 'bar'
  if (split.shareX ?? o.xScale !== 'time') if (!tallied || o.horizontal) grid.shareX = 'all'
  if ((split.shareY ?? true) && !(tallied && o.horizontal)) grid.shareY = 'all'
  if (legend !== 'none') grid.legend = legend
  if (split.gapMm !== undefined) grid.gapMm = split.gapMm
  return { grid, notes }
}

/** One series cut down to some of its points, with all that belongs to them. */
function part(s: XYSeries, at: number[], title: string, notes: string[]): XYSeries {
  const { groups: _g, labels, fit, agreement: agreed, ...rest } = s
  const pick = <T>(list: readonly T[]) => at.map((i) => list[i])
  const out: XYSeries = { ...rest, points: pick(s.points) }
  for (const key of ['xErrors', 'yErrors', 'colorValues', 'counts'] as const) if (s[key]) Object.assign(out, { [key]: pick<unknown>(s[key]!) })
  if (s.colors) out.colors = at.map((i) => s.colors![i] ?? s.color!)
  const where = new Map(at.map((i, j) => [i, j]))
  const kept = labels?.flatMap((l) => (where.has(l.point) ? [{ ...l, point: where.get(l.point)! }] : []))
  if (kept?.length) out.labels = kept
  if (agreed) {
    try {
      agreement(out.points.map((q) => q[1]))
      out.agreement = agreed
    } catch {
      notes.push(`“${title}” has ${plural(at.length, 'point')} of “${s.name}”, too few for limits of agreement.`)
    }
  }
  if (!fit) return out
  // Few points still have a line, without its interval.
  const few = fit.band || fit.show?.includes('ci') ? [{ ...fit, band: false, ...(fit.show ? { show: fit.show.filter((v) => v !== 'ci') } : {}) }] : []
  for (const [i, option] of [fit, ...few].entries()) {
    try {
      const result = seriesFit({ ...out, fit: option })
      fitText(option, result)
      if (option.band && !result.space) fitBand(result, 0, 1)
      if (i) notes.push(`“${title}” has ${plural(at.length, 'point')} of “${s.name}”, too few for an interval of the fitted line.`)
      return { ...out, fit: option }
    } catch {
      // Tried again with less.
    }
  }
  notes.push(`“${title}” has ${plural(at.length, 'point')} of “${s.name}”, too few for a fitted line.`)
  return out
}

/** Lines must not run from one January to the next. Where the points of a panel do not follow each other in the data, the
 * longest step between those that do is the longest a line may bridge. */
function keptGap(series: XYSeries[], keep: (s: XYSeries, i: number) => boolean): number | undefined {
  let step = 0, jump = Infinity
  for (const s of series) {
    let last = -1
    for (const [i, [x]] of s.points.entries()) {
      if (!keep(s, i)) continue
      if (last >= 0) {
        const far = Math.abs(x - s.points[last][0])
        if (last === i - 1) step = Math.max(step, far)
        else jump = Math.min(jump, far)
      }
      last = i
    }
  }
  if (jump === Infinity) return undefined
  return jump > step && step ? step * (1 + 1e-9) : jump * (1 - 1e-9) || undefined
}

/** Scales that a grid does not share by itself: that of the colours and the right-hand axis. */
function fixScales(options: XYChart['options'], series: XYSeries[], o: XYChart['options']) {
  const values = series.flatMap((s) => (s.colorValues ?? []).filter((v) => v !== null))
  if (values.length) {
    const lo = values.reduce((a, b) => Math.min(a, b)), hi = values.reduce((a, b) => Math.max(a, b))
    if (lo < hi) options.colorScale = { ...o.colorScale, min: o.colorScale?.min ?? lo, max: o.colorScale?.max ?? hi }
  }
  const right = series.filter((s) => s.axis).flatMap((s) => s.points.flatMap((q: Point, i) => errorEnds(q[1], s.yErrors?.[i]))).filter((v) => !o.y2Scale || v > 0)
  if (!right.length) return
  const lo = right.reduce((a, b) => Math.min(a, b)), hi = right.reduce((a, b) => Math.max(a, b))
  if (lo < hi) {
    options.y2Min = o.y2Min ?? lo
    options.y2Max = o.y2Max ?? hi
  }
}
