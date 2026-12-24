import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { charts } from '../scripts/fixtures.mjs'
import { openFigure } from '../dist/editor.js'
import { printPages } from '../dist/print.js'
import { ChartEditor, ChartTable } from '../dist/react/ChartEditor.js'
import { analysisCsv, panelGrid, publicationFieldsFor, readFigure, readPublication, renderChartSvg } from '../dist/report.js'

const xy = (points, options = {}, publication) => ({
  kind: 'xy', version: 1, series: [{ name: 'S', points }], ...(publication ? { publication } : {}),
  options: { view: 'scatter', width: 900, height: 480, legend: 'none', xLabel: 'A (m)', yLabel: 'B (m)', ...options },
})
const small = xy([[0, 1], [4, 5]]), large = xy([[2, 3], [9, 30]])
const equal = { aspect: { mode: 'equal' } }
const grid = (panels, more = {}) => ({ kind: 'grid', version: 1, options: { title: '' }, columns: 2, panels: panels.map((p) => (p.figure ? p : { figure: p })), publication: { preset: 'journal', panelLabel: '(a)' }, ...more })
/** Every plot frame, in the order of the panels. */
const frames = (svg) => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/g)].map((m) => m.slice(1).map(Number)).map(([x, y, w, h]) => ({ x, y, w, h }))
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)

test('plots line up in rows and columns at the printed width, whatever their labels take', () => {
  const svg = renderChartSvg(grid([small, xy([[0, 1000000], [4, 2000000]]), charts.histogram, large], { publication: { preset: 'journal', widthMm: 140, panelLabel: '(a)' } }))
  assert.match(svg, /data-width-mm="140"/)
  const [a, b, c, d] = frames(svg)
  near(a.x, c.x)
  near(b.x, d.x)
  near(a.y, b.y)
  near(c.y, d.y)
  for (const f of [b, c, d]) near(f.w, a.w)
  near(a.h, b.h)
  assert.deepEqual(texts(svg).filter((t) => /^\([a-d]\)$/.test(t)), ['(a)', '(b)', '(c)', '(d)'])
  assert.match(renderChartSvg(grid([small, small], { publication: undefined })), /data-width-mm="180"/)
})

test('each panel keeps its shape, and a free one fills the row', () => {
  const [a, b] = frames(renderChartSvg(grid([xy([[0, 0], [5, 8]], {}, equal), small])))
  near(a.w, a.h)
  near(b.h, a.h)
  const [c, d] = frames(renderChartSvg(grid([xy([[0, 1], [4, 5]], {}, { aspect: { mode: 'panel', ratio: 2 } }), xy([[0, 1], [4, 5]], {}, equal)], { widths: 'match' })))
  near(c.w / c.h, 2, 0.01)
  near(d.w, d.h)
  near(c.h, d.h)
  const [e, f] = frames(renderChartSvg(grid([small, small], { widths: [2, 1] })))
  near(e.w / f.w, 2, 0.01)
  const [g, h, i] = frames(renderChartSvg(grid([{ figure: small, span: 2 }, small, small])))
  near(g.x, h.x)
  near(g.x + g.w, i.x + i.w)
  const svg = renderChartSvg(grid([small, small, small, small], { publication: { preset: 'journal', heightMm: 100 } }))
  near(Number(svg.match(/data-height-mm="([\d.]+)"/)[1]), 100, 0.4)
})

test('shared axes have one range, print once, and refuse unlike axes', () => {
  const svg = renderChartSvg(grid([small, large, small, large], { shareX: true, shareY: true }))
  assert.equal(texts(svg).filter((t) => t === 'A (m)').length, 2)
  assert.equal(texts(svg).filter((t) => t === 'B (m)').length, 2)
  // 4 on X is at the same place in the small panel (a) as it would be in (c): both columns have their own range.
  const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => m.slice(1).map(Number))
  const [a, b] = frames(svg)
  // Y runs from 0 to 35 in both panels of a row, with room for the marker at 30.
  near((a.y + a.h - dots[1][1]) / a.h, 5 / 35, 0.005)
  near((b.y + b.h - dots[2][1]) / b.h, 3 / 35, 0.005)
  // Equal axes tie X and Y together, so both panels get the wider range on both axes.
  const tied = renderChartSvg(grid([xy([[0, 1], [4, 5]], {}, equal), xy([[2, 3], [9, 30]], {}, equal)], { shareY: true }))
  const [p] = frames(tied)
  const first = [...tied.matchAll(/<circle cx="([\d.]+)"/g)].map((m) => Number(m[1]))[1]
  near((first - p.x) / p.w, 4 / 35, 0.005)
  assert.throws(() => renderChartSvg(grid([small, xy([[0, 1]], { yLabel: 'C (kg)' })], { shareY: true })), /panel \(a\) and panel \(b\) share a Y axis and need the same Y axis title/)
  assert.throws(() => renderChartSvg(grid([charts.bars, small].map((f) => ({ ...f, options: { ...f.options, xLabel: 'A (m)' } })), { columns: 1, shareX: true })), /the same groups/)
})

test('one legend lists each distinct entry once', () => {
  const two = (points) => ({ ...xy(points), series: [{ name: 'North', points }, { name: 'South', points: points.map(([x, y]) => [x, y + 1]) }] })
  for (const legend of ['top', 'bottom', 'right']) {
    const svg = renderChartSvg(grid([two([[0, 1], [4, 5]]), two([[0, 2], [4, 7]])], { legend }))
    assert.equal(texts(svg).filter((t) => t === 'North').length, 1, legend)
  }
})

test('any kind of figure can be a panel, and settings of the page win', () => {
  const kinds = Object.values(charts).map((figure) => ({ ...figure, publication: { widthMm: 60, fontSizePt: 20 } }))
  const svg = renderChartSvg(grid(kinds, { columns: 2 }))
  assert.match(svg, /data-width-mm="180"/)
  assert.doesNotMatch(svg, /font-size="20"/)
  assert.equal(texts(svg).filter((t) => /^\([a-f]\)$/.test(t)).length, 6)
})

test('a grid is checked, and errors name the panel', () => {
  for (const [bad, message] of [
    [{ columns: 0 }, /1 to 12 columns/], [{ panels: [] }, /1 to 48 panels/], [{ widths: [1] }, /dimensions/], [{ widths: [1, 0] }, /above zero/],
    [{ gapMm: 90 }, /0 to 30 mm/], [{ legend: 'left' }, /legend/], [{ panels: [{ figure: small }, { figure: xy([[0, 'x']]) }] }, /panel 2: invalid point/],
    [{ panels: [{ figure: grid([small]) }] }, /cannot hold another grid/], [{ panels: [{ figure: small, span: 3 }] }, /spans 1 to 2/],
  ]) assert.throws(() => readFigure(grid([small], bad)), message)
  assert.throws(() => readPublication(equal, 'grid'), /each panel of a grid has a shape of its own/)
  assert.throws(() => renderChartSvg(grid([small, small, small, small, small, small], { columns: 6, publication: { preset: 'journal', widthMm: 83 } })), /no room for 6 columns/)
  assert.equal(publicationFieldsFor('grid').find((f) => f.key === 'widthMm').default.journal, 180)
})

test('a grid saves, reopens, exports and prints as one figure', () => {
  const joined = panelGrid([xy([[0, 1], [4, 5]], {}, { preset: 'journal', widthMm: 83, ...equal, panelLabel: '(c)' }), large])
  assert.deepEqual(joined.publication, { panelLabel: '(a)', preset: 'journal' })
  assert.deepEqual(joined.panels[0].figure.publication, equal)
  const spec = readFigure(joined)
  assert.deepEqual(openFigure(JSON.stringify({ renderer: 'graph-kit', source: spec })), spec)
  assert.equal(printPages(spec).length, 1)
  assert.equal(analysisCsv(spec), 'Panel 1,\r\nSeries,A (m),B (m)\r\nS,0,1\r\nS,4,5\r\n\r\nPanel 2,\r\nSeries,A (m),B (m)\r\nS,2,3\r\nS,9,30\r\n')
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: spec }))
  for (const part of ['Panel to edit', 'One Y axis for each row', 'Shape and style of this panel', 'Prints at 180']) assert.ok(html.includes(part), part)
  assert.equal(html.match(/Printed width/g).length, 1)
  assert.equal(renderToStaticMarkup(createElement(ChartTable, { chart: spec })).match(/<table/g).length, 2)
})
