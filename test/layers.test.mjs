import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartSeriesFields, ChartStyleFields } from '../dist/react/ChartEditor.js'
import { readChart, renderChartSvg } from '../dist/report.js'

const points = [[1, 2], [4, 5], [6, 4], [9, 8]]
const chart = (series, options = {}, publication = { preset: 'journal' }) => ({
  kind: 'xy', version: 1, publication, series: series.map((s, i) => ({ name: 'S' + i, points, color: ['#aa0000', '#00aa00', '#0000aa'][i], ...s })),
  options: { view: 'scatter', width: 900, height: 600, legend: 'none', xLabel: 'A', yLabel: 'B', xMin: 0, xMax: 10, yMin: 0, yMax: 10, ...options },
})
const frame = (svg) => svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).slice(1).map(Number)
const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))

test('one chart holds points, a curve and both, whatever its view', () => {
  for (const view of ['scatter', 'line']) {
    const svg = renderChartSvg(chart([{ draw: 'points' }, { draw: 'line' }, { draw: 'both' }], { view }))
    const has = (tag, paint) => (svg.match(new RegExp(`<${tag}[^>]*${paint}`, 'g')) ?? []).length
    assert.deepEqual([has('circle', 'fill="#aa0000"'), has('path', 'stroke="#aa0000"')], [4, 0], view)
    assert.deepEqual([has('circle', 'fill="#00aa00"'), has('path', 'stroke="#00aa00"')], [0, 1], view)
    assert.deepEqual([has('circle', 'fill="#0000aa"'), has('path', 'stroke="#0000aa"')], [4, 1], view)
  }
  // A curve over a scatter plot is solid. In a line chart the second line has the second dash, as before.
  assert.doesNotMatch(renderChartSvg(chart([{}, { draw: 'line' }])), /dasharray/)
  assert.match(renderChartSvg(chart([{}, { draw: 'line' }], { view: 'line' })), /dasharray/)
})

test('the draw order moves a series, and the legend keeps the order of the list', () => {
  const svg = renderChartSvg(chart([{ order: 1 }, {}], { legend: 'bottom' }, { preset: 'journal', legend: 'bottom' }))
  assert.ok(svg.indexOf('fill="#00aa00"') < svg.indexOf('fill="#aa0000"'))
  assert.ok(texts(svg).indexOf('S0') < texts(svg).indexOf('S1'))
  const sized = renderChartSvg(chart([{ markerSizePt: 8 }, { draw: 'line', lineWidthPt: 2 }]))
  assert.match(sized, /<circle[^>]*r="4" fill="#aa0000"/)
  assert.match(sized, /stroke="#00aa00" stroke-width="2"/)
})

test('ranges are shaded where they say, and lines cross the plot in their own colour', () => {
  const svg = renderChartSvg(chart([{}], { shades: [{ axis: 'x', from: 2, to: 4, color: '#123456' }, { axis: 'y', from: 7, opacity: 0.5, label: 'High' }], annotations: [{ axis: 'x', value: 5, label: '', color: '#654321', dash: '' }] }))
  const [x, y, w, h] = frame(svg)
  const rect = (fill) => svg.match(new RegExp(`<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)" fill="${fill}"`)).slice(1).map(Number)
  ;[x + 0.2 * w, y, 0.2 * w, h].forEach((v, i) => near(rect('#123456')[i], v))
  ;[x, y, w, 0.3 * h].forEach((v, i) => near(rect('#9aa0a6')[i], v))
  assert.match(svg, new RegExp(`<path d="M${(x + w / 2).toFixed(2).replace(/0$/, '')}[^>]*stroke="#654321"[^>]*stroke-linecap`))
  // Behind the marks.
  assert.ok(svg.indexOf('#123456') < svg.indexOf('<circle'))
})

test('a fit has its own colour and entry, and a band stands for error bars', () => {
  const svg = renderChartSvg(chart([{ fit: { method: 'ols', color: '#ff8800', dash: '4 3', lineWidthPt: 2, box: false } }], { legend: 'bottom' }, { preset: 'journal', legend: 'bottom' }))
  assert.match(svg, /<path[^>]*stroke="#ff8800" stroke-width="2"[^>]*dasharray/)
  assert.deepEqual(texts(svg).filter((t) => /S0|fit/.test(t)), ['S0', 'OLS fit'])
  assert.match(renderChartSvg(chart([{ draw: 'points', fit: { method: 'ols' } }], { view: 'line' })), /OLS/)
  const band = renderChartSvg(chart([{ draw: 'line', yErrors: [1, 1, null, 1], band: true }]))
  assert.equal(band.match(/<polygon/g).length, 1)
  assert.equal(band.match(/stroke="#aa0000"/g).length, 1)
})

test('labels stand beside their points, inside the plot and clear of each other', () => {
  const svg = renderChartSvg(chart([{ points: [[9.9, 5], [5, 5], [5.05, 5], [0.05, 9.9]], labels: [0, 1, 2, 3].map((point) => ({ point, text: 'Name ' + point })) }]))
  const [x, y, w, h] = frame(svg)
  const placed = [...svg.matchAll(/<text transform="translate\(([\d.]+) ([\d.]+)\)"[^>]*text-anchor="start"[^>]*>Name (\d)/g)].map((m) => ({ x: +m[1], y: +m[2] }))
  assert.equal(placed.length, 4)
  for (const p of placed) assert.ok(p.x > x && p.x + 24 < x + w && p.y > y && p.y < y + h)
  placed.forEach((p, i) => placed.slice(i + 1).forEach((q) => assert.ok(Math.abs(p.x - q.x) > 24 || Math.abs(p.y - q.y) >= 7.5, JSON.stringify([p, q]))))
  const side = (which) => Number(renderChartSvg(chart([{ labels: [{ point: 1, text: 'P', side: which }] }])).match(/translate\(([\d.]+) [\d.]+\)"[^>]*>P</)[1])
  assert.ok(side('left') < x + 0.4 * w && side('right') > x + 0.4 * w)
})

test('layers are checked, and refused on bars', () => {
  for (const [series, options, message] of [
    [{ draw: 'dots' }, {}, /points, line or both/], [{ order: 1000 }, {}, /-100 to 100/], [{ lineWidthPt: 0 }, {}, /line width is 0.25 to 6/], [{ band: true }, {}, /from yErrors/],
    [{ labels: [{ point: 4, text: 'x' }] }, {}, /from 0 to 3/], [{ labels: [{ point: 0, text: 'x', side: 'up' }] }, {}, /right, left, above or below/], [{ draw: 'line' }, { view: 'bar' }, /draw needs a line or scatter/],
    [{ draw: 'line', fit: { method: 'ols' } }, {}, /a fit needs/], [{ fit: { method: 'ols', color: 'red' } }, {}, /#rrggbb/],
    [{}, { shades: [{ axis: 'x' }] }, /a start or an end/], [{}, { shades: [{ axis: 'x', from: 2, to: 1 }] }, /ends after it starts/], [{}, { shades: [{ axis: 'z', from: 2 }] }, /the x or the y axis/],
  ]) assert.throws(() => readChart(chart([series], options)), message)
  const full = chart([{ draw: 'both', order: 2, lineWidthPt: 1, markerSizePt: 3, yErrors: [1, 1, 1, 1], band: true, labels: [{ point: 0, text: 'x', side: 'left' }] }], { shades: [{ axis: 'x', from: 1, to: 2, color: '#111111', opacity: 0.3, label: 'n' }], annotations: [{ axis: 'y', value: 1, label: '', color: '#222222', dash: '1 2' }] })
  assert.deepEqual(readChart(full), full)
})

test('the editor has a field for each layer', () => {
  const html = renderToStaticMarkup(createElement(ChartSeriesFields, { chart: chart([{ fit: { method: 'ols' }, yErrors: [1, 1, 1, 1], labels: [{ point: 2, text: 'x' }] }]), onChange() {} })) +
    renderToStaticMarkup(createElement(ChartStyleFields, { chart: chart([{}], { shades: [{ axis: 'x', from: 1 }] }), onChange() {} }))
  for (const name of ['Draw as', 'Draw order', 'Y errors as a band', 'Point label', 'Fit colour', 'Fit in the legend', 'Shaded axis', 'Shade a range']) assert.ok(html.includes(name), name)
})
