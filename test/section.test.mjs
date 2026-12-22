import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { differenceAreas, drawLayers, layerExtent, layerParts, sectionFigure, sectionFrame } from '../dist/section.js'
import { SectionPlot } from '../dist/react/SectionPlot.js'
import { analysisArtwork } from '../dist/analysis-svg.js'
import { analysisCsv, readAnalysis } from '../dist/analysis.js'

const frame = sectionFrame({ width: 110, height: 60 }, [0, 100], [0, 50], { top: 5, right: 5, bottom: 5, left: 5 })
const ground = [10, 12, null, 14, 16].map((y, i) => ({ x: i * 25, y }))

test('a frame maps both ways', () => {
  assert.deepEqual([frame.x(0), frame.x(100), frame.y(0), frame.y(50)], [5, 105, 55, 5])
  assert.equal(frame.invertX(frame.x(37)), 37)
  assert.equal(frame.invertY(frame.y(8)), 8)
})
test('a gap breaks lines and areas, never bridges them', () => {
  const [line] = layerParts({ kind: 'line', color: '#000000', points: ground }, frame)
  assert.equal(line.d, 'M5 45L30 43M80 41L105 39')
  const [area] = layerParts({ kind: 'area', color: '#000000', points: ground }, frame)
  assert.equal(area.d.split('Z').length - 1, 2)
  // An unknown lower edge is a gap too. It is not the foot of the plot.
  const open = ground.map((p, i) => ({ ...p, to: i ? 2 : null }))
  assert.equal(layerParts({ kind: 'area', color: '#000000', points: open }, frame)[0].d.split('Z').length - 1, 1)
  assert.deepEqual(layerParts({ kind: 'line', color: '#000000', points: [] }, frame), [])
  assert.deepEqual(layerExtent([{ kind: 'line', color: '#000000', points: ground }]), [10, 16])
  assert.equal(layerExtent([]), null)
})
test('stems reach their other end or the foot, and dots share a path by colour', () => {
  const stem = (to) => layerParts({ kind: 'stems', color: '#000000', points: [{ x: 0, y: 40, to }] }, frame)[0].d
  assert.equal(stem(10), 'M5 15V45')
  assert.equal(stem(undefined), 'M5 15V55')
  const dots = Array.from({ length: 5000 }, (_, i) => ({ x: i / 50, y: 5, ...(i ? {} : { color: '#ff0000' }) }))
  assert.equal(layerParts({ kind: 'dots', color: '#000000', points: dots }, frame).length, 2)
})
test('cut and fill split where the two lines cross', () => {
  const { above, below } = differenceAreas([
    { x: 0, a: 4, b: 0 },
    { x: 10, a: 0, b: 4 },
    { x: 20, a: null, b: 4 },
  ])
  const crossing = above.find((p) => p.x === 5)
  assert.deepEqual(crossing, { x: 5, y: 2, to: 2 })
  assert.deepEqual(above.find((p) => p.x === 10), { x: 10, y: 4, to: 4 })
  assert.deepEqual(below.find((p) => p.x === 10), { x: 10, y: 4, to: 0 })
  assert.equal(above.at(-1).y, null)
})
test('a canvas gets the same layers in order', () => {
  const calls = []
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get: (t, k) => (k in t ? t[k] : (...args) => calls.push([k, ...args])),
    set: (t, k, v) => ((t[k] = v), true),
  })
  drawLayers(ctx, frame, [
    { kind: 'line', color: '#000000', points: ground, opacity: 0.5 },
    { kind: 'dots', color: '#000000', points: ground },
  ])
  assert.equal(calls.filter(([k]) => k === 'moveTo').length, 2)
  assert.equal(calls.filter(([k]) => k === 'arc').length, 4)
  assert.equal(ctx.globalAlpha, 1)
})

const spec = {
  title: 'Span 2',
  xLabel: 'Along the span (m)',
  unit: 'm',
  layers: [
    { kind: 'area', name: 'Ground', color: '#7c7360', points: ground },
    { kind: 'line', name: 'Ground', color: '#7c7360', points: ground },
    { kind: 'area', name: 'Envelope', span: '6 m below the wire', color: '#ff5a4d', points: [0, 100].map((x) => ({ x, y: 40, to: 34 })) },
    { kind: 'trees', name: 'Trees', span: 'crown to ground', color: '#7fb07a', print: '#4d7c0f', points: [{ x: 50, y: 25, to: 13 }] },
    { kind: 'line', color: '#ffffff', points: ground },
  ],
  rules: [{ x: 50, label: 'Tightest' }, { y: 30, label: 'Limit', dash: [4, 3], color: '#dc2626' }],
}
test('the saved figure keeps the layers, names and rules of the page', () => {
  const figure = readAnalysis(JSON.parse(JSON.stringify(sectionFigure(spec))))
  const [earth, envelope, trees] = figure.panels[0].series
  assert.equal(figure.panels[0].series.length, 3, 'one series per name, none for the unnamed layer')
  assert.equal(earth.area, true)
  assert.deepEqual(envelope.points[0].range, [34, 40])
  assert.equal(envelope.bandOnly, true, 'a shade draws no line through itself')
  assert.equal(earth.bandOnly, undefined)
  assert.equal(trees.color, '#4d7c0f')
  assert.equal(trees.marksOnly, true)
  const { svg } = analysisArtwork(figure)
  assert.match(svg, />Tightest</)
  assert.match(svg, />Limit</)
  assert.match(analysisCsv(figure), /Trees,50,25,13,25,crown to ground/)
})
test('an empty shade stays out of the key, and unknown ground does not break the figure', () => {
  const flat = [0, 1].map((x) => ({ x, y: 4, to: 4 }))
  const none = [0, 1].map((x) => ({ x, y: null }))
  const { series } = readAnalysis(
    sectionFigure({ ...spec, rules: [], layers: [{ kind: 'area', name: 'Fill', color: '#000000', points: flat }, { kind: 'line', name: 'Ground', color: '#000000', points: none }] }),
  ).panels[0]
  assert.deepEqual(series.map((s) => s.name), ['Ground'])
})
test('a chart with stops is a slider, and without them a picture', () => {
  const props = { label: 'Section', layers: spec.layers, x: [0, 100], y: [0, 50], height: 120, width: 300 }
  const plain = renderToStaticMarkup(createElement(SectionPlot, props))
  assert.match(plain, /role="img"/)
  assert.doesNotMatch(plain, /tabindex/)
  const live = renderToStaticMarkup(
    createElement(SectionPlot, { ...props, stops: [0, 50, 100], describe: () => 'Tightest 9 m', 'data-test': 'a' }),
  )
  assert.match(live, /role="slider"/)
  assert.match(live, /aria-valuetext="Tightest 9 m"/)
  assert.match(live, /outline:none/)
})
