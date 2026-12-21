import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { blankChart, categorySheet, chartTable, openXYChart, pasteMeasurements } from '../dist/editor.js'
import { ChartEditor, ChartTable } from '../dist/react/ChartEditor.js'
import { renderChartSvg, readChart } from '../dist/report.js'

const bars = categorySheet(blankChart(), 'Month\tRoads\tBlocks\nFeb\t2\t5\nJan\t-6\t-3\nMar\t\t0')
const withOptions = (chart, options) => ({ ...chart, options: { ...chart.options, ...options } })
test('named assets and raw charts reopen, and missing cells stay distinct from zero', () => {
  for (const asset of [bars, { renderer: 'graph-kit', source: bars }])
    assert.deepEqual(openXYChart(JSON.stringify(asset)), bars)
  assert.deepEqual(chartTable(bars).rows.slice(-2), [
    ['Blocks', 'Jan', -3],
    ['Blocks', 'Mar', 0],
  ])
  assert.equal(chartTable(bars).rows.length, 5)
  assert.throws(() => categorySheet(bars, 'Month\tA\nJan\tbad'))
  assert.throws(() => openXYChart('{"renderer":"unsafe"}'))
  assert.equal(pasteMeasurements({ ...bars, source: 'lab' }, '0\t4', 0).source, undefined)
})
test('horizontal stacking tracks each sign by category, including reordered points', () => {
  const chart = withOptions(bars, { stacked: true, horizontal: true, yMin: -9, yMax: 7 })
  const svg = renderChartSvg(chart)
  const rects = [...svg.matchAll(/<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)].map((m) =>
    m.slice(1).map(Number),
  )
  assert.equal(rects[0][0] + rects[0][2], rects[2][0])
  assert.equal(rects[3][0] + rects[3][2], rects[1][0])
  assert.ok(rects[0][1] < rects[1][1])
  assert.equal(rects[0][1], rects[2][1])
  const changed = structuredClone(chart)
  changed.series[1].points.reverse()
  assert.deepEqual(chartTable(changed).rows[2], ['Blocks', 'Mar', 0])
  assert.match(renderChartSvg(changed), new RegExp('x="' + rects[2][0] + '" y="' + rects[2][1] + '"'))
  changed.series[1].hidden = true
  assert.equal(chartTable(changed).rows.length, 2)
  assert.doesNotMatch(renderChartSvg(changed), /Blocks/)
  assert.match(renderChartSvg(withOptions(chart, { horizontal: false })), /Feb/)
})
test('XY labels and annotations escape markup, intervals are bounded and gaps stay open', () => {
  const line = withOptions(
    pasteMeasurements(withOptions(blankChart(), { view: 'line' }), '0 0\n1 1\n6 2'.replaceAll(' ', '\t'), 0),
    {
      maxGap: 2,
      xTicks: [
        { value: 0, label: 'A&B' },
        { value: 6, label: '<bad>' },
      ],
      yTicks: [{ value: 2, label: 'Top' }],
      annotations: [{ axis: 'y', value: 1, label: '<Limit>' }],
      description: '<sample>',
    },
  )
  const svg = renderChartSvg(line)
  for (const text of ['<desc>&lt;sample&gt;</desc>', 'A&amp;B', '&lt;bad&gt;', 'Top', '&lt;Limit&gt;', '<circle'])
    assert.ok(svg.includes(text))
  for (const options of [
    { xStep: 1 },
    { yTicks: [] },
    {
      xTicks: [
        { value: 0, label: 'a' },
        { value: 0, label: 'b' },
      ],
    },
    { stacked: true },
    { maxGap: -1 },
    { annotations: [{ axis: 'z', value: 1, label: 'b' }] },
  ])
    assert.throws(() => readChart(withOptions(line, options)))
  assert.throws(() => readChart(withOptions(line, { xTicks: undefined, xStep: 0.0001 })))
  assert.match(renderChartSvg(withOptions(line, { xTicks: undefined, xStep: 2 })), />4<\/text>/)
})
test('editor and data table render with labelled controls, a caption and column headers', () => {
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: bars }))
  for (const part of [
    'Chart JSON',
    'Horizontal',
    'Stacked',
    'Accessible description',
    '<caption>',
    'scope="col"',
    'scope="row"',
  ])
    assert.ok(html.includes(part))
  assert.ok(renderToStaticMarkup(createElement(ChartTable, { chart: bars })).includes('Feb'))
})
test('spreadsheet exports distinguish labels from signed numeric readings', async () => {
  const { chartCsv } = await import('../dist/report.js')
  assert.match(chartCsv(categorySheet(blankChart(), 'Area\t=Series\n@North\t-3')), /'=Series,'@North,-3/)
})
