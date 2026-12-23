import { check, reportLimits, type Point } from './report-core.js'
import { plainText } from './rich-text.js'
import { readXYChart, type XYChart } from './report-xy.js'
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
    check((bins || cells.length === 2) && cells.every(s => decimal.test(s) && Number.isFinite(Number(s))),
      'Row ' + (i + 1) + (bins ? ' has an invalid measurement.' : ' needs two numbers. Paste X and Y columns without headings.'))
    check(rows.length < reportLimits.points && cells.length <= reportLimits.points, 'too many measurements')
    rows.push(cells.map(Number))
  }
  check(rows.length, 'paste measurements first')
  return rows
}

/** Append at series.length or replace one series in an independent copy. */
export function pasteXYSeries(chart: XYChart, input: string, index: number, name = ''): XYChart {
  check(Number.isInteger(index) && index >= 0 && index <= chart.series.length, 'choose a series')
  const series = chart.series.slice()
  const points = selection(input).map(([x, y]): Point => [x, y])
  series[index] = { ...series[index], name: name.trim() || series[index]?.name || 'Series ' + (index + 1), points }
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

/** Export the original data, including hidden series, never rounded SVG coordinates. */
export function chartCsv(chart: XYChart | DistributionChart, columns: { low?: string; high?: string; value?: string } = {}): string {
  const lines: string[] = []
  if (chart.kind === 'xy') {
    lines.push(csvRow('Series', chart.options.xLabel || 'X', chart.options.yLabel || 'Y'))
    for (const s of chart.series) for (const [x, y] of s.points) lines.push(csvRow(s.name, chart.options.categories?.[x] ?? x, y))
  } else {
    const { low = 'Low', high = 'High', value = 'Value' } = columns
    const first = chart.series[0]
    check(first, 'missing series')
    const shared = chart.series.every(s => s.edges.length === first.edges.length && s.edges.every((e, i) => e === first.edges[i]))
    if (shared) {
      lines.push(csvRow(low, high, ...chart.series.map(s => columns.value ? s.name + ' (' + value + ')' : s.name)))
      first.values.forEach((_, i) => lines.push(csvRow(first.edges[i], first.edges[i + 1], ...chart.series.map(s => s.values[i]))))
    } else {
      lines.push(csvRow('Series', low, high, value))
      for (const s of chart.series) s.values.forEach((v, i) => lines.push(csvRow(s.name, s.edges[i], s.edges[i + 1], v)))
    }
  }
  return lines.join('\r\n') + '\r\n'
}
