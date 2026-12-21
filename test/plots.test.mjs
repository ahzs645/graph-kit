import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { binIndices, histogramDensity } from '@ahzs645/graph-kit/distribution'
import { pairDomain, inDomain } from '@ahzs645/graph-kit/axes'
import { scatterDomains, scatterPosition, scatterScale } from '@ahzs645/graph-kit/scatter'
import { nearestIndex } from '@ahzs645/graph-kit/spectra'
import { inkOn, paintPair, printColour, setInkTheme } from '@ahzs645/graph-kit/theme'
import { XAxis } from '@ahzs645/graph-kit/react/Axes'
import { Mark } from '@ahzs645/graph-kit/react/ScatterMark'
import { IdentityLine } from '@ahzs645/graph-kit/react/RefLines'
import { createScatterLayer } from '@ahzs645/graph-kit/react/ScatterLayer'
import { createIntervalStrip } from '@ahzs645/graph-kit/react/IntervalStrip'
import { createSweepPlot } from '@ahzs645/graph-kit/react/SweepPlot'
import { createHeatMatrix } from '@ahzs645/graph-kit/react/HeatMatrix'
import { createSpectrumPlot } from '@ahzs645/graph-kit/react/SpectrumPlot'

const host = {
  XAxis, YAxis: () => null, Key: () => null, ColorLegend: () => null,
  useDimensions: () => ({ width: 640 }), useGroupDomain: () => null,
  useTheme: () => 'light', useFitHeight: () => null,
  useTooltip: () => ({ bind: () => ({}), node: null }),
}
const markup = (Component, props) => {
  const result = render(h(Component, props))
  assert.doesNotMatch(result, /NaN|Infinity/)
  assert.match(result, /<svg/)
  return result
}

test('equal axes retain the count below zero and pin offsets to reversed pixel ranges', () => {
  const d = pairDomain([-1, 1, 3], [1, 2, 4], { identity: true, mode: 'From 0,0', log: false })
  assert.deepEqual(d.x, d.y)
  assert.equal(d.dropped, 1)
  assert.equal(inDomain(d, -1, 1), false)
  const { xd, yd } = scatterDomains([{ x: 1, y: 2 }, { x: 4, y: 3 }], {}, {}, true)
  assert.deepEqual(xd, yd)
  const x = scatterScale('linear', xd, [0, 100], false)
  const y = scatterScale('linear', yd, [100, 0], false)
  assert.deepEqual(scatterPosition(x, y, true)({ x: 4, y: -1, dx: 1 }), [100, 100])
  assert.deepEqual(scatterPosition(x, y, false)({ x: 4, y: -1, dx: 1 }), [101, 125])
})

test('scatter separates excluded crosses from selectable dots and keeps the 1:1 line', () => {
  const Layer = createScatterLayer({ useFilterEdits: () => ({}), useHighlightActions: () => ({}), FocusLayer: () => null })
  const figure = render(h('svg', {}, h(IdentityLine, { x1: 0, x2: 80, y1: 80, y2: 0 }), h(Layer, {
    width: 80, height: 80, items: ['a'], xy: [[20, 20]], idOf: v => v, dots: h(Mark, { cx: 20, cy: 20, r: 3 }),
    marks: [{ id: 'b', at: [4, 4], tip: ['omitted'] }],
  })))
  assert.match(figure, /data-identity/)
  assert.match(figure, /scatter-marks/)
  assert.equal(figure.match(/<circle /g).length, 1)
})

test('histograms keep row indices and density count units', () => {
  const values = [2, 1, 2, 3, 4, 1]
  const bins = binIndices(values, [1, 4], 3)
  assert.deepEqual(bins.flat(), [1, 5, 0, 2, 3, 4])
  const density = normalise => histogramDensity({ values, bins }, [1, 2, 3], normalise, 1)
  density(true).forEach((v, i) => assert.ok(Math.abs(v * values.length - density(false)[i]) < 1e-10))
})

test('sweep gaps break the line only when requested', () => {
  const points = [1, 2, null, 3, 4].map((y, x) => ({ x, y }))
  const draw = gaps => markup(createSweepPlot(host), { yLabel: 'Score', series: [{ id: 'a', label: 'A', color: 'teal', points, gaps }] })
  assert.match(draw(true), /d="M[^"]+M/)
  assert.doesNotMatch(draw(false), /d="M[^"]+M/)
})

test('an interval strip draws an estimate and a reference', () => {
  const row = { key: 'n', label: 'North', marks: [[{ mid: 2, lo: 1, hi: 3, color: 'teal' }]] }
  const svg = markup(createIntervalStrip(host), { panels: [{ label: 'Slope', reference: 1 }], blocks: [{ key: 'b', rows: [row] }] })
  for (const text of ['North', 'Slope', 'teal', '<circle']) assert.ok(svg.includes(text))
})

test('a heat matrix distinguishes zero, missing and absent cells', () => {
  const svg = markup(createHeatMatrix(host), {
    rows: ['North'], columns: ['A', 'B', 'C'], cell: (_, i) => [0, null, undefined][i],
    color: () => '#102030', format: String,
  })
  assert.match(svg, /#102030/)
  assert.match(svg, />0</)
  assert.doesNotMatch(svg, />null<|>undefined</)
})

test('spectra render different grids and a descending axis', () => {
  const wn = [3000, 2000, 1000]
  assert.equal(nearestIndex(wn, 2800), 0)
  assert.equal(nearestIndex([...wn].reverse(), 2800), 2)
  const svg = markup(createSpectrumPlot(host), { series: [
    { id: 'a', wn, y: [0, 2, 1], color: 'teal' },
    { id: 'b', wn: [3000, 1000], y: [1, 2], color: 'navy' },
  ] })
  for (const text of ['Wavenumber', 'teal', 'navy']) assert.ok(svg.includes(text))
})

test('dark display keeps a light print colour and adjusts text contrast', () => {
  const fill = paintPair('#fefefe', '#101010')
  const lightInk = inkOn(fill)
  try {
    setInkTheme('dark')
    assert.notEqual(inkOn(fill), lightInk)
    assert.equal(printColour('#101010'), fill)
  } finally { setInkTheme('light') }
})
