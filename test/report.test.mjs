import test from 'node:test'
import assert from 'node:assert/strict'
import { readChart, renderChartSvg, renderSeriesLine } from '../dist/report.js'

const spec = {
  kind: 'xy', version: 1,
  options: { width: 640, height: 360, view: 'line', legend: 'bottom', title: 'Test & <tag>', grid: true },
  series: [{ name: 'A', points: [[0, -1], [1, 2]] }, { name: 'B', points: [[0, 3], [1, 4]] }],
}

test('round trips with no injected markup and stable series slots', () => {
  const s = readChart(JSON.parse(JSON.stringify(spec)))
  assert.deepEqual(s, spec)
  s.series[0].hidden = true
  const svg = renderChartSvg(s)
  assert.match(svg, /Test &amp; &lt;tag&gt;/)
  assert.doesNotMatch(svg, />A<|<tag>|url\(|href=/)
  assert.match(svg, /stroke="#eb6834".*stroke-dasharray="6 3"/)
  assert.equal(spec.series[0].hidden, undefined)
})
test('custom plot frames cut lines at both boundaries and break between excursions', () => {
  const path = renderSeriesLine([[-2,0],[2,4],[6,8],[2,8]], {left:0,right:4,top:0,bottom:10}, '#123abc')
  assert.match(path, /d="M0 2 L2 4 L4 6 M4 8 L2 8"/)
})
test('scatter and grouped bars draw every value, including negative readings', () => {
  for (const [view, mark] of [['scatter', /<circle /g], ['bar', /<rect x=/g]]) {
    const svg = renderChartSvg({ ...spec, options: { ...spec.options, view, legend: 'right' } })
    assert.equal(svg.match(mark).length, 4)
    assert.doesNotMatch(svg, /NaN|Infinity|height="-/)
  }
})
test('no arbitrary styling, truncated series, unknown formats or empty charts', () => {
  for (const patch of [{ version: 2 }, { kind: 'svg' }, { series: [] }, { options: { ...spec.options, xMax: -2 } }])
    assert.throws(() => renderChartSvg({ ...spec, ...patch }))
  for (const patch of [{ hidden: true }, { points: [[1, NaN]] }, { points: Array(50001).fill([2,3]) }, { color: 'url(x)' }, { dash: '" onload="x' }])
    assert.throws(() => readChart({ ...spec, series: [{ ...spec.series[0], ...patch }] }))
})
