import { check, reportLimits, type Point } from './report-core.js'
import { plainText } from './rich-text.js'
import { errorEnds, readXYChart, type XYChart, type XYSeries } from './report-xy.js'
import { parseTime, timeText } from './report-time.js'
import type { DistributionChart } from './report-distribution.js'

const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** Parse an entire spreadsheet selection or reject it at the first invalid row. */
function selection(input: string, bins = false, limit: number = reportLimits.points) {
  check(input.length <= limit * 60, 'selection too large')
  const rows: number[][] = []
  let header = false
  for (const [i, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue
    const cells = bins && !/[\t,;]/.test(line) ? line.trim().split(/\s+/) : line.split(/[\t,;]/).map(s => s.trim())
    // A single spreadsheet heading may include a replicate number, e.g. "Sample 2".
    // Never skip partially numeric delimited rows or labels after the first line.
    const numberedLabel = /^[\p{L}][^\t,;]* +\d+$/u.test(line.trim())
    if (bins && !rows.length && !header && (numberedLabel || cells.every(s => s && !decimal.test(s)))) {
      header = true
      continue
    }
    check((bins || cells.length >= 2 && cells.length <= 4) && cells.every(s => decimal.test(s) && Number.isFinite(Number(s))),
      'Row ' + (i + 1) + (bins ? ' has an invalid measurement.' : ' needs two numbers. Paste X and Y columns without headings. A third column is the Y error, and four are X, Y, X error and Y error.'))
    check(rows.length < limit && cells.length <= reportLimits.points, 'too many measurements')
    rows.push(cells.map(Number))
  }
  check(rows.every(r => bins || r.length === rows[0].length), 'every row needs the same number of columns')
  check(rows.length, 'paste measurements first')
  return rows
}

/** Append at series.length or replace one series in an independent copy. Two columns are X and Y. A third is the
 * Y error, and four are X, Y, X error and Y error. */
export function pasteXYSeries(chart: XYChart, input: string, index: number, name = ''): XYChart {
  check(Number.isInteger(index) && index >= 0 && index <= chart.series.length, 'choose a series')
  const series = chart.series.slice()
  if (chart.options.xScale === 'time') input = input.split('\n').map((line, i) => line.replace(/^\s*([^\t,;]+)/, (cell) => {
    const at = parseTime(cell)
    check(at !== undefined || !line.trim(), `Row ${i + 1} needs a date such as 2024-03-05 or 2024-03-05 14:30 in its first column. Paste without headings.`)
    return String(at)
  })).join('\n')
  const rows = selection(input, false, series[index]?.density ? reportLimits.density : reportLimits.points)
  const points = rows.map(([x, y]): Point => [x, y])
  // Errors describe the measurements they came with.
  const { xErrors: _x, yErrors: _y, colorValues: _c, groups: _g, counts: _n, labels, ...old } = series[index] ?? { points }
  const errors: Partial<XYSeries> = rows[0].length === 2 ? {} : { yErrors: rows.map(r => r[r.length - 1]), ...(rows[0].length === 4 ? { xErrors: rows.map(r => r[2]) } : {}) }
  series[index] = { ...old, ...errors, name: name.trim() || series[index]?.name || 'Series ' + (index + 1), points }
  const kept = labels?.filter((l) => l.point < points.length)
  if (kept?.length) series[index].labels = kept
  if (!errors.yErrors) delete series[index].band
  return readXYChart({ ...chart, series })
}

/** Give a series a third variable from one column. A blank line, or anything but a number such as NA, has no value. */
export function pasteColorValues(chart: XYChart, input: string, index: number): XYChart {
  const target = chart.series[index]
  check(target, 'choose a series')
  const lines = input.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((v) => v.trim())
  const values = lines.map((v) => (decimal.test(v) ? Number(v) : null))
  if (values.length === target.points.length + 1 && values[0] === null) values.shift()
  check(values.length === target.points.length, `got ${values.length} values for ${target.points.length} points`)
  check(values.some((v) => v !== null), 'paste one number for each point')
  return readXYChart({ ...chart, series: chart.series.map((s, i) => (i === index ? { ...s, density: undefined, colorValues: values } : s)) })
}

const column = (input: string) => input.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((v) => v.trim())
/** Give each point of a series its group from one column, such as a site, a month or a date. A heading may stand first. */
export function pasteGroups(chart: XYChart, input: string, index: number): XYChart {
  const target = chart.series[index]
  check(target, 'choose a series')
  const values = column(input)
  if (values.length === target.points.length + 1) values.shift()
  check(values.length === target.points.length, `got ${values.length} groups for ${target.points.length} points`)
  return readXYChart({ ...chart, series: chart.series.map((s, i) => (i === index ? { ...s, groups: values.map((v) => v || null) } : s)) })
}
/** Give each point of a series the number of readings behind it, from one column. */
export function pasteCounts(chart: XYChart, input: string, index: number): XYChart {
  const target = chart.series[index]
  check(target, 'choose a series')
  const values = column(input)
  if (values.length === target.points.length + 1 && !/^\d+$/.test(values[0])) values.shift()
  check(values.length === target.points.length, `got ${values.length} counts for ${target.points.length} points`)
  const bad = values.findIndex((v) => v && !/^\d+$/.test(v))
  check(bad < 0, `Row ${bad + 1} needs a whole number of readings`)
  return readXYChart({ ...chart, series: chart.series.map((s, i) => (i === index ? { ...s, counts: values.map((v) => (v ? Number(v) : null)) } : s)) })
}

/** Replace counts on existing bins or explicitly supply contiguous [low, high, value] rows. */
export function parseBinValues(input: string, expected: number, limit: number = reportLimits.points): { values: number[]; edges?: number[] } {
  const rows = selection(input, true)
  let values: number[], edges: number[] | undefined
  if ((rows.length > 1 || expected === 1) && rows.every(r => r.length === 3)) {
    edges = rows.map(r => r[0])
    edges.push(rows[rows.length - 1][1])
    values = rows.map(r => r[2])
    for (const [i, [low, high]] of rows.entries()) {
      check(low > 0 && high > low && edges[i + 1] > low, 'bin edges must be positive and increasing')
      check(Math.abs(high - edges[i + 1]) <= Math.abs(high) * 1e-6, 'bins must be contiguous at row ' + (i + 1))
    }
  } else {
    check(rows.length === 1 || rows.every(r => r.length === 1), 'expected a column, a row or low, high, value triples')
    values = rows.flat()
    check(values.length === expected, 'got ' + values.length + ' values for ' + expected + ' size classes')
  }
  check(values.length <= limit, 'too many bins')
  check(values.every(v => v >= 0), 'values cannot be negative')
  return edges ? { values, edges } : { values }
}

/** Labels lose their markup in a table. */
export function csvRow(...cells: (string | number)[]) {
  return cells.map(cell => {
    const value = typeof cell === 'string' ? plainText(cell) : cell
    // Text may be pasted from an external workbook. Numeric measurements keep their signs.
    const s = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : String(value)
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }).join(',')
}

/** What some charts have beside X and Y: the ends of error bars, a value for the colour, and the axis. */
export function errorColumns(chart: XYChart) {
  const axes = ([['xErrors', 0, 'X'], ['yErrors', 1, 'Y']] as const).filter(([key]) => chart.series.some(s => s[key]))
  const coloured = chart.series.some(s => s.colorValues), right = chart.series.some(s => s.axis), split = chart.series.some(s => s.groups), counted = chart.series.some(s => s.counts)
  return {
    headers: [...axes.flatMap(([, , name]) => [name + ' lower', name + ' upper']), ...(coloured ? [chart.options.colorScale?.label || 'Colour value'] : []), ...(right ? ['Axis'] : []), ...(split ? ['Group'] : []), ...(counted ? ['n'] : [])],
    cells: (s: XYSeries, i: number): (string | number)[] => [...axes.flatMap(([key, axis]): (string | number)[] => {
      const error = s[key]?.[i]
      return error == null ? ['', ''] : errorEnds(s.points[i][axis], error)
    }), ...(coloured ? [s.colorValues?.[i] ?? ''] : []), ...(right ? [s.axis ? chart.options.y2Label || 'Right' : chart.options.yLabel || 'Left'] : []), ...(split ? [s.groups?.[i] ?? ''] : []), ...(counted ? [s.counts?.[i] ?? ''] : [])],
  }
}

/** The original data as rows of cells, including hidden series, never rounded SVG coordinates. */
export function chartCells(chart: XYChart | DistributionChart, columns: { low?: string; high?: string; value?: string } = {}): (string | number)[][] {
  const lines: (string | number)[][] = []
  if (chart.kind === 'xy') {
    const errors = errorColumns(chart)
    lines.push(['Series', chart.options.xLabel || 'X', chart.options.yLabel || 'Y', ...errors.headers])
    for (const s of chart.series) s.points.forEach(([x, y], i) => lines.push([s.name, chart.options.categories?.[x] ?? (chart.options.xScale === 'time' ? timeText(x) : x), y, ...errors.cells(s, i)]))
  } else {
    const { low = 'Low', high = 'High', value = 'Value' } = columns
    const first = chart.series[0]
    check(first, 'missing series')
    const shared = chart.series.every(s => s.edges.length === first.edges.length && s.edges.every((e, i) => e === first.edges[i]))
    if (shared) {
      lines.push([low, high, ...chart.series.map(s => columns.value ? s.name + ' (' + value + ')' : s.name)])
      first.values.forEach((_, i) => lines.push([first.edges[i], first.edges[i + 1], ...chart.series.map(s => s.values[i])]))
    } else {
      lines.push(['Series', low, high, value])
      for (const s of chart.series) s.values.forEach((v, i) => lines.push([s.name, s.edges[i], s.edges[i + 1], v]))
    }
  }
  return lines
}
export const chartCsv = (chart: XYChart | DistributionChart, columns: { low?: string; high?: string; value?: string } = {}): string =>
  chartCells(chart, columns).map(row => csvRow(...row)).join('\r\n') + '\r\n'
