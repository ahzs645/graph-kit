import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpolateBlues, interpolateCividis, interpolateGreys, interpolateRdBu, interpolateViridis, rgb } from 'd3'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartSeriesFields } from '../dist/react/ChartEditor.js'
import { densityCells } from '../dist/print-density.js'
import { colorScale } from '../dist/report-color.js'
import { chartCsv, paletteColor, pasteColorValues, pasteXYSeries, readChart, renderChartSvg } from '../dist/report.js'

let seed = 11
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const cloud = Array.from({ length: 4000 }, () => [random() * 10, random() ** 2 * 10])
const chart = (series, options = {}, publication = { preset: 'journal' }) => ({
  kind: 'xy', version: 1, publication, series: [{ name: 'S', points: [[1, 2], [4, 5], [6, 4], [9, 8]], ...series }],
  options: { view: 'scatter', width: 900, height: 600, legend: 'none', xLabel: 'A', yLabel: 'B', xMin: 0, xMax: 10, yMin: 0, yMax: 10, ...options },
})
const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
const axis = { lo: 0, hi: 10 }

test('palettes match the published ones', () => {
  for (const [name, f] of [['viridis', interpolateViridis], ['cividis', interpolateCividis], ['greys', (t) => interpolateGreys(0.15 + 0.85 * t)], ['blues', (t) => interpolateBlues(0.15 + 0.85 * t)], ['rdbu', interpolateRdBu]])
    for (let i = 0; i <= 200; i++) {
      const a = rgb(paletteColor(name, i / 200)), b = rgb(f(i / 200))
      for (const c of 'rgb') near(a[c], b[c], 4.01)
    }
})

test('squares count what a plain loop counts', () => {
  const cells = densityCells(cloud, { shape: 'square', across: 20 }, axis, axis, 1)
  const expected = new Map()
  for (const [x, y] of cloud) { const key = Math.floor(x / 0.5) + ' ' + Math.floor(y / 0.5); expected.set(key, (expected.get(key) ?? 0) + 1) }
  assert.equal(cells.length, expected.size)
  for (const { count, corners: [[u, v]] } of cells) assert.equal(count, expected.get(Math.round(u * 20) + ' ' + Math.round(v * 20)))
  // The far edges belong to the last cells.
  assert.equal(densityCells([[10, 10]], { shape: 'square', across: 20 }, axis, axis, 1).length, 1)
})

test('each point is counted once, in the hexagon with the nearest centre', () => {
  const ratio = 0.7, across = 14
  const cells = densityCells(cloud, { across }, axis, axis, ratio)
  assert.equal(cells.reduce((sum, c) => sum + c.count, 0), cloud.length)
  // Every centre of the lattice, by brute force.
  const w = 1 / across, step = (w / Math.sqrt(3)) * 1.5, centres = []
  for (let j = 0; j * step < ratio + w; j++) for (let i = -1; i <= across + 1; i++) centres.push([(i + (j % 2) / 2) * w, j * step])
  const counts = new Map()
  for (const [x, y] of cloud) {
    let best = 0, least = Infinity
    centres.forEach(([a, b], k) => { const d = (a - x / 10) ** 2 + (b - (y / 10) * ratio) ** 2; if (d < least) { least = d; best = k } })
    counts.set(best, (counts.get(best) ?? 0) + 1)
  }
  assert.deepEqual(cells.map((c) => c.count).sort((a, b) => a - b), [...counts.values()].sort((a, b) => a - b))
  for (const { corners } of cells) for (const [u, v] of corners) assert.ok(u > -1e-9 && u < 1 + 1e-9 && v > -1e-9 && v < 1 + 1e-9)
  // Points outside the axes are in no cell.
  assert.deepEqual(densityCells([[-1, 5], [5, 11]], {}, axis, axis, 1), [])
})

test('a density chart draws cells and a bar, and no markers', () => {
  const svg = renderChartSvg(chart({ points: cloud, density: { across: 25 }, fit: { method: 'ols', band: false, show: ['n'] } }, {}, { preset: 'journal', aspect: { mode: 'equal' } }))
  assert.doesNotMatch(svg, /<circle/)
  assert.ok(texts(svg).includes('Count') && texts(svg).some((t) => /4000/.test(t)))
  assert.ok(svg.indexOf('stroke-width="0.3"') < svg.indexOf('OLS') || !svg.includes('OLS'))
  // Small counts have whole ticks.
  const few = texts(renderChartSvg(chart({ density: {} })))
  assert.ok(few.includes('1') && !few.includes('0.5'))
  assert.throws(() => renderChartSvg(chart({ density: {} }, { xMin: 20, xMax: 30 })), /no measurements inside/)
  assert.match(renderChartSvg(chart({ points: cloud, density: {} }, { colorScale: { scale: 'log', label: 'Hours' } })), /Hours/)
})

test('points take the colour of their value', () => {
  const svg = renderChartSvg(chart({ colorValues: [0, 5, null, 10] }, { colorScale: { label: 'T (°C)', palette: 'cividis' }, legend: 'bottom' }, { preset: 'journal', legend: 'bottom' }))
  const fills = [...svg.matchAll(/<circle[^>]*fill="(#\w+)"/g)].map((m) => m[1])
  assert.deepEqual(fills.slice(0, 4), [paletteColor('cividis', 0), paletteColor('cividis', 0.5), '#b3b3b3', paletteColor('cividis', 1)])
  assert.ok(texts(svg).includes('No value') && texts(svg).includes('T (°C)'))
  assert.doesNotMatch(renderChartSvg(chart({ colorValues: [0, 5, 7, 10] }, { colorScale: { label: 'T', bar: false } })), />T</)
})

test('a scale has ends, a middle and logs', () => {
  const two = colorScale({ palette: 'rdbu' }, [-2, 0, 10])
  assert.equal(two.color(0), paletteColor('rdbu', 0.5))
  assert.equal(two.color(10), paletteColor('rdbu', 1))
  assert.equal(two.color(-2), paletteColor('rdbu', 0.4))
  assert.equal(colorScale({ palette: 'rdbu', center: 4, reverse: true }, [2, 10]).color(10), paletteColor('rdbu', 0))
  const log = colorScale({ scale: 'log' }, [1, 100])
  assert.equal(log.color(10), paletteColor('viridis', 0.5))
  const cut = colorScale({ min: 2, max: 5 }, [1, 9])
  assert.ok(cut.under && cut.over && cut.color(9) === paletteColor('viridis', 1))
  assert.throws(() => colorScale({ scale: 'log' }, [0, 1]), /above zero/)
  assert.equal(renderChartSvg(chart({ colorValues: [0, 5, 7, 10] }, { colorScale: { min: 1, max: 8 } })).match(/<polygon/g).length, 2)
})

test('settings are checked', () => {
  for (const [series, options, message] of [
    [{ density: { across: 5 } }, {}, /cells across is 10 to 150/], [{ density: { shape: 'round' } }, {}, /hex or square/], [{ density: {}, draw: 'line' }, {}, /drawn as points/],
    [{ density: {}, yErrors: [1, 1, 1, 1] }, {}, /no error bars/], [{ density: {}, colorValues: [1, 2, 3, 4] }, {}, /cells or as coloured/], [{ colorValues: [1] }, {}, /one entry for each point/],
    [{ colorValues: [1, 2, 3, 'x'] }, {}, /a number or null/], [{ colorValues: [1, 2, 3, 4] }, { colorScale: { palette: 'jet' } }, /a palette is viridis/], [{}, { colorScale: { center: 1 } }, /needs the palette rdbu/],
    [{ points: Array(50001).fill([1, 1]) }, {}, /too many points/], [{ points: Array(200001).fill([1, 1]), density: {} }, {}, /up to 200000 points/],
  ]) assert.throws(() => readChart(chart(series, options)), message)
  const both = chart({ density: {} })
  both.series.push({ name: 'T', points: [[1, 1]], colorValues: [1] })
  assert.throws(() => readChart(both), /one colour scale/)
  const full = chart({ colorValues: [1, null, 3, 4] }, { colorScale: { label: 'T', palette: 'rdbu', reverse: true, min: -1, max: 9, center: 2, bar: false } })
  assert.deepEqual(readChart(full), full)
  assert.equal(readChart(chart({ points: Array(120000).fill([1, 1]), density: {} })).series[0].points.length, 120000)
})

test('values are pasted, exported and dropped with their points', () => {
  const c = pasteColorValues(chart({}), 'Temp\n1\n\n3\nNA\n', 0)
  assert.deepEqual(c.series[0].colorValues, [1, null, 3, null])
  assert.throws(() => pasteColorValues(chart({}), '1\n2', 0), /got 2 values for 4 points/)
  assert.equal(chartCsv({ ...c, options: { ...c.options, colorScale: { label: 'T' } } }).split('\r\n').slice(0, 3).join('|'), 'Series,A,B,T|S,1,2,1|S,4,5,')
  const old = { ...c, series: [{ ...c.series[0], labels: [{ point: 0, text: 'a' }, { point: 3, text: 'b' }] }] }
  const now = pasteXYSeries(old, '1\t1\n2\t2', 0).series[0]
  assert.equal(now.colorValues, undefined)
  assert.deepEqual(now.labels, [{ point: 0, text: 'a' }])
})

test('a fit over more than 50,000 points has no interval, and says so when asked', () => {
  const points = Array.from({ length: 50001 }, (_, i) => [i % 10, (i % 10) * 0.8 + (i % 3) * 0.1])
  const many = (fit) => texts(renderChartSvg(chart({ points, density: {}, fit: { method: 'ols', ...fit } }))).join('\n')
  assert.doesNotMatch(many({}), /CI/)
  assert.throws(() => many({ band: true }), /band is computed for up to 50000 points/)
  assert.throws(() => many({ show: ['ci'] }), /interval is computed for up to 50000 points/)
})

test('the editor has the fields', () => {
  const html = renderToStaticMarkup(createElement(ChartSeriesFields, { chart: chart({ density: {} }), onChange() {} }))
  for (const name of ['Number of points in hexagons', 'Cells across the plot', 'Palette', 'Cividis', 'Hide the colour bar']) assert.ok(html.includes(name), name)
})
