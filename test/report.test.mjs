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

const bars = {
  kind:'xy', version:1, options:{ view:'bar', legend:'none', width:800, height:300,
    yMin:0, yMax:100, yStep:25, yFormat:'percent', categories:['Jan','Feb & Mar'], dataLabels:true },
  series:[{ name:'Share', points:[[0,12.5],[1,87.5]] }]
}
test('categorical bars keep ordered labels, units and original CSV values', async () => {
  const { chartCsv } = await import('../dist/report.js')
  const spec = readChart(bars)
  assert.deepEqual(spec,bars)
  const svg = renderChartSvg(spec)
  assert.match(svg, />Feb &amp; Mar</)
  assert.match(svg, />87.5%</)
  assert.match(svg, />75%</)
  assert.match(chartCsv(spec), /Share,Feb & Mar,87.5/)
  assert.match(renderChartSvg({...bars,options:{...bars.options,yFormat:'currency'}}), /\$12\.50/)
})
test('a trusted font can outline every label without injecting its text', () => {
  const svg = renderChartSvg(bars, { measure: text => text.length * 10, outline: () => 'M0 0h6v6z' })
  assert.doesNotMatch(svg, /<text/)
  assert.match(svg, /aria-label="Feb &amp; Mar"/)
  assert.equal(svg.match(/aria-label=/g).length, 9)
})
test('rejects missing category positions, duplicate labels and runaway tick counts', () => {
  for(const patch of [{categories:['only']},{categories:['x','x']},{categories:['','B']},{view:'line'},{yStep:0},{yStep:0.0001}])
    assert.throws(() => readChart({...bars,options:{...bars.options,...patch}}))
})

test('automatic value axes end on round numbers, as on screen, and chosen limits stay', () => {
  const wells = { kind:'xy', version:1, options:{ view:'bar', legend:'none', width:1000, height:470, grid:true, categories:['Other areas','Northern Montney'] },
    series:[{ name:'Wells', points:[[0,7243],[1,-1]], colors:['#111111','#222222'] }] }
  for (const horizontal of [false, true]) {
    const svg = renderChartSvg({ ...wells, options:{ ...wells.options, horizontal } })
    for (const label of ['2,000','8,000','-2,000']) assert.match(svg, new RegExp('>' + label + '<'))
    assert.doesNotMatch(svg, /1448|7243/)
    assert.match(svg, /fill="#111111".*fill="#222222"/)
  }
  assert.doesNotMatch(renderChartSvg({ ...wells, options:{ ...wells.options, yMin:-1, yMax:7300 } }), />8,000</)
  assert.throws(() => readChart({ ...wells, series:[{ ...wells.series[0], colors:['url(x)'] }] }))
})
test('years on a horizontal axis have no separators and long categories wrap before they condense', () => {
  const years = { kind:'xy', version:1, options:{ view:'scatter', legend:'none', width:700, height:360 }, series:[{ name:'A', points:[[1994,1],[2026,3]] }] }
  assert.match(renderChartSvg(years), />2000<.*>2010<|>2000</)
  const names = Array.from({ length: 10 }, (_, i) => 'Northern Montney ' + i)
  const svg = renderChartSvg({ kind:'xy', version:1, options:{ view:'bar', legend:'none', width:900, height:360, categories:names }, series:[{ name:'A', points:names.map((_, i) => [i, i]) }] })
  assert.equal(svg.match(/>Northern</g).length, 10)
  assert.doesNotMatch(svg, /textLength/)
  const thinned = renderChartSvg({ kind:'xy', version:1, options:{ view:'bar', legend:'none', width:900, height:360, categories:Array.from({ length:40 }, (_, i) => String(1980 + i)) }, series:[{ name:'A', points:[[0,1],[39,2]] }] })
  assert.match(thinned, />1980<.*>1983</)
  assert.doesNotMatch(thinned, />1981<|textLength/)
})
