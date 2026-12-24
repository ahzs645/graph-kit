import {
  readXYChart,
  readFigure,
  type XYChart,
  type ReportChart,
  type Point,
  type XYSeries,
  reportLimits,
  pasteXYSeries,
  publicationFor,
} from './report.js'
import { check, record } from './report-core.js'
import { errorColumns } from './report-data.js'
import { timeText } from './report-time.js'

/** Named assets and raw files take the same allowlisted validation path. */
export function openFigure(text: string) {
  check(text.length <= 5_000_000, 'chart file too large')
  const value = record(JSON.parse(text))
  check(value.renderer === undefined || value.renderer === 'graph-kit', 'unknown renderer')
  return readFigure(value.renderer === 'graph-kit' ? value.source : value)
}

/** Accept a raw specification or a Document Kit named chart asset. Never load URLs or SVG. */
export function openXYChart(text: string): XYChart {
  check(text.length <= 5_000_000, 'chart file too large')
  const input = record(JSON.parse(text))
  return readXYChart(input.renderer === 'graph-kit' ? input.source : input)
}

export function blankChart(): XYChart {
  return {
    kind: 'xy',
    version: 1,
    series: [],
    options: { view: 'bar', legend: 'bottom', width: 900, height: 480, grid: true },
  }
}

/** Paste a labelled sheet. Each series occupies one column. An empty cell is a missing reading. */
export function categorySheet(chart: XYChart, text: string): XYChart {
  check(text.length <= 3_000_000, 'sheet too large')
  const rows = text
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((cell) => cell.trim()))
  const [axis, ...names] = rows.shift()!
  check(
    names.length > 0 && names.length <= reportLimits.series && names.every(Boolean),
    'include tab-separated column headings',
  )
  const series: XYSeries[] = names.map((name) => ({ name, points: [] }))
  const categories = rows.map(([category, ...cells], i) => {
    check(cells.length <= names.length, 'unexpected column at row ' + (i + 2))
    cells.forEach((cell, j) => {
      if (!cell) return
      check(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(cell), 'expected a number at row ' + (i + 2))
      series[j].points.push([i, Number(cell)])
    })
    return category
  })
  const options = { ...chart.options, view: 'bar' as const, xLabel: axis, categories }
  for (const key of ['maxGap', 'xTicks', 'xStep', 'xMin', 'xMax', 'annotations'] as const) delete options[key]
  const publication = chart.publication && publicationFor('bar', chart.publication)
  return readXYChart({ kind: 'xy', version: 1, options, series, publication })
}

/** Replacing measurements invalidates provenance. Clear any previous instrument attribution. */
export function pasteMeasurements(chart: XYChart, text: string, target: number) {
  const result = pasteXYSeries(chart, text, target)
  delete result.source
  return result
}

export function chartTable(chart: ReportChart) {
  const rows: Array<(string | number)[]> = []
  const headers =
    chart.kind === 'xy'
      ? ['Series', chart.options.xLabel || 'X', chart.options.yLabel || 'Y', ...errorColumns(chart).headers]
      : ['Series', 'Lower edge', 'Upper edge', chart.options.yLabel || 'Value']
  if (chart.kind === 'xy') {
    for (const s of chart.series)
      if (!s.hidden)
        s.points.forEach(([x, y]: Point, i) =>
          rows.push([
            s.name,
            chart.options.categories?.[x] ?? chart.options.xTicks?.find((t) => t.value === x)?.label ?? (chart.options.xScale === 'time' ? timeText(x) : x),
            y,
            ...errorColumns(chart).cells(s, i),
          ]),
        )
  } else {
    for (const s of chart.series)
      if (!s.hidden) s.values.forEach((v, i) => rows.push([s.name, s.edges[i], s.edges[i + 1], v]))
  }
  return { headers, rows }
}
