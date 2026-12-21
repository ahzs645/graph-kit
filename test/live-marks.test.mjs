import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LiveLine, LiveBar, drawPoints, linePath, measureSpan, barPath } from '../dist/react/LiveMarks.js'

test('projected paths retain gaps, true zero, and host clipping', () => {
  const points = [0, 1, null, 3, 4].map((y, x) => ({ x, y }))
  assert.equal(linePath(points), 'M0,0L1,1M3,3L4,4')
  assert.equal(linePath(points, 'linear', true), 'M0,0L1,1L3,3L4,4')
  const html = renderToStaticMarkup(
    createElement(LiveLine, {
      points,
      clipPath: 'url(#view)',
      type: 'monotone',
      strokeOpacity: 0.25,
      payload: { secret: 'private' },
    }),
  )
  assert.match(html, /clip-path="url\(#view\)"/)
  assert.match(html, /stroke-opacity="0.25"/)
  assert.doesNotMatch(html, /private|payload|NaN/)
})
test('signed bars, missing values and small corners', () => {
  assert.deepEqual(measureSpan({ min: -2, max: 6, value: -2 }), { start: 0, length: 25 })
  assert.deepEqual(measureSpan({ min: -2, max: 6, value: 9 }), { start: 25, length: 75 })
  assert.equal(measureSpan({ min: 0, max: 5, value: null }).length, 0)
  assert.equal(barPath(20, 4, -3, 2), 'M20,4h-3v2h3Z')
  assert.equal(barPath(0, 0, 5, NaN), null)
  const html = renderToStaticMarkup(
    createElement(LiveBar, { x: 5, y: 5, width: 2, height: -6, fill: 'url(#missing)', radius: [4, 4, 0, 0] }),
  )
  assert.match(html, /M6,5H6/)
  assert.match(html, /fill="url\(#missing\)"/)
})
test('paint projected scatter points individually at the original coordinates', () => {
  const arcs = []
  drawPoints(
    {
      beginPath() {},
      arc(...a) {
        arcs.push(a.slice(0, 3))
      },
      fill() {},
    },
    [
      { x: 0, y: 1 },
      { x: 0, y: 1 },
      { x: NaN, y: 1 },
    ],
    2,
  )
  assert.deepEqual(arcs, [
    [0, 1, 2],
    [0, 1, 2],
  ])
})

import { readFigure, renderChartSvg, analysisCsv } from '../dist/report.js'
import { printPages } from '../dist/print.js'
test('reference lines round trip on screen and in print, never as readings', () => {
  const panel = {
    label: 'Station',
    unit: 'µg/m³',
    series: [
      {
        name: 'PM',
        points: [
          { x: 1, y: 3 },
          { x: 2, y: null },
        ],
      },
    ],
  }
  const spec = { kind: 'panels', version: 1, options: { title: 'Readings' }, xLabel: 'Hour', panels: [panel] }
  const withGuide = (extra = {}) => ({
    ...spec,
    grid: false,
    legend: false,
    panels: [{ ...panel, references: [{ label: 'Limit <25', value: 25, ...extra }] }],
  })
  assert.doesNotMatch(renderChartSvg(withGuide()), /Limit/)
  const source = readFigure(withGuide({ extendScale: true }))
  assert.match(renderChartSvg(source), /Limit &lt;25/)
  assert.match(printPages(source)[0].svg, /Limit &lt;25/)
  assert.equal(analysisCsv(source), analysisCsv(spec))
  assert.throws(() => readFigure(withGuide({ value: Infinity })))
  assert.throws(() => readFigure(withGuide({ color: 'url(example)' })))
  assert.throws(() => readFigure(withGuide({ extendScale: 1 })))
  assert.throws(() => readFigure({ ...spec, legend: 0 }))
})
