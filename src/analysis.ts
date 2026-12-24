/** Portable analysis figures. Every panel uses the same physical X axis.
 * Ranges are supplied by the producer. A missing centre or bound never implies zero. */
import { check, color, label, number, readMarker, record, reportColors, type MarkerStyle } from './report-core.js'
import { chartCells, csvRow } from './report-data.js'
import { pageSettings, readPublication, type Publication, type PublicationTarget } from './publication.js'
import { readDistribution, type DistributionChart } from './report-distribution.js'
import { outlierLimit, whiskerRules, type Whiskers } from './report-box.js'
import { readHatch, type Hatch } from './print-hatch.js'
import { readColorScale, type ColorScale } from './report-color.js'
import { readXYChart, type AxisLabel, type XYChart } from './report-xy.js'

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
  /** Lines over the area or the band. */
  hatch?: Hatch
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
  /** Values grow downwards. */
  yReverse?: boolean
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
  /** Values of X grow to the left, as wavenumbers usually do. */
  xReverse?: boolean
}
export type Bins = Metadata & {
  kind: 'histogram'
  unit: string
  bins: readonly { from: number; to: number; count: number; color?: string }[]
  below: number
  above: number
  missing: number
  markers?: readonly AxisLabel[]
  hatch?: Hatch
  /** Print the number of readings with the title of the counts. */
  showN?: boolean
}
export type BoxSummary = {
  /** Ends of the whiskers. `whiskers` on the figure says what they are. */
  min: number; q1: number; median: number; q3: number; max: number; n: number
  /** Drawn as a diamond. */
  mean?: number
  /** Readings past the whiskers, each drawn as a circle. */
  outliers?: readonly number[]
}
export type Boxes = Metadata & {
  kind: 'box'
  unit: string
  /** Boxes of one label stand together, told apart by the colour of their group. */
  boxes: readonly { label: string; group?: string; summary: BoxSummary | null; /** For a box without a group. */ color?: string }[]
  whiskers?: Whiskers
  /** Colours of the groups, in the order in which the groups first appear. */
  colors?: readonly string[]
  /** Hatching of the groups, in the same order. Null has none. */
  hatches?: readonly (Hatch | null)[]
  /** False leaves out the number of readings beside each label. */
  showN?: boolean
  /** Title of the axis of labels. */
  labelTitle?: string
  scale?: 'log'
  domain?: Extent
}
export type Matrix = Metadata & {
  kind: 'matrix'
  unit: string
  rows: readonly string[]
  columns: readonly string[]
  cells: readonly (readonly (number | null)[])[]
  /** Colours of the cells, with a bar beside them. A two-sided palette with a `center` suits correlations. */
  colorScale?: ColorScale
  /** False leaves the cells without their numbers. */
  showValues?: boolean
  /** Decimals of the numbers in the cells, 0 to 6. */
  decimals?: number
}
export type Radar = Metadata & {
  kind: 'radar'
  axes: readonly { label: string; weight?: number }[]
  series: readonly { name: string; color?: string; values: readonly (number | null)[] }[]
}
export type PlainFigure = XYChart | DistributionChart | Panels | Bins | Boxes | Matrix | Radar
export type GridPanel = {
  figure: PlainFigure
  /** A heading beside the letter. */
  title?: string
  /** Columns the panel takes up. */
  span?: number
}
/** Figures of any kind side by side and under each other, printed as one. */
export type Grid = Metadata & {
  kind: 'grid'
  columns: number
  panels: readonly GridPanel[]
  /** Widths of the plot areas: equal by default, in proportion to a list, or matched so that shaped plots of the
   * first row are equally tall. */
  widths?: 'match' | readonly number[]
  /** Space between panels, 3 mm by default. */
  gapMm?: number
  /** One X range for each column, or with 'all' for every panel, labelled under the lowest panel of a column. */
  shareX?: boolean | 'all'
  /** One Y range for each row, or with 'all' for every panel, labelled on the first panel of a row. */
  shareY?: boolean | 'all'
  /** 'outer' prints an axis title that all panels have once, below or beside the whole figure. */
  axisTitles?: 'each' | 'outer'
  /** A legend in each panel, which is the default, or one for the figure. 'auto' is one below, and none for one entry. */
  legend?: 'each' | 'top' | 'bottom' | 'right' | 'auto'
}
export type AnalysisFigure = Panels | Bins | Boxes | Matrix | Radar | Grid
export const isAnalysisKind = (value: unknown) =>
  typeof value === 'string' && ['panels', 'histogram', 'box', 'matrix', 'radar', 'grid'].includes(value)
export const gridLimits = { panels: 48, columns: 12, readings: 200_000 } as const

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
const flag = (raw: Record<string, unknown>, key: string, usual = false) => {
  const value = raw[key] ?? usual
  check(typeof value === 'boolean', `${key} is true or false`)
  return value
}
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
  if (kind === 'grid') return readGrid(data, meta)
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
          ...(s.hatch === undefined ? {} : { hatch: readHatch(s.hatch) }),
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
      if (flag(p, 'yReverse')) panel.yReverse = true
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
    if (flag(data, 'xReverse')) out.xReverse = true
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
      ...(data.hatch === undefined ? {} : { hatch: readHatch(data.hatch) }),
      ...(flag(data, 'showN') ? { showN: true } : {}),
    }
  }
  if (kind === 'matrix') {
    const rows = many(data.rows, 100).map(label),
      columns = many(data.columns, 32).map(label)
    const cells = many(data.cells, rows.length, rows.length).map((r) =>
      many(r, columns.length, columns.length).map(nullable),
    )
    const out: Matrix = { ...meta, kind, unit, rows, columns, cells }
    if (data.colorScale !== undefined) out.colorScale = readColorScale(data.colorScale)
    if (flag(data, 'showValues', true) === false) out.showValues = false
    if (data.decimals !== undefined) {
      check(Number.isInteger(data.decimals) && (data.decimals as number) >= 0 && (data.decimals as number) <= 6, 'the numbers of a matrix have 0 to 6 decimals')
      out.decimals = data.decimals as number
    }
    return out
  }
  check(kind === 'box', 'unsupported analysis figure')
  const boxes = many(data.boxes, 360).map((entry) => {
    const b = record(entry),
      name = label(b.label)
    const group = { ...(b.group === undefined ? {} : { group: label(b.group) }), ...(b.color === undefined ? {} : { color: color(b.color) }) }
    if (b.summary === null) return { label: name, ...group, summary: null }
    const v = record(b.summary)
    const [min, q1, median, q3, max] = [v.min, v.q1, v.median, v.q3, v.max].map(finite)
    const n = count(v.n)
    check(n > 0 && min <= q1 && q1 <= median && median <= q3 && q3 <= max, 'invalid five-number summary')
    const summary: BoxSummary = { min, q1, median, q3, max, n }
    if (v.mean !== undefined) summary.mean = finite(v.mean)
    if (v.outliers !== undefined) {
      const outliers = many(v.outliers, outlierLimit, 0).map(finite)
      check(outliers.length <= n, 'more outliers than readings')
      if (outliers.length) summary.outliers = outliers
    }
    return { label: name, ...group, summary }
  })
  const box: Boxes = { ...meta, kind, unit, boxes }
  const grouped = boxes.filter((v) => v.group !== undefined).length
  check(!grouped || grouped === boxes.length, 'give every box a group, or none')
  check(!grouped || new Set(boxes.map((v) => JSON.stringify([v.label, v.group]))).size === boxes.length, 'two boxes have the same label and group')
  check(new Set(boxes.map((v) => v.group)).size <= 12, 'up to 12 groups of boxes')
  if (data.whiskers !== undefined) {
    check(whiskerRules.includes(data.whiskers as Whiskers), 'whiskers are ' + whiskerRules.join(', '))
    box.whiskers = data.whiskers as Whiskers
  }
  if (data.colors !== undefined) box.colors = many(data.colors, 12, 0).map((v) => color(v))
  if (data.hatches !== undefined) box.hatches = many(data.hatches, 12, 0).map((v) => (v === null ? null : readHatch(v)))
  if (flag(data, 'showN', true) === false) box.showN = false
  if (data.labelTitle !== undefined) box.labelTitle = label(data.labelTitle)
  if (data.domain !== undefined) box.domain = extent(data.domain)
  if (data.scale !== undefined && data.scale !== 'linear') {
    check(data.scale === 'log', 'the scale of a box plot is linear or log')
    check(boxes.every(({ summary: v }) => !v || (Math.min(v.min, v.mean ?? v.min, ...(v.outliers ?? [])) > 0)) && (box.domain?.[0] ?? 1) > 0, 'a log axis needs values above zero in every box')
    box.scale = 'log'
  }
  return box
}

const readings = (f: PlainFigure): number => {
  switch (f.kind) {
    case 'xy': return f.series.reduce((n, s) => n + s.points.length, 0)
    case 'distribution': return f.series.reduce((n, s) => n + s.values.length, 0)
    case 'panels': return f.panels.reduce((n, p) => n + p.series.reduce((m, s) => m + s.points.length, 0), 0)
    default: return 0
  }
}
function readGrid(data: Record<string, unknown>, meta: Metadata): Grid {
  const { columns } = data
  check(Number.isInteger(columns) && (columns as number) >= 1 && (columns as number) <= gridLimits.columns, `a panel grid has 1 to ${gridLimits.columns} columns`)
  const list = data.panels
  check(Array.isArray(list) && list.length > 0 && list.length <= gridLimits.panels, `a panel grid holds 1 to ${gridLimits.panels} panels`)
  let total = 0
  const panels = list.map((value, i): GridPanel => {
    const raw = record(value)
    let figure: PlainFigure
    try {
      const { kind } = record(raw.figure)
      check(kind !== 'grid', 'a grid cannot hold another grid')
      check(kind !== 'xy' || record(record(raw.figure).options).split === undefined, 'a panel is one chart, not a split one. Turn the split off, or turn it into panels first')
      figure = kind === 'xy' ? readXYChart(raw.figure) : kind === 'distribution' ? readDistribution(raw.figure) : (readAnalysis(raw.figure) as PlainFigure)
    } catch (error) {
      throw new Error((error as Error).message.replace('GraphKit: ', `GraphKit: panel ${i + 1}: `))
    }
    check((total += readings(figure)) <= gridLimits.readings, 'a panel grid holds up to 200,000 readings')
    const panel: GridPanel = { figure }
    if (raw.title !== undefined) panel.title = label(raw.title)
    if (raw.span !== undefined) {
      check(Number.isInteger(raw.span) && (raw.span as number) >= 1 && (raw.span as number) <= (columns as number), `panel ${i + 1}: a panel spans 1 to ${columns} columns`)
      panel.span = raw.span as number
    }
    return panel
  })
  const out: Grid = { ...meta, kind: 'grid', columns: columns as number, panels }
  if (data.widths !== undefined) {
    if (data.widths === 'match') out.widths = 'match'
    else {
      const widths = many(data.widths, columns as number, columns as number).map(finite)
      check(widths.every((w) => w > 0) && Math.max(...widths) <= 10 * Math.min(...widths), 'column widths are above zero and within ten times of each other')
      out.widths = widths
    }
  }
  if (data.gapMm !== undefined) {
    out.gapMm = finite(data.gapMm)
    check(out.gapMm >= 0 && out.gapMm <= 30, 'the space between panels is 0 to 30 mm')
  }
  for (const key of ['shareX', 'shareY'] as const) {
    const value = data[key]
    if (value === undefined) continue
    check(typeof value === 'boolean' || value === 'all', 'invalid ' + key)
    out[key] = value
  }
  if (data.axisTitles !== undefined) {
    check(data.axisTitles === 'each' || data.axisTitles === 'outer', 'axis titles are on each panel or outer')
    out.axisTitles = data.axisTitles
  }
  if (data.legend !== undefined) {
    check(['each', 'top', 'bottom', 'right', 'auto'].includes(data.legend as string), 'a grid legend is each, top, bottom, right or auto')
    out.legend = data.legend as Grid['legend']
  }
  return out
}

/** Join figures into one grid. The page settings of the first, such as its style and type size, become those of the
 * grid. The width does not, because one column of a page seldom holds several plots. */
export function panelGrid(figures: readonly PlainFigure[], more: Partial<Omit<Grid, 'kind' | 'version' | 'panels'>> = {}): Grid {
  const page: Publication = { panelLabel: '(a)' }
  for (const key of pageSettings) {
    const value = figures[0]?.publication?.[key]
    if (value !== undefined && key !== 'widthMm') Object.assign(page, { [key]: value })
  }
  const panels = figures.map((figure): GridPanel => {
    const { publication, ...rest } = figure
    const own = Object.entries(publication ?? {}).filter(([key]) => key !== 'panelLabel' && !(pageSettings as readonly string[]).includes(key))
    return { figure: (own.length ? { ...rest, publication: Object.fromEntries(own) } : rest) as PlainFigure }
  })
  return { kind: 'grid', version: 1, options: { title: '' }, columns: Math.min(gridLimits.columns, figures.length > 1 ? 2 : 1), ...more, publication: { ...page, ...more.publication }, panels }
}

export function analysisRows(input: AnalysisFigure): (string | number)[][] {
  const a = readAnalysis(input)
  switch (a.kind) {
    case 'grid':
      // One table after another, each under the name of its panel.
      return a.panels.flatMap(({ figure, title }, i) => [
        ...(i ? [[]] : []),
        ['Panel ' + (i + 1), title || figure.options.title || ''],
        ...(figure.kind === 'xy' || figure.kind === 'distribution' ? chartCells(figure) : analysisRows(figure)),
      ])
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
    case 'box': {
      const grouped = a.boxes.some((v) => v.group !== undefined), means = a.boxes.some((v) => v.summary?.mean !== undefined), outliers = a.boxes.some((v) => v.summary?.outliers)
      return [
        [grouped ? 'Label' : 'Group', ...(grouped ? ['Group'] : []), 'Unit', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'n', ...(means ? ['Mean'] : []), ...(outliers ? ['Past the whiskers'] : [])],
        ...a.boxes.map(({ label, group = '', summary: s }) => [
          label, ...(grouped ? [group] : []), a.unit, s?.min ?? '', s?.q1 ?? '', s?.median ?? '', s?.q3 ?? '', s?.max ?? '', s?.n ?? 0,
          ...(means ? [s?.mean ?? ''] : []), ...(outliers ? [s?.outliers?.join(' ') ?? ''] : []),
        ]),
      ]
    }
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
