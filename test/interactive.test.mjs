import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Timeline } from '../dist/interactive/Timeline.js'
import { timelineLayout } from '../dist/interactive/timelineLayout.js'
import { alignedScale } from '../dist/interactive/alignedScale.js'
import { Sparkline } from '../dist/react/Sparkline.js'
import { axisValues } from '../dist/interactive/axes.js'
import { projectDomain, selectedRange, nearestIndex, zoomDomain, columnSpans } from '../dist/interactive/geometry.js'
import { scatterIndex } from '../dist/interactive/scatterIndex.js'
import { ribbon, XYFrame } from '../dist/interactive/XY.js'
import { nearestLinePoint } from '../dist/interactive/lineHover.js'
const rows = [
  { x: 0, a: 0, b: 1000 },
  { x: 1, a: null, b: 2000 },
  { x: 4, a: -4, b: null },
  { x: 10, a: 5, b: 5000 },
]
const a = { id: 'a', color: 'red', label: 'Temperature' }
const b = { id: 'b', color: 'blue', label: 'Flow', axis: 'right' }
const plot = { width: 520, height: 240, label: 'Readings', rows, series: [a, b] }
const svg = (changes = {}) => renderToStaticMarkup(createElement(Timeline, { ...plot, ...changes }))

test('reverse selections, full resets and irregular samples preserve numeric source positions', () => {
  const xs = rows.map((r) => r.x)
  assert.deepEqual(selectedRange(xs, 2, 1), [1, 4])
  assert.equal(selectedRange(xs, 3, 0), null)
  assert.equal(nearestIndex(xs, 6), 2)
  const model = timelineLayout({ ...plot, range: [1, 4] })
  assert.deepEqual(model.visible, rows.slice(1, 3))
  assert.equal(model.nearest(10), 2)
  assert.throws(() => timelineLayout({ ...plot, rows: [...rows].reverse() }), /sorted/)
})
test('UTC ticks cross the leap day using calendar positions, with host ticks taking precedence', () => {
  const from = Date.UTC(2024, 1, 28),
    to = Date.UTC(2024, 2, 1)
  assert.deepEqual(axisValues([from, to], { time: true }, 2), [from, Date.UTC(2024, 1, 29), to])
  assert.deepEqual(axisValues([from, to], { time: true, ticks: [from - 1000, from] }, 2), [from])
})
test('navigator has two keyboard sliders with host dates and preserves missing samples', () => {
  const out = svg({ range: [1, 4], onRange: () => {}, formatNavigatorX: (x) => 'Hour ' + x })
  assert.equal(out.match(/role="slider"/g).length, 2)
  assert.match(out, /aria-valuetext="Hour 4"/)
  assert.doesNotMatch(out, /NaN|Infinity/)
  assert.match(svg(), /data-graphkit="line" d="M[^"]*M/)
})
test('class columns hatch missing hours, retain zero and preserve repeated timestamps', () => {
  const slots = columnSpans([1, 1, 4, 5])
  assert.equal(slots[0].right, slots[1].left)
  assert.ok(slots[1].right <= slots[2].left)
  const out = svg({
    series: [{ ...a, kind: 'bar', colorFor: (v, row) => (row.a === v && v < 0 ? 'purple' : 'orange') }],
  })
  assert.equal(out.match(/data-graphkit="missing"/g).length, 1)
  assert.match(out, /fill="purple"/)
  assert.match(out, /fill="orange"/)
})
test('thresholds are separate from readings, bands never extend the domain', () => {
  const ref = { id: 'high', value: 60, label: 'Objective' }
  const opts = { ...plot, references: [ref] }
  assert.ok(timelineLayout(opts).left[1] < 60)
  assert.ok(timelineLayout({ ...opts, references: [{ ...ref, extendScale: true }] }).left[1] >= 60)
  const out = svg({ series: [{ ...a, gradient: true }], bands: [{ id: 'risk', from: 0, to: null, color: 'red' }] })
  assert.match(out, /data-graphkit="gradient"/)
  assert.match(out, /data-graphkit="band"/)
})
test('ribbons break at both missing readings and missing intervals', () => {
  const p = [1, 2, 3, 4, 5, 6, 7].map((x) => ({ x, y: x === 3 ? null : 0, range: x === 5 ? undefined : [-x, x] }))
  const d = ribbon(
    p,
    (x) => x,
    (y) => y,
  )
  assert.equal(d.match(/M/g).length, 3)
  assert.equal(
    nearestLinePoint([{ ...a, points: p }], [1, 7, -7, 7], 600, 140, { left: 0, right: 0, top: 0, bottom: 0 }, 200, 70),
    null,
  )
})
test('the canvas index keeps 100k raw points, ignores invalid readings and returns original metadata', () => {
  const points = Array.from({ length: 100000 }, (_, i) => ({ x: i % 1000, y: Math.floor(i / 1000), id: i }))
  const index = scatterIndex([{ color: 'blue', points: [...points, { x: NaN, y: 2 }] }], [0, 1000, 0, 100], 1000, 100)
  assert.equal(index.groups[0].points.length, points.length)
  assert.equal(index.find(0, 100, 0.1).point, points[0])
  assert.equal(index.find(999, 1, 0.1).point, points[99999])
  assert.equal(index.find(1100, 1, 1), undefined)
})
test('selection, identity and zoom share one transform at asymmetric insets', () => {
  const domain = [-10, 10, -2, 2]
  const map = projectDomain(domain, { left: 33, top: 8, width: 100, height: 80 })
  assert.deepEqual(map.invert(map.x(5), map.y(-1)), [5, -1])
  assert.deepEqual(zoomDomain(domain), [-5, 5, -1, 1])
  assert.match(
    renderToStaticMarkup(
      createElement(XYFrame, {
        domain,
        width: 250,
        height: 133,
        insets: { top: 8, left: 33, right: 13, bottom: 40 },
        identityLine: true,
      }),
    ),
    /data-graphkit="identity"/,
  )
})
test('independent left and right readings keep separate scales for lines and bars', () => {
  const model = timelineLayout(plot)
  assert.ok(model.right[1] >= 5000 && model.left[1] < 10)
  const dual = {
    series: [
      { ...a, kind: 'bar' },
      { ...b, kind: 'bar' },
    ],
  }
  assert.equal((svg(dual).match(/data-graphkit="bar"/g) || []).length, 5)
  assert.match(svg(), /data-graphkit="right-axis"/)
  assert.doesNotMatch(svg({ series: [a] }), /data-graphkit="right-axis"/)
  assert.doesNotMatch(svg({ rows: [rows[0]], ...dual }), /NaN|Infinity/)
})
test('aligned scales give two axes the same number of round intervals', () => {
  for (const [extent, n] of [
    [[416, 1539], 4],
    [[996.2, 1023.7], 4],
    [[-15.9, 3.8], 4],
    [[0, 0.6], 4],
    [[0, 0], 2],
    [[7, 7], 3],
    [[-0.3, 0.2], 2],
    [[1e6, 1e6 + 1], 5],
  ]) {
    const { domain, ticks } = alignedScale(extent, n)
    assert.equal(ticks.length, n + 1)
    assert.ok(domain[0] <= extent[0] && domain[1] >= extent[1], `${extent} is inside ${domain}`)
    assert.ok(
      ticks.every((t) => t === Number(t.toFixed(2))),
      `round ticks: ${ticks}`,
    )
    const steps = ticks.slice(1).map((t, i) => t - ticks[i])
    assert.ok(steps.every((s) => Math.abs(s - steps[0]) < 1e-9 && s > 0))
  }
  assert.deepEqual(alignedScale([0, 100], 4).ticks, [0, 25, 50, 75, 100])
  assert.deepEqual(alignedScale([0, 0.1], 2, { minStep: 0.5 }).ticks, [0, 0.5, 1])
  assert.throws(() => alignedScale([0, 1], 1), /two or more/)
  assert.throws(() => alignedScale([NaN, 1]), /finite/)
})
test('a display chart has no tab stop or readout, and a shared cursor still marks its row', () => {
  assert.match(svg(), /tabindex="0"/i)
  const still = svg({ interactive: false })
  assert.doesNotMatch(still, /tabindex|aria-description|role="tooltip"/i)
  assert.match(still, /role="img" aria-label="Readings"/)
  const linked = svg({ interactive: false, cursor: 3, readout: false })
  assert.equal(linked.match(/data-graphkit="active-point"/g).length, 2)
  assert.doesNotMatch(linked, /role="tooltip"/)
  assert.doesNotMatch(svg({ cursor: null }), /active-point/)
})
test('markers outside the window are left out, and a label turns at the edge', () => {
  const markers = [
    { id: 'now', x: 1, label: 'Now' },
    { id: 'end', x: 10, label: 'Now' },
    { id: 'gone', x: 11, label: 'Later' },
  ]
  const out = svg({ markers })
  assert.equal(out.match(/data-graphkit="marker"/g).length, 2)
  assert.equal(out.match(/text-anchor="end"[^>]*>Now</g).length, 1)
  assert.doesNotMatch(out, /Later/)
})
test('point series draw samples without joining them; axis ink and insets are the host’s', () => {
  const out = svg({
    series: [{ ...a, pointsOnly: true, opacity: 0.4 }],
    yAxis: { color: 'teal' },
    axisStyle: { fontSize: 22 },
    insets: { bottom: 2 },
  })
  assert.doesNotMatch(out, /data-graphkit="line"/)
  assert.equal(out.match(/data-graphkit="sample"/g).length, 3)
  assert.match(out, /data-graphkit="y-axis" fill="teal"/)
  assert.match(out, /opacity="0.4"/)
  assert.match(out, /<clipPath[^>]*><rect[^>]*height="224.8"/)
})
test('series with their own timestamps join across each other, in a window wider than the readings', () => {
  const rows = [
    { x: 10, a: 1, b: null },
    { x: 11, a: null, b: 4 },
    { x: 14, a: 3, b: null },
    { x: 15, a: null, b: 5 },
  ]
  const series = [
    { ...a, sparse: true, curve: 'step', endPoint: true },
    { id: 'b', color: 'blue', label: 'B', sparse: true },
  ]
  const out = svg({ rows, series, xDomain: [0, 20] })
  for (const [, d] of out.matchAll(/data-graphkit="line" d="([^"]*)"/g)) assert.equal(d.match(/M/g).length, 1)
  assert.equal(out.match(/data-graphkit="end-point"/g).length, 1)
  assert.deepEqual(timelineLayout({ rows, series, xDomain: [0, 20] }).xDomain, [0, 20])
  const bars = svg({ rows, series: series.map((s) => ({ ...s, kind: 'bar' })), xDomain: [0, 20] })
  assert.doesNotMatch(bars, /data-graphkit="missing"/)
})
test('a sparkline keeps its line inside the picture, breaks at gaps and says nothing it was not told', () => {
  const draw = (props) =>
    renderToStaticMarkup(createElement(Sparkline, { width: 100, height: 20, values: [1, 5, null, 2, 3], ...props }))
  const out = draw({ fill: true, endPoint: true, color: 'teal' })
  assert.match(out, /aria-hidden="true"/)
  assert.equal(out.match(/data-graphkit="line" d="([^"]*)"/)[1].match(/M/g).length, 2)
  assert.doesNotMatch(out, /NaN/)
  assert.match(draw({ label: 'Seven days', fill: '#fff2' }), /role="img" aria-label="Seven days".*fill="#fff2"/)
  assert.doesNotMatch(draw({ values: [4, 4, 4] }), /NaN/)
  assert.equal(draw({ values: [4, null] }), '')
})
