import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderChartSvg } from '../dist/report.js'

const range = [{ x: 0, y: 1, range: [0, 2] }, { x: 1, y: 2, range: [1, 3] }]
const points = range.map(({ x, y }) => ({ x, y }))
const draw = (series, title = 'T') =>
  renderChartSvg({ kind: 'panels', version: 1, options: { title }, xLabel: 'x', panels: [{ label: 'P', unit: 'u', series: [{ name: 'S', color: '#112233', points, ...series }] }] })

test('the key draws marks as a dot, a band as a patch and a line as a line', () => {
  const count = (svg, part) => svg.split(part).length - 1
  assert.equal(count(draw({ marksOnly: true }), '<circle'), 3)
  assert.equal(count(draw({ points: range, band: 'range', bandOnly: true }), 'fill-opacity="0.3"'), 2)
  assert.equal(count(draw({ lineOnly: true }), '<circle'), 0)
})

test('a figure without a title does not leave room for one', () => {
  const height = (svg) => Number(/viewBox="0 0 \d+ ([\d.]+)"/.exec(svg)[1])
  assert.equal(height(draw({}, 'T')) - height(draw({}, '')), 35)
})
