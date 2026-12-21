import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analysisArtwork,
  analysisCsv,
  analysisRows,
  readFigure,
  readAnalysis,
  renderChartSvg,
  profileCursor,
} from '../dist/report.js'
const base = { version: 1, source: 'X & Y', options: { title: '<Trial>', description: 'A & B' } }
const sample = {
  ...base,
  kind: 'panels',
  xLabel: 'Year',
  panels: [
    {
      label: 'Temperature',
      unit: '°C',
      series: [
        {
          name: 'Median',
          band: 'P10–90',
          points: [
            { x: 1, y: 0, range: [-1, 2] },
            { x: 2, y: 2, range: [1, 3] },
            { x: 3, y: 4 },
            { x: 4, y: 6, range: [3, 9] },
            { x: 5, y: null, note: 'cloud' },
            { x: 6, y: 4, range: [3, 5] },
          ],
        },
      ],
    },
  ],
}
const bins = {
  ...base,
  kind: 'histogram',
  unit: 'Pixels',
  bins: [
    { from: 5, to: 6, count: 0 },
    { from: 6, to: 7, count: 10 },
  ],
  below: 2,
  above: 1,
  missing: 3,
  markers: [{ value: 6.3, label: 'Mean' }],
}
const box = {
  ...base,
  kind: 'box',
  unit: 'kg',
  boxes: [
    { label: 'A', summary: { min: -1, q1: 1, median: 2, q3: 3, max: 4, n: 7 } },
    { label: 'B', summary: null },
  ],
}
const matrix = {
  ...base,
  kind: 'matrix',
  unit: 'ha',
  rows: ['=cmd', 'B'],
  columns: ['X', 'Y'],
  cells: [
    [0, null],
    [-2, 1],
  ],
}
const radar = {
  ...base,
  kind: 'radar',
  axes: [{ label: 'A', weight: -2 }, { label: 'B' }, { label: 'C' }],
  series: [{ name: 'North', values: [0, null, 1] }],
}
for (const figure of [sample, bins, box, matrix, radar]) {
  test(figure.kind + ' round trips without leaking markup or mutating input', () => {
    const before = structuredClone(figure)
    const normalized = readFigure({ ...figure, html: '<script/>' })
    assert.equal('html' in normalized, false)
    const restored = readFigure(JSON.parse(JSON.stringify(normalized)))
    assert.deepEqual(restored, normalized)
    const svg = renderChartSvg(restored)
    assert.match(svg, /<title>&lt;Trial&gt;<\/title>/)
    assert.match(svg, /<desc>A &amp; B<\/desc>/)
    assert.doesNotMatch(svg, /NaN|Infinity|undefined|<script/)
    assert.deepEqual(figure, before)
    assert.ok(analysisRows(restored).length > 1)
    assert.doesNotMatch(
      renderChartSvg(restored, { measure: (t) => t.length * 8, outline: () => 'M0 0L1 1' }),
      /<text /,
    )
  })
}
test('missing bounds split only the band, missing centres split both, singletons stay visible', () => {
  const { svg } = analysisArtwork(sample)
  assert.equal(svg.match(/<polygon /g).length, 1)
  assert.equal(svg.match(/<polyline /g).length, 1)
  assert.equal(svg.match(/<circle /g).length, 5)
  assert.doesNotMatch(renderChartSvg({ ...sample, maxGap: 0.5 }), /<polygon|<polyline/)
  assert.match(analysisCsv(sample), /5,,,,P10–90,cloud/)
})
test('panels share the station axis, preserve independent units and bound keyboard/pointer navigation', () => {
  const p = {
    ...sample,
    panels: [
      ...sample.panels,
      {
        label: 'Cut',
        unit: 'm²',
        series: [
          {
            name: 'Cut',
            points: [
              { x: 4, y: 20 },
              { x: 8, y: 0 },
            ],
          },
        ],
      },
    ],
  }
  const { plots } = analysisArtwork(p)
  assert.deepEqual(
    plots.map((v) => v.domain),
    [
      [1, 8],
      [1, 8],
    ],
  )
  const cursor = profileCursor([1, 2, 4, 8], plots[1])
  assert.equal(cursor.at(-100), 0)
  assert.equal(cursor.at(1e6), 3)
  assert.equal(cursor.at(cursor.position(3.8)), 2)
  assert.equal(cursor.move(0, 'ArrowLeft'), 0)
  assert.equal(cursor.move(2, 'End'), 3)
  assert.equal(cursor.move(2, 'Home'), 0)
  assert.equal(cursor.move(1, 'ArrowRight'), 2)
  assert.equal(cursor.move(3, 'ArrowUp'), 3)
  assert.throws(() => profileCursor([2, 2], plots[0]))
})
test('separate missing bins and cells, actual whiskers and incomplete score polygons', () => {
  assert.match(renderChartSvg(bins), /2 below · 1 above · 3 missing/)
  assert.match(analysisCsv(matrix), /'=cmd,0,/)
  assert.match(analysisCsv(box), /A,kg,-1,1,2,3,4,7/)
  assert.match(renderChartSvg(box), /No observations/)
  assert.equal(renderChartSvg(radar).match(/<polygon /g).length, 4)
  assert.equal(analysisRows(radar)[2][2], '')
})
test('reject malformed specifications before rendering', () => {
  for (const invalid of [
    { ...sample, version: 2 },
    { ...sample, maxGap: 0 },
    { ...sample, domain: [2, 1] },
    {
      ...sample,
      ticks: [
        { value: 1, label: 'x' },
        { value: 1, label: 'y' },
      ],
    },
    { ...matrix, cells: [[1], [2]] },
    {
      ...matrix,
      cells: [
        [NaN, null],
        [3, 4],
      ],
    },
    { ...box, boxes: [{ label: 'x', summary: { ...box.boxes[0].summary, q3: -4 } }] },
    { ...radar, series: [{ name: 'N', values: [0, -0.1, 1] }] },
    { ...radar, axes: [] },
    { ...bins, missing: -1 },
    { ...bins, bins: [{ ...bins.bins[0], color: 'url(x)' }] },
    { ...bins, bins: [bins.bins[0], { ...bins.bins[1], from: 6.5 }] },
  ])
    assert.throws(() => readAnalysis(invalid))
  const p = structuredClone(sample)
  const s = p.panels[0].series[0]
  s.points[0].range = [5, -1]
  assert.throws(() => readAnalysis(p))
  delete s.points[0].range
  s.points.reverse()
  assert.throws(() => readAnalysis(p))
})
