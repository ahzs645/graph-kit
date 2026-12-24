/** A table's bars as a figure for `renderChartSvg`, the chart editor and reports. */
import { check } from './report-core.js'
import { readFigure, type Figure } from './report.js'
import {
  cut,
  fieldName,
  scaleOf,
  tableSeries,
  type ChartData,
  type TableChart,
  type TableNames,
} from './table-chart.js'

export interface TableFigureOptions extends TableNames {
  title?: string
  xLabel?: string
  yLabel?: string
  width?: number
  height?: number
}
/** The most categories a printed bar chart takes. */
const mostPrinted = 64
export function tableFigure(c: TableChart, data: ChartData, options: TableFigureOptions = {}): Figure {
  check(data.groups.length, 'the table has nothing to draw')
  const { title, xLabel, yLabel, width = 900, height = 480 } = options
  if (c.type === 'histogram') {
    const field = c.fields[0]
    const color = options.colors?.['']
    return readFigure({
      kind: 'histogram',
      version: 1,
      options: { title: title ?? 'Distribution of ' + fieldName(field, options) },
      unit: xLabel ?? fieldName(field, options),
      bins: data.groups.map(({ edges: [from, to] = [0, 1], values: [count] }) => ({
        // One value everywhere has no width of its own.
        ...(from === to ? { from: from - 0.5, to: to + 0.5 } : { from, to }),
        count,
        ...(color ? { color } : {}),
      })),
      below: 0,
      above: 0,
      missing: data.empty,
    })
  }
  check(
    data.groups.length <= mostPrinted,
    `a printed bar chart holds ${mostPrinted} categories, and this has ${data.groups.length}`,
  )
  // Rows drawn one by one can share a name, which the figure's axis does not allow.
  const taken = new Set<string>()
  const categories = data.groups.map(({ label }) => {
    const base = cut(label.trim(), 80) || '(blank)'
    let name = base
    for (let i = 2; taken.has(name); i++) name = `${base} (${i})`
    taken.add(name)
    return name
  })
  // A field without a single number has nothing to print.
  const series = tableSeries(data, options)
    .series.map(({ label, color, values }) => ({
      name: label,
      color,
      points: values.flatMap((value, i) => (value === null ? [] : [[i, value]])),
    }))
    .filter(({ points }) => points.length)
  check(series.length, 'the table has nothing to draw')
  // Round steps, and the chart's own ends of the axis where it sets them.
  const own = scaleOf({ ...c, interval: null }, data, 5)
  // A printed axis holds fewer steps than one on screen.
  const interval = c.interval && (own.to - own.from) / c.interval <= 90 ? c.interval : null
  const { from, to, ticks } = own
  const step = interval ?? (ticks.length > 1 ? ticks[1] - ticks[0] : to - from)
  const round = (value: number) => Number(value.toPrecision(12))
  const axis = {
    yMin: c.minimum === null ? round(Math.floor(from / step + 1e-9) * step) : from,
    yMax: c.maximum === null ? round(Math.ceil(to / step - 1e-9) * step) : to,
    yStep: round(step),
  }
  return readFigure({
    kind: 'xy',
    version: 1,
    options: {
      view: 'bar',
      width,
      height,
      legend: series.length > 1 ? 'bottom' : 'none',
      grid: true,
      categories,
      xLabel: xLabel ?? fieldName(c.category, options),
      yLabel: yLabel ?? (series.length === 1 ? series[0].name : ''),
      ...axis,
      ...(title ? { title } : {}),
    },
    series,
  })
}
