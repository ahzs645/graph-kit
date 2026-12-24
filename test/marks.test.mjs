import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chartTable } from '../dist/editor.js'
import { chartCsv, markerShapes, pasteXYSeries, readChart, renderChartSvg } from '../dist/report.js'

const chart = (series, options, publication = { preset: 'journal' }) => ({
  kind: 'xy', version: 1, publication, series: [{ name: 'S', points: [[2, 4], [6, 8]], ...series }],
  options: { view: 'scatter', width: 900, height: 600, legend: 'none', xLabel: 'A', yLabel: 'B', ...options },
})
const lines = (svg, stroke) => [...svg.matchAll(new RegExp(`<path d="M([\\d.]+) ([\\d.]+) L([\\d.]+) ([\\d.]+)" fill="none" stroke="${stroke}"`, 'g'))].map((m) => m.slice(1).map(Number))

test('error bars reach their ends on both axes, widen the range and count one-sided lengths', () => {
  const spec = chart({ color: '#112233', xErrors: [1, null], yErrors: [[1, 3], 0] }, { xMin: 0, xMax: 10, yMin: 0, yMax: 10 })
  const svg = renderChartSvg(spec)
  const [, x, y, w, h] = svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).map(Number)
  const near = (got, want) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 0.03, got + ' is not ' + want))
  const [level, upright] = lines(svg, '#112233')
  near(level, [x + 0.1 * w, y + 0.6 * h, x + 0.3 * w, y + 0.6 * h])
  near(upright, [x + 0.2 * w, y + 0.7 * h, x + 0.2 * w, y + 0.3 * h])
  assert.ok([...renderChartSvg(chart({ yErrors: [0, 20] })).matchAll(/>(\d+)</g)].some((m) => Number(m[1]) >= 28))
})

test('error bars are checked against the points and the view', () => {
  for (const [series, options, message] of [
    [{ yErrors: [1] }, {}, /one entry for each point/], [{ xErrors: [1, -1] }, {}, /zero or more/], [{ yErrors: [1, [1]] }, {}, /pair/],
    [{ xErrors: [1, 1] }, { view: 'bar' }, /Y error bars/], [{ yErrors: [1, 1] }, { view: 'bar', stacked: true }, /side by side/],
    [{ marker: 'star' }, {}, /marker shape/],
  ]) assert.throws(() => readChart(chart(series, options)), message)
  assert.equal(lines(renderChartSvg(chart({ yErrors: [1, 1] }, { view: 'bar', horizontal: true })), '#000000').length, 2)
})

test('markers have a shape and may be open, and a chart that uses them needs no print settings', () => {
  const seen = markerShapes.flatMap((marker) => [false, true].map((open) => renderChartSvg(chart({ marker, open }, {}, {}))))
  assert.equal(new Set(seen).size, 8)
  assert.match(seen[1], /<circle[^>]*fill="#ffffff" stroke="#2a78d6"/)
  assert.doesNotMatch(seen[0], /data-width-mm/)
  assert.match(seen[0], /^<svg[^>]* width="900"/)
  // A line shows markers only when it is given a shape.
  const count = (series) => (renderChartSvg(chart(series, { view: 'line' })).match(/<polygon/g) ?? []).length
  assert.equal(count({ marker: 'diamond' }), 2)
  assert.equal(count({}), 0)
  const panel = (series) => renderChartSvg({ kind: 'panels', version: 1, options: { title: 'T' }, xLabel: 'x', panels: [{ label: 'P', unit: 'u', series: [{ name: 'S', marksOnly: true, points: [{ x: 1, y: 1 }], ...series }] }] })
  assert.match(panel({ marker: 'triangle', open: true }), /<polygon[^>]*fill="#ffffff"/)
})

test('errors are pasted, listed and exported with their points', () => {
  const four = pasteXYSeries(chart({ yErrors: [1, 1] }), '1\t2\t0.1\t0.2\n3\t4\t0.3\t0.4', 0)
  assert.deepEqual([four.series[0].xErrors, four.series[0].yErrors], [[0.1, 0.3], [0.2, 0.4]])
  assert.deepEqual(pasteXYSeries(four, '1\t2\t0.5', 0).series[0], { name: 'S', points: [[1, 2]], yErrors: [0.5] })
  assert.deepEqual(pasteXYSeries(four, '1\t2', 0).series[0], { name: 'S', points: [[1, 2]] })
  assert.throws(() => pasteXYSeries(four, '1\t2\t3\n1\t2', 0), /same number of columns/)
  const spec = readChart(chart({ yErrors: [[1, 3], null] }))
  assert.equal(chartCsv(spec), 'Series,A,B,Y lower,Y upper\r\nS,2,4,3,7\r\nS,6,8,,\r\n')
  assert.deepEqual(chartTable(spec).headers, ['Series', 'A', 'B', 'Y lower', 'Y upper'])
  assert.deepEqual(chartTable(readChart(chart())).headers, ['Series', 'A', 'B'])
})
