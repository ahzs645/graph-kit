import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readChart, renderChartSvg, distributionPoints, chartDataUrl, moveSeries, seriesStyle,
  chartCsv, pasteXYSeries, parseBinValues,
} from '../dist/report.js'
import { chartPngDataUrl } from '../dist/report-browser.js'

const series = { name: 'A & B', edges: [1, 4, 16, 64], values: [25, 60, 15] }
const options = { width: 900, height: 480, view: 'bins', legend: 'bottom', percent: true }
const chart = { kind: 'distribution', version: 1, options, series: [series] }

test('log centres, upper boundaries and cumulative sums preserve the input', () => {
  assert.deepEqual(distributionPoints(series, 'bins'), [[2, 25], [8, 60], [32, 15]])
  assert.deepEqual(distributionPoints(series, 'cumulative'), [[1, 0], [4, 25], [16, 85], [64, 100]])
  const copy = readChart(JSON.parse(JSON.stringify(chart)))
  assert.deepEqual(copy, chart)
  copy.series[0].values[0] = 0
  assert.equal(series.values[0], 25)
})

test('changing view keeps the log scale, escapes labels and preserves palette slots', () => {
  const input = { ...chart, series: [{ ...series, hidden: true, name: 'skip' }, series] }
  const svg = renderChartSvg(input)
  const cumulative = renderChartSvg({ ...input, options: { ...options, view: 'cumulative', description: '<test>', grid: true } })
  const xLabels = s => [...s.matchAll(/<text x="([^"]+)" y="[^"]+" text-anchor="middle" font-size="14"[^>]*>([^<]+)<\/text>/g)]
    .map(m => [m[1], m[2]])
  assert.ok(xLabels(svg).length >= 2)
  assert.deepEqual(xLabels(svg), xLabels(cumulative))
  assert.doesNotMatch(svg, /skip|#e4e3df/)
  assert.match(cumulative, /#e4e3df/)
  assert.match(cumulative, /&lt;test&gt;/)
  assert.match(cumulative, /A &amp; B/)
  assert.match(cumulative, /stroke="#eb6834".*stroke-dasharray="6 3"/)
  assert.match(cumulative, />100<\/text>/)
  assert.equal(decodeURIComponent(chartDataUrl(input).split(',')[1]), svg)
})

test('empty bins, one reading, a narrow domain and manual limits remain finite', () => {
  for (const view of ['bins', 'cumulative']) {
    const single = { ...chart, options: { ...options, view, xMin: 9, xMax: 11, yMax: 0.15, legend: 'right' },
      series: [{ name: 'Only', edges: [9, 11], values: [0] }] }
    const svg = renderChartSvg(single)
    assert.doesNotMatch(svg, /NaN|Infinity/)
    assert.match(svg, view === 'bins' ? /<circle / : /<path /)
  }
})

test('malformed bins, nonpositive log bounds and untrusted styles fail validation', () => {
  for (const patch of [{ edges: [1, 4] }, { edges: [0, 1, 2, 3] }, { edges: [1, 4, 4, 9] },
    { values: [1, -2, 3] }, { values: [1, Infinity, 2] }, { hidden: true }, { color: 'url(x)' }])
    assert.throws(() => readChart({ ...chart, series: [{ ...series, ...patch }] }))
  for (const patch of [{ xMin: 0 }, { yMax: -1 }, { xMin: 2, xMax: 1 }, { view: 'line' }])
    assert.throws(() => readChart({ ...chart, options: { ...options, ...patch } }))
  assert.throws(() => readChart({ ...chart, version: 2 }))
})

test('pasting bins skips one heading, handles explicit boundaries and rejects gaps', () => {
  assert.deepEqual(parseBinValues('Sample 2\r\n1\n2.5\n0', 3), { values: [1, 2.5, 0] })
  assert.deepEqual(parseBinValues('1\t2.5\t0', 3), { values: [1, 2.5, 0] })
  assert.deepEqual(parseBinValues('low,high,value\n1,2,3\n2,5,7', 3), { edges: [1, 2, 5], values: [3, 7] })
  assert.deepEqual(parseBinValues('1,2,0.5', 1), { edges: [1, 2], values: [0.5] })
  for (const input of ['1,2,3\n3,4,5', '1\nNA\n3', '1\n2,\n3', '1\n-2\n3', 'A,2,3\n1,2,3', '2\n3'])
    assert.throws(() => parseBinValues(input, 3))
})

test('CSV exports all raw bins, including hidden series with different boundaries', () => {
  const other = { ...series, hidden: true, name: 'Test, "2"' }
  const shared = chartCsv({ ...chart, series: [series, other] })
  assert.equal(shared, 'Low,High,A & B,"Test, ""2"""\r\n1,4,25,25\r\n4,16,60,60\r\n16,64,15,15\r\n')
  const mixed = chartCsv({ ...chart, series: [series, { ...other, edges: [1, 2], values: [5] }] })
  assert.ok(mixed.startsWith('Series,Low,High,Value\r\n'))
  assert.ok(mixed.endsWith('"Test, ""2""",1,2,5\r\n'))
})

test('clipboard edits are atomic and series colours follow reordering', () => {
  const draft = { kind: 'xy', version: 1, options: { ...options, view: 'line' }, series: [] }
  const a = pasteXYSeries(draft, '1\t2\n2\t1e2', 0, 'A')
  const b = pasteXYSeries(a, '1,-1\n2,0', 1, 'B')
  const moved = moveSeries(b.series, 1, 0)
  assert.deepEqual(seriesStyle(moved[0], 0), seriesStyle(b.series[1], 1))
  assert.deepEqual(seriesStyle(moved[1], 1), seriesStyle(b.series[0], 0))
  assert.equal(a.series.length, 1)
  assert.throws(() => pasteXYSeries(a, '1,2\n2,', 0), /Row 2/)
  assert.equal(chartCsv(a), 'Series,X,Y\r\nA,1,2\r\nA,2,100\r\n')
})

test('the PNG helper reports a missing browser without affecting SVG rendering', async () => {
  await assert.rejects(chartPngDataUrl(chart), /browser canvas/)
  assert.match(renderChartSvg(chart), /^<svg /)
})
