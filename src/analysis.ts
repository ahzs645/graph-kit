/** Portable analysis figures. Every panel uses the same physical X axis.
 * Ranges are supplied by the producer. A missing centre or bound never implies zero. */
import { check, label, number, readMarker, record, reportColors, type MarkerStyle } from './report-core.js'
import { csvRow } from './report-data.js'
import { readPublication, type Publication, type PublicationTarget } from './publication.js'
import type { AxisLabel } from './report-xy.js'

export type Extent = readonly [number, number]
export type Observation = { x: number; y: number | null; range?: Extent | null; note?: string }
export type Trace = MarkerStyle & {
  name: string
  color?: string
  band?: string
  /** Shade the ranges alone, with no line through the observations. */
  bandOnly?: boolean
  /** Never mark the single observations on a short line. */
  lineOnly?: boolean
  dashed?: boolean
  marksOnly?: boolean
  /** Shade from the line to the foot of the panel. */
  area?: boolean
  /** A green dot where the line starts and a red square where it ends. */
  ends?: boolean
  /** Bars of the slope between observations. Only for heights and distances in one unit. */
  grades?: boolean
  /** Omit from the artwork while keeping the observations in JSON and CSV. */
  hidden?: boolean
  points: readonly Observation[]
}
export type Guide = { value: number; label: string; color?: string; dashed?: boolean; extendScale?: boolean }
export type Panel = {
  label: string
  unit: string
  /** The Y axis title of a printed figure. The label then heads the panel. Without it the title is the label and unit. */
  yLabel?: string
  series: readonly Trace[]
  domain?: Extent
  references?: readonly Guide[]
}
type Metadata = { version: 1; source?: string; publication?: Publication; options: { title: string; description?: string } }
export type Panels = Metadata & {
  kind: 'panels'
  xLabel: string
  panels: readonly Panel[]
  grid?: boolean
  verticalGrid?: boolean
  zeroBaseline?: boolean
  legend?: boolean
  ticks?: readonly AxisLabel[]
  domain?: Extent
  marker?: number
  /** Labelled vertical lines through every panel. */
  markers?: readonly AxisLabel[]
  maxGap?: number
}
export type Bins = Metadata & {
  kind: 'histogram'
  unit: string
  bins: readonly { from: number; to: number; count: number; color?: string }[]
  below: number
  above: number
  missing: number
  markers?: readonly AxisLabel[]
}
export type BoxSummary = { min: number; q1: number; median: number; q3: number; max: number; n: number }
export type Boxes = Metadata & {
  kind: 'box'
  unit: string
  boxes: readonly { label: string; summary: BoxSummary | null }[]
}
export type Matrix = Metadata & {
  kind: 'matrix'
  unit: string
  rows: readonly string[]
  columns: readonly string[]
  cells: readonly (readonly (number | null)[])[]
}
export type Radar = Metadata & {
  kind: 'radar'
  axes: readonly { label: string; weight?: number }[]
  series: readonly { name: string; color?: string; values: readonly (number | null)[] }[]
}
export type AnalysisFigure = Panels | Bins | Boxes | Matrix | Radar
export const isAnalysisKind = (value: unknown) =>
  typeof value === 'string' && ['panels', 'histogram', 'box', 'matrix', 'radar'].includes(value)

function finite(value: unknown) {
  check(number(value), 'expected a finite measurement')
  return value
}
function count(value: unknown) {
  const n = finite(value)
  check(Number.isSafeInteger(n) && n >= 0, 'expected a non-negative count')
  return n
}
function many(value: unknown, max: number, min = 1): unknown[] {
  check(Array.isArray(value) && value.length >= min && value.length <= max, 'invalid figure dimensions')
  return value
}
function extent(value: unknown, equal = false): Extent {
  const pair = many(value, 2, 2)
  const lo = finite(pair[0]),
    hi = finite(pair[1])
  check(equal ? lo <= hi : lo < hi, 'reversed or empty extent')
  return [lo, hi]
}
function colour(value: unknown, i: number) {
  if (value === undefined) return reportColors[i % reportColors.length]
  check(typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value), 'invalid figure colour')
  return value
}
function position(v: unknown) {
  const item = record(v)
  return { value: finite(item.value), label: label(item.label) }
}
const optionalDomain = (raw: Record<string, unknown>) =>
  raw.domain === undefined ? {} : { domain: extent(raw.domain) }
const nullable = (v: unknown) => (v === null ? null : finite(v))

/** Rebuild from an allowlist. No SVG fragments, styles, filenames or callbacks from JSON. */
export function readAnalysis(input: unknown): AnalysisFigure {
  const data = record(input),
    o = record(data.options)
  check(data.version === 1, 'unsupported analysis version')
  const meta: Metadata = { version: 1, options: { title: label(o.title) } }
  if (o.description !== undefined) meta.options.description = label(o.description)
  if (data.source !== undefined) meta.source = label(data.source)
  const { kind } = data
  check(isAnalysisKind(kind), 'unsupported analysis figure')
  if (data.publication !== undefined) meta.publication = readPublication(data.publication, kind as PublicationTarget)
  if (kind === 'panels') {
    let remaining = 50000
    const panels = many(data.panels, 12).map((value) => {
      const p = record(value)
      const series = many(p.series, 64).map((entry, i) => {
        const s = record(entry)
        const band = s.band === undefined ? undefined : label(s.band)
        const raw = many(s.points, remaining)
        remaining -= raw.length
        let previous = -Infinity
        const points = raw.map((value) => {
          const pt = record(value),
            x = finite(pt.x),
            y = nullable(pt.y)
          check(x >= previous, 'observations must be ordered by X')
          previous = x
          const out: Observation = { x, y }
          if (pt.range != null) {
            check(!!band, 'a range needs a label')
            out.range = extent(pt.range, true)
          }
          if (pt.note !== undefined) out.note = label(pt.note)
          return out
        })
        check(s.hidden === undefined || typeof s.hidden === 'boolean', 'invalid series visibility')
        check(s.marksOnly === undefined || typeof s.marksOnly === 'boolean', 'invalid point style')
        check(s.dashed === undefined || typeof s.dashed === 'boolean', 'invalid line style')
        for (const key of ['area', 'ends', 'grades', 'bandOnly', 'lineOnly'])
          check(s[key] === undefined || typeof s[key] === 'boolean', 'invalid profile style')
        return {
          name: label(s.name),
          color: colour(s.color, i),
          points,
          ...readMarker(s),
          ...(band ? { band } : {}),
          ...(s.hidden ? { hidden: true } : {}),
          ...(s.marksOnly ? { marksOnly: true } : {}),
          ...(s.dashed ? { dashed: true } : {}),
          ...(s.area ? { area: true } : {}),
          ...(s.ends ? { ends: true } : {}),
          ...(s.grades ? { grades: true } : {}),
          ...(s.lineOnly ? { lineOnly: true } : {}),
          ...(s.bandOnly && band ? { bandOnly: true } : {}),
        }
      })
      check(
        series.some((s) => !s.hidden),
        'each panel needs a visible series',
      )
      const panel: Panel = { label: label(p.label), unit: label(p.unit), series, ...optionalDomain(p) }
      if (p.yLabel !== undefined) panel.yLabel = label(p.yLabel)
      if (p.references !== undefined) {
        panel.references = many(p.references, 16, 0).map((item) => {
          const r = record(item)
          check(r.dashed === undefined || typeof r.dashed === 'boolean', 'invalid guide style')
          check(r.extendScale === undefined || typeof r.extendScale === 'boolean', 'invalid guide extent')
          return {
            value: finite(r.value),
            label: label(r.label),
            color: colour(r.color ?? '#b45309', 0),
            dashed: r.dashed !== false,
            extendScale: r.extendScale === true,
          }
        })
      }
      return panel
    })
    const out: Panels = { ...meta, kind, xLabel: label(data.xLabel), panels, ...optionalDomain(data) }
    for (const key of ['legend', 'grid', 'verticalGrid', 'zeroBaseline'] as const) {
      const option = data[key]
      if (option !== undefined) {
        check(typeof option === 'boolean', 'invalid panel display option')
        out[key] = option
      }
    }
    if (data.ticks !== undefined) {
      const ticks = many(data.ticks, 32).map(position)
      check(
        ticks.every((t, i) => !i || t.value > ticks[i - 1].value),
        'unordered axis ticks',
      )
      out.ticks = ticks
    }
    if (data.marker !== undefined) out.marker = finite(data.marker)
    if (data.markers !== undefined) out.markers = many(data.markers, 16, 0).map(position)
    if (data.maxGap !== undefined) {
      out.maxGap = finite(data.maxGap)
      check(out.maxGap > 0, 'gap must be positive')
    }
    return out
  }
  if (kind === 'radar') {
    const axes = many(data.axes, 64, 3).map((entry) => {
      const a = record(entry)
      return { label: label(a.label), ...(a.weight === undefined ? {} : { weight: finite(a.weight) }) }
    })
    const series = many(data.series, 16).map((entry, i) => {
      const s = record(entry)
      const values = many(s.values, axes.length, axes.length).map(nullable)
      check(
        values.every((v) => v === null || (v >= 0 && v <= 1)),
        'radar values must be normalized',
      )
      return { name: label(s.name), color: colour(s.color, i), values }
    })
    return { ...meta, kind, axes, series }
  }
  const unit = label(data.unit)
  if (kind === 'histogram') {
    let last: number | undefined
    const bins = many(data.bins, 512).map((value) => {
      const b = record(value),
        from = finite(b.from),
        to = finite(b.to)
      check(
        to > from && (last === undefined || Math.abs(last - from) <= 1e-10 * Math.max(1, Math.abs(from))),
        'invalid bin edges',
      )
      last = to
      return { from, to, count: count(b.count), color: colour(b.color, 0) }
    })
    const markers = data.markers === undefined ? [] : many(data.markers, 20, 0).map(position)
    return {
      ...meta,
      kind,
      unit,
      bins,
      markers,
      below: count(data.below),
      above: count(data.above),
      missing: count(data.missing),
    }
  }
  if (kind === 'matrix') {
    const rows = many(data.rows, 100).map(label),
      columns = many(data.columns, 32).map(label)
    const cells = many(data.cells, rows.length, rows.length).map((r) =>
      many(r, columns.length, columns.length).map(nullable),
    )
    return { ...meta, kind, unit, rows, columns, cells }
  }
  check(kind === 'box', 'unsupported analysis figure')
  const boxes = many(data.boxes, 360).map((entry) => {
    const b = record(entry),
      name = label(b.label)
    if (b.summary === null) return { label: name, summary: null }
    const v = record(b.summary)
    const [min, q1, median, q3, max] = [v.min, v.q1, v.median, v.q3, v.max].map(finite)
    const n = count(v.n)
    check(n > 0 && min <= q1 && q1 <= median && median <= q3 && q3 <= max, 'invalid five-number summary')
    return { label: name, summary: { min, q1, median, q3, max, n } }
  })
  return { ...meta, kind, unit, boxes }
}

export function analysisRows(input: AnalysisFigure): (string | number)[][] {
  const a = readAnalysis(input)
  switch (a.kind) {
    case 'panels':
      return [
        ['Panel', 'Unit', 'Series', a.xLabel, 'Value', 'Lower', 'Upper', 'Range', 'Note'],
        ...a.panels.flatMap((p) =>
          p.series.flatMap((s) =>
            s.points.map((t) => [
              p.label,
              p.unit,
              s.name,
              t.x,
              t.y ?? '',
              t.range?.[0] ?? '',
              t.range?.[1] ?? '',
              s.band ?? '',
              t.note ?? '',
            ]),
          ),
        ),
      ]
    case 'matrix':
      return [[a.unit, ...a.columns], ...a.cells.map((r, i) => [a.rows[i], ...r.map((v) => v ?? '')])]
    case 'box':
      return [
        ['Group', 'Unit', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'n'],
        ...a.boxes.map(({ label, summary: s }) => [
          label,
          a.unit,
          s?.min ?? '',
          s?.q1 ?? '',
          s?.median ?? '',
          s?.q3 ?? '',
          s?.max ?? '',
          s?.n ?? 0,
        ]),
      ]
    case 'radar':
      return [
        ['Metric', 'Weight', ...a.series.map((s) => s.name)],
        ...a.axes.map((t, i) => [t.label, t.weight ?? '', ...a.series.map((s) => s.values[i] ?? '')]),
      ]
    case 'histogram':
      return [
        ['Group', 'From', 'To', a.unit],
        ...a.bins.map((b) => ['Bin', b.from, b.to, b.count]),
        ...['below', 'above', 'missing'].map((k) => [k, '', '', a[k as 'below' | 'above' | 'missing']]),
      ]
  }
}
export const analysisCsv = (input: AnalysisFigure) =>
  analysisRows(input)
    .map((row) => csvRow(...row))
    .join('\r\n') + '\r\n'
