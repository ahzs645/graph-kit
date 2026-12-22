import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { radarLayout, radarPath } from '../dist/radar.js'
import { RadarPlot } from '../dist/react/RadarPlot.js'

const names = ['Transit', 'Parks and trails', 'Schools', 'Groceries', 'Noise']
test('names fit the width at every size, and the rings use what is left', () => {
  let last = 0
  for (const width of [160, 240, 320, 480]) {
    const { radius, spokes, height } = radarLayout(names, { width })
    assert.ok(radius >= last, 'wider never draws smaller')
    last = radius
    for (const { label } of spokes) {
      if (!label) continue
      const wide = label.text.length * 5.8
      const left = label.anchor === 'start' ? label.x : label.anchor === 'end' ? label.x - wide : label.x - wide / 2
      assert.ok(left >= -1 && left + wide <= width + 1, `${label.text} at ${width}`)
      assert.ok(label.y > 0 && label.y <= height)
    }
  }
})
test('forty names leave out those that would touch', () => {
  const { spokes } = radarLayout(Array.from({ length: 40 }, (_, i) => `Metric ${i}`), { width: 300 })
  assert.ok(spokes.some((s) => s.label) && spokes.some((s) => !s.label))
})
test('the pointer finds its spoke, clockwise from the top', () => {
  const layout = radarLayout(names, { width: 300 })
  names.forEach((_, i) => assert.equal(layout.nearest(...layout.at(i, 0.6)), i))
})
test('a missing share leaves a gap and no filled shape', () => {
  const { at } = radarLayout(names, { width: 300 })
  assert.equal(radarPath([1, 1, 1, 1, 1], at).whole, true)
  const gap = radarPath([1, null, 1, 1, 1], at)
  assert.equal(gap.whole, false)
  assert.equal(gap.d.match(/M/g).length, 3)
})
test('the chart is a slider over its axes', () => {
  const html = renderToStaticMarkup(
    createElement(RadarPlot, {
      label: 'Comparison',
      width: 300,
      axes: names.map((label) => ({ id: label, label })),
      series: [{ id: 'a', color: '#0088aa', values: [0.2, 0.4, null, 1, 0] }],
      describe: (i) => (i === null ? 'No axis chosen' : names[i]),
    }),
  )
  assert.match(html, /role="slider"[^>]*aria-valuemax="5"/)
  assert.match(html, /aria-valuetext="No axis chosen"/)
  assert.doesNotMatch(html, /NaN/)
})
