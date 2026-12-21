import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { cartesianLayout } from '../dist/cartesian.js'
import { CartesianPlot } from '../dist/react/CartesianPlot.js'

const samples = { width: 420, height: 220, label: 'Daily counts', labels: ['Mon', 'Tue', 'Tue', 'Thu'] }
const a = { id: 'a', label: 'Actual', kind: 'bar', color: 'blue', values: [2, -4, 0, null] }
const b = { id: 'b', label: 'Baseline', kind: 'bar', color: 'red', values: [3, -6, -1, 8] }
const line = { ...b, kind: 'line', dashed: true }
const layout = (series, extra = {}) => cartesianLayout({ ...samples, series, ...extra })
const render = (series, extra = {}) =>
  renderToStaticMarkup(createElement(CartesianPlot, { ...samples, series, ...extra }))

test('histogram bars scale from zero and keep empty bins available for inspection', () => {
  const values = [154, 33, 22, 10, 5, 2, 0, 2, 0, 1]
  const bars = [{ ...a, values }]
  const opts = { labels: values.map((_, i) => String(i)), histogram: { domain: [4.1, 48.2] } }
  const g = layout(bars, opts)
  assert.deepEqual(
    g.rects.map((r) => r.index),
    [0, 1, 2, 3, 4, 5, 7, 9],
  )
  for (const r of g.rects) assert.ok(Math.abs((r.height / g.rects[0].height) * 154 - values[r.index]) < 1e-9)
  for (let i = 0; i < values.length; i++) assert.equal(g.nearest(g.at(i)), i)
  assert.equal(g.nearest(g.right), 9)
  assert.equal(g.labelsAt[0].full, '4.1')
  assert.equal(g.labelsAt.at(-1).full, '48.2')
  assert.equal(render(bars, opts).match(/data-graphkit="bar"/g).length, 8)
})

test('histogram guides follow measured values between centres and ignore outside values', () => {
  const bars = [{ ...a, values: [3, 0, 2, 1] }]
  const histogram = {
    domain: [10, 30],
    markers: [
      { value: 12, label: 'Station' },
      { value: 9, label: 'Outside' },
    ],
  }
  const g = layout(bars, { histogram })
  assert.equal(g.binScale(12), g.left + (g.right - g.left) / 10)
  const svg = render(bars, { histogram })
  assert.equal(svg.match(/data-graphkit="histogram-marker"/g).length, 1)
  assert.ok(svg.includes(`M${g.binScale(12)},${g.top}V${g.bottom}`))
  assert.throws(() => layout(bars, { histogram: { domain: [2, 2] } }), /domain/)
  assert.throws(() => layout([line], { histogram }), /vertical bar/)
})

test('solid left and bottom axes stay at the edges for signed, fitted and ranked charts', () => {
  for (const options of [{}, { horizontal: true }, { fitValues: true, ticks: [2, 4] }]) {
    const series = options.fitValues ? [{ ...line, values: [2, 3, 4, 5] }] : [a]
    const g = layout(series, options)
    const axes = render(series, options).match(/<g data-graphkit="axis-lines".*?<\/g>/)?.[0]
    assert.ok(axes?.includes(`d="M${g.left},${g.top}V${g.bottom}H${g.right}"`))
    assert.doesNotMatch(axes, /stroke-dasharray|stroke-opacity/)
    const categories = options.horizontal ? samples.labels.length : g.labelsAt.length
    assert.equal(axes.match(/<path /g).length, 1 + g.ticks.length + categories)
  }
})

test('grouped bars retain slots, indices and per-row paints across missing and zero values', () => {
  const g = layout([a, b])
  assert.deepEqual(
    g.rects.map((r) => r.index),
    [0, 1, 0, 1, 2, 3],
  )
  assert.ok(g.rects[0].x < g.rects[2].x)
  assert.equal(g.nearest(g.at(2)), 2)
  assert.equal(g.nearest(1e3), 3)
  assert.equal(g.nearest(-1), 0)
  assert.match(render([{ ...a, colors: [undefined, 'gold'] }]), /fill="gold"/)
})
test('stacking separates the two signs and expands a requested domain', () => {
  const g = layout([a, b, { ...a, id: 'c', values: [-7, 4, 0, 0] }], { domain: [0, 5], stacked: true })
  assert.deepEqual(g.scale.domain(), [-10, 8])
  assert.equal(g.rects[2].y, g.scale(2))
  assert.equal(g.rects[3].y, g.scale(-4))
  assert.equal(g.rects[4].y, g.scale(0))
  assert.equal(g.rects[6].y, g.scale(0))
  assert.equal(g.rects[0].x, g.rects[2].x)
})
test('horizontal rankings use signed lengths and row centres', () => {
  const g = layout([a], { horizontal: true })
  assert.ok(g.rects[0].width > 0 && g.rects[1].width < 0)
  assert.equal(g.nearest(g.rects[1].y + g.rects[1].height / 2), 1)
  assert.match(render([a], { horizontal: true }), /<title>Thu<\/title>/)
})
test('mixed marks share the same scale, hidden series leave no marks and stay in the legend', () => {
  const g = layout([a, line])
  assert.equal(g.paths[0].points[0].y, g.scale(3))
  assert.equal(g.paths[0].points[0].x, g.at(0))
  const svg = render([a, line])
  assert.match(svg, /data-graphkit="bar"/)
  assert.match(svg, /stroke-dasharray="5 4"/)
  const reduced = render([a, { ...line, hidden: true }], { onVisibilityChange: () => {} })
  assert.doesNotMatch(reduced, /data-graphkit="line"/)
  assert.match(reduced, /aria-pressed="false"/)
  assert.match(reduced, /disabled=""/)
})
test('irregular distances keep physical spacing, fit the extent and break across missing samples', () => {
  const profile = { ...line, values: [110, undefined, 100, 105] }
  const options = { x: [1, 1.5, 8, 11], fitValues: true, padding: 0.2 }
  const g = layout([profile], options)
  assert.deepEqual(g.scale.domain(), [99.8, 110.2])
  assert.equal(g.at(1), g.left + (g.right - g.left) * 0.05)
  assert.equal(g.nearest(g.at(1) + 2), 1)
  assert.equal(g.paths[0].points[1].y, null)
  const svg = render([profile], options)
  assert.match(svg, /data-graphkit="scatter"/)
  assert.match(svg, /d="M[^"]+M[^"]+L/)
})
test('empty, nonfinite and constant data remain renderable', () => {
  assert.equal(layout([], { labels: [] }).nearest(12), -1)
  for (const values of [
    [NaN, Infinity, null, null],
    [0, 0, 0, 0],
    [2, 2, 2, 2],
  ]) {
    assert.doesNotMatch(render([{ ...line, values }], { fitValues: true }), /NaN|Infinity/)
  }
})
test('rejects mismatched rows, ambiguous series, invalid domains and unordered distances', () => {
  assert.throws(() => layout([a, a]), /unique/)
  assert.throws(() => layout([a], { labels: [] }), /length/)
  assert.throws(() => layout([line], { domain: [1, 0] }), /domain/)
  assert.throws(() => layout([line], { x: [0, 2, 1, 5] }), /ordered/)
  assert.throws(() => layout([line], { horizontal: true }), /bars/)
})
