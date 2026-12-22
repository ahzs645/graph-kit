import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProfilePlot, gradeBar, profileLayout, profilePaths } from '../dist/react/ProfilePlot.js'
import { analysisArtwork } from '../dist/analysis-svg.js'
import { readAnalysis } from '../dist/analysis.js'

const run = [100, 110, 105, 90].map((y, i) => ({ x: i * 100, y }))
const count = (html, name) => html.split(`data-graphkit="${name}"`).length - 1

test('a profile spans its width and keeps grade bars clear of the line', () => {
  const p = profileLayout(run, { width: 320, grades: 'bars' })
  assert.equal(p.px(0), 8)
  assert.equal(p.px(300), 312)
  assert.equal(p.py(110), 8)
  assert.ok(p.py(90) < p.base - gradeBar(100))
  assert.deepEqual(
    p.slopes.map((s) => s.grade),
    [10, -5, -15],
  )
  assert.equal(profileLayout(run.slice(0, 1), { width: 320 }), null)
  assert.equal(profileLayout([{ x: 0, y: null }, { x: 1, y: null }], { width: 320 }), null)
})
test('level ground stays level and a fixed domain holds', () => {
  const flat = [0, 1].map((x) => ({ x, y: 50 + x }))
  const p = profileLayout(flat, { width: 320, minSpan: 10 })
  assert.ok(p.py(50) - p.py(51) < 12)
  const speed = profileLayout([{ x: 0, y: 4 }, { x: 1, y: 8 }], { width: 320, domain: [0, 8] })
  assert.equal(speed.py(4) - speed.py(8), speed.py(0) - speed.py(4))
})
test('missing heights and separate legs break the line', () => {
  const points = [
    { x: 0, y: 1 },
    { x: 1, y: 2 },
    { x: 2, y: null },
    { x: 3, y: 3 },
    { x: 4, y: 4 },
    { x: 4, y: 9 },
    { x: 5, y: 8 },
  ]
  const p = profileLayout(points, { width: 320 })
  assert.equal(profilePaths(p.line, p.base).line.split('M').length - 1, 3)
  assert.equal(p.gaps.length, 2)
  assert.equal(p.slopes.length, 3)
  assert.equal(p.read(1.5).y, null)
  assert.equal(p.read(0.5).y, 1.5)
  assert.equal(p.read(0.4, true).x, 0)
  assert.equal(p.read(4.5).y, 8.5)
  assert.equal(p.read(-9).x, 0)
  assert.doesNotMatch(profilePaths(p.line, p.base).area, /NaN/)
})
test('a given grade wins over the measured one, and unknown stays unknown', () => {
  const p = profileLayout(
    [
      { x: 0, y: 0, grade: 4 },
      { x: 1, y: 9, grade: 6 },
      { x: 2, y: 9, grade: null },
      { x: 3, y: 9, grade: null },
    ],
    { width: 320, grades: 'fill' },
  )
  assert.deepEqual(
    p.slopes.map((s) => s.grade),
    [5, 6, null],
  )
})
test('the live profile draws only the marks asked for', () => {
  const draw = (props) =>
    renderToStaticMarkup(
      createElement(ProfilePlot, { label: 'Height', points: run, width: 320, describe: () => 'All of it', ...props }),
    )
  const plain = draw({})
  assert.equal(count(plain, 'profile-grade'), 0)
  assert.equal(count(plain, 'profile-ends'), 0)
  assert.match(plain, /role="slider"/)
  assert.match(plain, /aria-valuetext="All of it"/)
  const full = draw({ grades: 'bars', ends: true, title: 'Elevation' })
  assert.equal(count(full, 'profile-grade'), 3)
  assert.equal(count(full, 'profile-ends'), 1)
  const filled = draw({ grades: 'fill', gradeColor: (g) => (g > 0 ? 'red' : 'blue') })
  assert.equal(count(filled, 'profile-area'), 0)
  assert.match(filled, /fill="red"/)
  assert.doesNotMatch(full + filled, /NaN|Infinity/)
})
test('a report figure carries the profile style', () => {
  const figure = (style) => ({
    kind: 'panels',
    version: 1,
    options: { title: 'Run' },
    xLabel: 'Distance (m)',
    panels: [{ label: 'Elevation', unit: 'm', series: [{ name: 'Ground', points: run, ...style }] }],
  })
  const plain = analysisArtwork(figure({}))
  const styled = analysisArtwork(figure({ area: true, ends: true, grades: true }))
  assert.equal(plain.svg.includes('fill-opacity="0.48"'), false)
  assert.equal(styled.svg.split('fill-opacity="0.48"').length - 1, 3)
  assert.match(styled.svg, /#16a34a/)
  assert.match(styled.svg, /#dc2626/)
  assert.match(styled.svg, /fill-opacity="0.14"/)
  assert.ok(styled.height > plain.height)
  const saved = readAnalysis(JSON.parse(JSON.stringify(readAnalysis(figure({ grades: true })))))
  assert.equal(saved.panels[0].series[0].grades, true)
  assert.throws(() => readAnalysis(figure({ grades: 'yes' })), /profile style/)
})
