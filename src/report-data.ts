import { check, reportLimits, type Point } from './report-core.js'
import { plainText } from './rich-text.js'
import { errorEnds, readXYChart, type XYChart, type XYSeries } from './report-xy.js'
import type { DistributionChart } from './report-distribution.js'

const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/

/** Parse an entire spreadsheet selection or reject it at the first invalid row. */
function selection(input: string, bins = false) {
  check(input.length <= 3_000_000, 'selection too large')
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
    check(rows.length < reportLimits.points && cells.length <= reportLimits.points, 'too many measurements')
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
  const rows = selection(input)
  const points = rows.map(([x, y]): Point => [x, y])
  // Errors describe the measurements they came with.
  const { xErrors: _x, yErrors: _y, ...old } = series[index] ?? { points }
  const errors: Partial<XYSeries> = rows[0].length === 2 ? {} : { yErrors: rows.map(r => r[r.length - 1]), ...(rows[0].length === 4 ? { xErrors: rows.map(r => r[2]) } : {}) }
  series[index] = { ...old, ...errors, name: name.trim() || series[index]?.name || 'Series ' + (index + 1), points }
  return readXYChart({ ...chart, series })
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

/** Lower and upper ends of the error bars of a chart that has any. */
export function errorColumns(chart: XYChart) {
  const axes = ([['xErrors', 0, 'X'], ['yErrors', 1, 'Y']] as const).filter(([key]) => chart.series.some(s => s[key]))
  return {
    headers: axes.flatMap(([, , name]) => [name + ' lower', name + ' upper']),
    cells: (s: XYSeries, i: number): (string | number)[] => axes.flatMap(([key, axis]): (string | number)[] => {
      const error = s[key]?.[i]
      return error == null ? ['', ''] : errorEnds(s.points[i][axis], error)
    }),
  }
}

/** The original data as rows of cells, including hidden series, never rounded SVG coordinates. */
export function chartCells(chart: XYChart | DistributionChart, columns: { low?: string; high?: string; value?: string } = {}): (string | number)[][] {
  const lines: (string | number)[][] = []
  if (chart.kind === 'xy') {
    const errors = errorColumns(chart)
    lines.push(['Series', chart.options.xLabel || 'X', chart.options.yLabel || 'Y', ...errors.headers])
    for (const s of chart.series) s.points.forEach(([x, y], i) => lines.push([s.name, chart.options.categories?.[x] ?? x, y, ...errors.cells(s, i)]))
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
