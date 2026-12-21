import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { cartesianLayout } from '../dist/cartesian.js'
import { CartesianPlot } from '../dist/react/CartesianPlot.js'
import { placeReadout, localPointer } from '../dist/interactive/Readout.js'
import { stepWindow, changeViewport, rangeIndices } from '../dist/interactive/geometry.js'
import { envelope } from '../dist/interactive/preview.js'
import { readAnalysis } from '../dist/analysis.js'
import { printPages } from '../dist/print.js'
import { renderChartSvg } from '../dist/report.js'
import { scatterIndex } from '../dist/interactive/scatterIndex.js'

const compact = new Intl.NumberFormat('en-CA', { notation: 'compact', maximumFractionDigits: 1 })
function monthly(width, peak = 1490424720) {
  const labels = Array.from({ length: 60 }, (_, i) => 'Month ' + (i + 1))
  return {
    width,
    height: 240,
    labels,
    xTitle: 'Month from first production',
    formatTick: compact.format,
    series: [{ kind: 'line', label: 'Gas', id: 'g', color: 'green', values: labels.map((_, i) => peak / (i + 1)) }],
  }
}

test('monthly and daily charts share their gutter, endpoints, month ticks and the original MCF scale', () => {
  for (const w of [1020, 706, 340, 280]) {
    const a = cartesianLayout(monthly(w)),
      b = cartesianLayout(monthly(w, 72000000))
    assert.equal(a.left, b.left)
    assert.deepEqual(a.labelsAt, b.labelsAt)
    assert.equal(a.labelsAt[0].text, 'Month 1')
    assert.equal(a.labelsAt.at(-1).text, 'Month 60')
    assert.equal(a.at(0), a.left)
    assert.equal(a.at(59), a.right)
    for (let i = 0; i < 60; i++) assert.equal(a.nearest(a.at(i)), i)
    assert.deepEqual(
      a.ticks.map((t) => t.label),
      ['0', '400M', '800M', '1.2B', '1.6B'],
    )
    if (w === 1020)
      assert.deepEqual(
        a.labelsAt.map((t) => t.text),
        ['Month 1', ...Array.from({ length: 12 }, (_, i) => 'Month ' + 5 * (i + 1))],
      )
  }
})
test('angled fiscal ticks retain complete year pairs in phone layouts', () => {
  const labels = Array.from({ length: 17 }, (_, i) => 2011 + i + '/' + (12 + i))
  const g = cartesianLayout({
    width: 280,
    height: 240,
    labels,
    angle: 35,
    series: [{ id: 'gas', label: 'Gas', color: 'green', kind: 'bar', values: labels.map(() => 5) }],
  })
  assert.equal(g.labelsAt[0].text, '2011/12')
  assert.equal(g.labelsAt.at(-1).text, '2027/28')
  assert.ok(g.labelsAt.every((t) => labels.includes(t.text)))
})
test('grid follows actual samples and can be disabled, with existing selection retained', () => {
  const props = { ...monthly(1020), label: 'Production', selectedIndex: 1 }
  assert.match(renderToStaticMarkup(h(CartesianPlot, props)), /vertical-grid/)
  assert.doesNotMatch(renderToStaticMarkup(h(CartesianPlot, { ...props, verticalGrid: false })), /vertical-grid/)
})
test('readout tracks pointer motion, changes sides, fits in a scaled map card and avoids the dot', () => {
  const position = (x, y) => placeReadout(1020, 240, 209, 48, { x, y }, { x, y })
  assert.deepEqual(position(552, 110), { left: 563, top: 121 })
  assert.deepEqual(position(553, 111), { left: 564, top: 122 })
  assert.deepEqual(position(1002, 215), { left: 782, top: 156 })
  const p = localPointer(
    {
      clientX: 192,
      clientY: 80,
      currentTarget: { getBoundingClientRect: () => ({ left: 22, top: 20, width: 170, height: 120 }) },
    },
    340,
    240,
  )
  assert.deepEqual(p, { x: 340, y: 120 })
  for (const x of [0, 96, 176, 315])
    for (const y of [0, 50, 103, 220]) {
      const card = placeReadout(320, 240, 213, 60, { x, y }, { x, y })
      assert.ok(card.left >= 4 && card.left + 213 <= 316 && card.top >= 4 && card.top + 60 <= 236)
      assert.ok(x < card.left || x > card.left + 213 || y < card.top || y > card.top + 60)
    }
})
test('linked keyboard range zoom, pan, clamp, duplicate timestamps and reset', () => {
  const xs = [0, 1, 4, 9, 16, 25, 36, 49, 64]
  assert.deepEqual(stepWindow(xs, 0, 8, '+'), [4, 36])
  assert.deepEqual(stepWindow(xs, 2, 6, 'PageUp'), [1, 25])
  assert.deepEqual(stepWindow(xs, 4, 8, 'PageDown'), [16, 64])
  assert.deepEqual(stepWindow(xs, 0, 8, '+', 0), [0, 16])
  assert.equal(stepWindow(xs, 2, 6, '-'), null)
  assert.equal(stepWindow(xs, 2, 6, '0'), null)
  assert.deepEqual(rangeIndices([0, 1, 1, 3, 4], [1, 1]), [1, 2])
  assert.deepEqual(rangeIndices(xs, [40, 41]), [7, 7])
})
test('XY zoom, keyboard pan and reset respect the original bounds', () => {
  const domain = [0, 100, -20, 20],
    zoom = changeViewport(domain, domain, '+')
  assert.deepEqual(zoom, [25, 75, -10, 10])
  assert.deepEqual(changeViewport(zoom, domain, 'ArrowRight'), [35, 85, -10, 10])
  assert.deepEqual(changeViewport([50, 100, -10, 10], domain, 'ArrowRight'), [50, 100, -10, 10])
  assert.equal(changeViewport(zoom, domain, '-'), null)
})
test('scatter traversal includes coincident readings and excludes points outside zoom', () => {
  const samples = [
    { x: 2, y: 3 },
    { x: 2, y: 3 },
    { x: 3, y: 3 },
    { x: 20, y: 3 },
  ]
  const index = scatterIndex([{ points: samples, color: 'blue' }], [0, 10, 0, 10], 100, 100)
  const first = index.step(null, 1)
  assert.equal(first.point, samples[0])
  assert.equal(index.step(first, 1).point, samples[1])
  assert.equal(index.step(null, -1).point, samples[2])
})
test('dense screen paths retain both extremes in order and every gap without editing the source', () => {
  const pts = Array.from({ length: 100000 }, (_, i) => ({ x: i / 200, y: 5 }))
  pts[41].y = 9
  pts[57].y = -8
  pts[61].y = null
  pts[62].y = null
  pts[70].y = 17
  const out = envelope(pts, 500)
  assert.ok(out.length <= 2010)
  assert.deepEqual(
    out.filter((p) => p.y !== 5).map((p) => p.y),
    [9, -8, null, 17],
  )
  assert.equal(out.at(-1), pts.at(-1))
  assert.equal(out[0], pts[0])
  assert.equal(pts.length, 100000)
})
test('grid and zero baseline survive editor file parsing and print without overriding an explicit domain', () => {
  const spec = {
    version: 1,
    kind: 'panels',
    xLabel: 'Date',
    options: { title: 'Stations' },
    panels: [
      {
        label: 'Value',
        unit: 'm',
        series: [
          {
            name: 'A',
            points: [
              { x: 1, y: 4 },
              { x: 2, y: 8 },
            ],
          },
        ],
      },
    ],
    verticalGrid: true,
    zeroBaseline: true,
  }
  assert.equal(readAnalysis(spec).verticalGrid, true)
  assert.throws(() => readAnalysis({ ...spec, zeroBaseline: 'yes' }))
  for (const draw of [renderChartSvg, (c) => printPages(c)[0].svg]) {
    assert.match(draw(spec), />0<\/text>/)
    assert.notEqual(draw(spec), draw({ ...spec, verticalGrid: false }))
    assert.doesNotMatch(draw({ ...spec, panels: [{ ...spec.panels[0], domain: [4, 8] }] }), />0<\/text>/)
  }
})
