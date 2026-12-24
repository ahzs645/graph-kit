import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartesianPlot } from '../dist/react/CartesianPlot.js'
import { renderChartSvg } from '../dist/report.js'
import { layoutOf, leastSize } from '../dist/table-chart-layout.js'
import {
  aggregate,
  chartData,
  cut,
  formatNumber,
  mostGroups,
  plain,
  scaleOf,
  shareOf,
  tableSeries,
} from '../dist/table-chart.js'
import { tableFigure } from '../dist/table-figure.js'

const plainChart = {
  type: 'bar',
  category: '',
  aggregation: 'none',
  fields: [],
  bins: null,
  nulls: false,
  sort: 'x-asc',
  interval: null,
  minimum: null,
  maximum: null,
  labels: false,
  labelLimit: 11,
  orientation: 'auto',
  format: { category: 'none', decimals: 2, thousands: false },
  rotated: false,
  titles: { chart: 'Stands', x: 'KIND', y: 'HA' },
}
const rows = (...values) => values.map((v, i) => ({ id: String(i + 1), values: v }))
/** Two kinds and a record without one; an empty and a negative number. */
const stands = rows(
  { KIND: 'pine', HA: 1.1, NET: -4 },
  { KIND: 'Spruce', HA: 2.5, NET: 3 },
  { KIND: 'pine', HA: 2.2, NET: 6 },
  { KIND: null, HA: 10, NET: 1 },
  { KIND: 'Spruce', HA: null, NET: 2 },
  { KIND: 'pine', HA: 3.3, NET: 1 },
)
const chart = (change = {}) => ({
  ...plainChart,
  category: 'KIND',
  aggregation: 'count',
  ...change,
})
const bars = (c, from = stands) => chartData(c, from).groups.map((g) => [g.label, ...g.values])
test('Bars are counted, summed, averaged and ranged', () => {
  assert.deepEqual(bars(chart()), [
    ['pine', 3],
    ['Spruce', 2],
  ])
  // 1.1 + 2.2 + 3.3 is 6.6, without the 6.6000000000000005 of plain addition.
  assert.deepEqual(bars(chart({ aggregation: 'sum', fields: ['HA', 'NET'] })), [
    ['pine', 6.6, 3],
    ['Spruce', 2.5, 5],
  ])
  assert.deepEqual(bars(chart({ aggregation: 'mean', fields: ['HA', 'NET'] })), [
    ['pine', 2.2, 1],
    ['Spruce', 2.5, 2.5],
  ])
  assert.deepEqual(bars(chart({ aggregation: 'min', fields: ['NET'] })), [
    ['pine', -4],
    ['Spruce', 2],
  ])
  assert.deepEqual(bars(chart({ aggregation: 'max', fields: ['NET'] })), [
    ['pine', 6],
    ['Spruce', 3],
  ])
  assert.deepEqual(bars(chart({ aggregation: 'none', fields: ['NET'] })), [
    ['pine', -4],
    ['pine', 6],
    ['pine', 1],
    ['Spruce', 3],
    ['Spruce', 2],
  ])
  assert.deepEqual([aggregate('sum', [null]), aggregate('mean', []), aggregate('count', [])], [null, null, 0])
})
test('Empty categories and values are left out and counted, or given a bar', () => {
  const sum = chart({ aggregation: 'sum', fields: ['HA'] })
  assert.partialDeepStrictEqual(chartData(sum, stands), { records: 6, uncategorised: 1, empty: 1, total: 2 })
  assert.deepEqual(bars({ ...sum, nulls: true }), [
    ['<Null>', 10],
    ['pine', 6.6],
    ['Spruce', 2.5],
  ])
  assert.deepEqual(bars(sum, rows({ KIND: 'a', HA: null }, { KIND: '', HA: 0 })), [
    ['(blank)', 0],
    ['a', null],
  ])
})
test('Bars are sorted by name or by value, numbers as numbers', () => {
  const by = (sort) => bars(chart({ aggregation: 'sum', fields: ['NET'], sort, nulls: true })).map(([name]) => name)
  assert.deepEqual(by('x-desc').slice(0, 2), ['Spruce', 'pine'])
  assert.deepEqual(by('y-asc'), ['<Null>', 'pine', 'Spruce'])
  assert.deepEqual(by('y-desc'), ['Spruce', 'pine', '<Null>'])
  assert.deepEqual(
    bars(chart({ category: 'N' }), rows({ N: 10 }, { N: 9 }, { N: 100 })).map(([name]) => name),
    ['9', '10', '100'],
  )
})
test('Only so many categories are drawn, and the rest are counted', () => {
  const many = Array.from({ length: 250 }, (_, i) => ({ id: String(i), values: { KIND: i } }))
  const data = chartData(chart(), many)
  assert.deepEqual([data.total, data.groups.length, data.groups.at(-1).label], [250, mostGroups, '99'])
})
test('A histogram puts every number in one bin, the highest in the last', () => {
  const values = rows(...[0, 1, 2, 2.5, 5, 7.5, 9, 10, null].map((HA) => ({ HA })))
  const c = { ...plainChart, type: 'histogram', aggregation: 'count', fields: ['HA'], bins: 4 }
  const data = chartData(c, values)
  assert.deepEqual(
    data.groups.map((g) => [g.label, g.values[0]]),
    [
      ['0 – 2.5', 3],
      ['2.5 – 5', 1],
      ['5 – 7.5', 1],
      ['7.5 – 10', 3],
    ],
  )
  assert.equal(data.empty, 1)
  assert.deepEqual(
    chartData(c, rows({ HA: 4 }, { HA: 4 })).groups.map((g) => [g.label, g.values[0]]),
    [['4', 2]],
  )
  // Edges of thirds and tenths don't lose or double a record.
  const tenths = rows(...Array.from({ length: 11 }, (_, i) => ({ HA: i / 10 })))
  assert.deepEqual(
    chartData({ ...c, bins: 10 }, tenths).groups.map((g) => g.values[0]),
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  )
})
test('Selected records are shown as their share of a bar', () => {
  const byId = new Map(stands.map((row) => [row.id, row]))
  const pine = (c, field, ...ids) => shareOf(c, chartData(c, stands).groups[0], field, byId, new Set(ids))
  assert.equal(pine(chart(), '', '1', '3'), 2)
  assert.equal(pine(chart(), '', '2'), null)
  assert.equal(pine(chart(), '', '1', '3', '6'), 'all')
  assert.equal(pine(chart({ aggregation: 'sum', fields: ['HA'] }), 'HA', '1', '3'), 3.3)
  // -4 of -4 + 6 + 1 is no part of a bar of 3, and a mean has no parts at all.
  assert.equal(pine(chart({ aggregation: 'sum', fields: ['NET'] }), 'NET', '1'), 'some')
  assert.equal(pine(chart({ aggregation: 'mean', fields: ['HA'] }), 'HA', '1'), 'some')
})
test('The value axis has round steps, keeps 0 and takes the bounds and interval asked for', () => {
  const sum = chart({ aggregation: 'sum', fields: ['NET'] })
  const of = (change, ...values) => {
    const c = { ...sum, ...change }
    return scaleOf(c, chartData(c, rows(...values.map((NET, i) => ({ KIND: i, NET })))), 5)
  }
  assert.partialDeepStrictEqual(of({}, 0.3, 97), { from: 0, to: 97, ticks: [0, 20, 40, 60, 80] })
  assert.partialDeepStrictEqual(of({}, -7, 12), { from: -7, to: 12, ticks: [-5, 0, 5, 10] })
  assert.partialDeepStrictEqual(of({}, -7, -2), { from: -7, to: 0 })
  assert.partialDeepStrictEqual(of({}, 0, 0), { from: 0, to: 1 })
  assert.partialDeepStrictEqual(of({ minimum: -10, maximum: 30, interval: 15 }, 12), {
    from: -10,
    to: 30,
    ticks: [0, 15, 30],
    crowded: false,
  })
  assert.equal(of({ interval: 0.001 }, 12).crowded, true)
  // A count has no halves.
  assert.deepEqual(scaleOf(chart(), chartData(chart(), stands), 20).ticks, [0, 1, 2, 3])
})
test('Numbers and names are written as asked', () => {
  const format = (category, decimals = 2, thousands = false) => ({
    category,
    decimals,
    thousands,
  })
  assert.deepEqual([72.482181234, 5, 0.000012345, -0.0000001 * 0].map(plain), ['72.48218', '5', '0.0000123', '0'])
  assert.equal(formatNumber(1234567.891, format('numeric')), '1234567.89')
  assert.equal(formatNumber(-1234567.891, format('numeric', 1, true)), '-1,234,567.9')
  assert.equal(formatNumber(123.4567, format('numeric', 4, true)), '123.4567')
  assert.equal(formatNumber(1234, format('scientific', 1)), '1.2e+3')
  assert.equal(formatNumber(null, format('none')), '<Null>')
  assert.deepEqual([cut('Lodgepole pine', 11), cut('pine', 11)], ['Lodgepole p…', 'pine'])
})
test('Bars, names and labels stay inside the drawing', () => {
  const measure = (text, size) => text.length * size * 0.6
  const names = rows(
    ...Array.from({ length: 40 }, (_, i) => ({
      KIND: 'A very long name of a forest type ' + i,
      HA: (i - 10) * 1000.12345,
      NET: i,
    })),
  )
  for (const rotated of [false, true])
    for (const orientation of ['auto', 'horizontal', 'diagonal', 'vertical'])
      for (const fields of [['HA'], ['HA', 'NET']]) {
        const c = chart({ aggregation: 'sum', fields, labels: true, labelLimit: 60, rotated, orientation })
        const data = chartData(c, names)
        const least = leastSize(c, data)
        const [width, height] = [Math.max(700, least.width), Math.max(260, least.height)]
        const l = layoutOf(c, data, width, height, measure)
        assert.equal(l.bars.length, 40 * fields.length)
        for (const { box, label } of l.bars) {
          assert.ok(box.x >= l.plot.x - 0.01)
          assert.ok(box.x + box.width <= l.plot.x + l.plot.width + 0.01)
          assert.ok(box.y >= l.plot.y - 0.01)
          assert.ok(box.y + box.height <= l.plot.y + l.plot.height + 0.01)
          if (label) assert.equal(label.x > 0 && label.x < width && label.y > 0 && label.y < height, true)
        }
        assert.ok(l.plot.height > 60)
        const zero = rotated ? l.zero - l.plot.x : l.plot.y + l.plot.height - l.zero
        assert.ok(Math.abs(zero / (rotated ? l.plot.width : l.plot.height) - 10 / 39) < 1e-3)
      }
})

const names = { names: { HA: 'Area, ha', '': 'Stands' } }
test('Bars go to the live plot, a missing one as null, and each keeps its records', () => {
  const data = chartData(chart({ aggregation: 'sum', fields: ['HA', 'NET'] }), [
    ...stands,
    ...rows({ KIND: 'none', NET: 1 }),
  ])
  const { labels, series } = tableSeries(data, names)
  assert.deepEqual(labels, ['none', 'pine', 'Spruce'])
  assert.deepEqual(
    series.map((s) => [s.id, s.label, s.values]),
    [
      ['HA', 'Area, ha', [null, 6.6, 2.5]],
      ['NET', 'NET', [1, 3, 5]],
    ],
  )
  const html = renderToStaticMarkup(
    createElement(CartesianPlot, { label: 'Stands', width: 420, height: 220, labels, series }),
  )
  assert.match(html, /Spruce/)
  assert.deepEqual(data.groups[1].ids, ['1', '3', '6'])
})

test('Bars go to a printed figure, with names made unique and empty fields left out', () => {
  const each = chart({ aggregation: 'none', fields: ['NET', 'NOTHING'] })
  const figure = tableFigure(each, chartData(each, stands), { ...names, title: 'Net' })
  assert.deepEqual(figure.options.categories, ['pine', 'pine (2)', 'pine (3)', 'Spruce', 'Spruce (2)'])
  assert.deepEqual(
    figure.series.map((s) => [s.name, s.points]),
    [
      [
        'NET',
        [
          [0, -4],
          [1, 6],
          [2, 1],
          [3, 3],
          [4, 2],
        ],
      ],
    ],
  )
  assert.match(renderChartSvg(figure), /^<svg/)
  const many = rows(...Array.from({ length: 65 }, (_, KIND) => ({ KIND })))
  assert.throws(() => tableFigure(chart(), chartData(chart(), many)), /holds 64 categories, and this has 65/)
  assert.throws(() => tableFigure(chart(), chartData(chart(), [])), /nothing to draw/)
})

test('A printed bar chart has round steps and keeps the ends of the axis that the chart sets', () => {
  const axis = (change) => {
    const c = chart({ aggregation: 'sum', fields: ['HA'], ...change })
    const { yMin, yMax, yStep } = tableFigure(
      c,
      chartData(c, rows({ KIND: 'a', HA: 618.5 }, { KIND: 'b', HA: -40 })),
    ).options
    return [yMin, yMax, yStep]
  }
  assert.deepEqual(axis(), [-200, 800, 200])
  assert.deepEqual(axis({ minimum: -50, maximum: 700, interval: 150 }), [-50, 700, 150])
  // An interval that would draw too many lines is not used.
  assert.deepEqual(axis({ interval: 0.1 }), [-200, 800, 200])
  assert.deepEqual(axis({ interval: 4 }), [-200, 800, 200])
})

test('A histogram goes to a printed figure with its edges and the number of missing values', () => {
  const c = { ...plainChart, type: 'histogram', aggregation: 'count', fields: ['HA'], bins: 2 }
  const figure = tableFigure(c, chartData(c, rows({ HA: 0 }, { HA: 1 }, { HA: 4 }, { HA: null })), names)
  assert.deepEqual(
    figure.bins.map(({ from, to, count }) => [from, to, count]),
    [
      [0, 2, 2],
      [2, 4, 1],
    ],
  )
  assert.equal(figure.missing, 1)
  assert.match(renderChartSvg(figure), /Area, ha/)
  const one = tableFigure(c, chartData(c, rows({ HA: 4 }, { HA: 4 })))
  assert.deepEqual(
    one.bins.map(({ from, to, count }) => [from, to, count]),
    [[3.5, 4.5, 2]],
  )
})
