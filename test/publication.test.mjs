import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { charts } from '../scripts/fixtures.mjs'
import { printPages, vectorPdf } from '../dist/print.js'
import { categorySheet } from '../dist/editor.js'
import { ChartEditor } from '../dist/react/ChartEditor.js'
import {
  analysisArtwork, crossPlot, isCrossPlot, publicationFields, publicationFieldsFor, publicationFor, readFigure, readPublication, renderChartSvg,
} from '../dist/report.js'

const scatter = (publication, options = {}, points = [[1, 2], [4, 3], [9, 6]]) => ({
  kind: 'xy', version: 1, publication, series: [{ name: 'S', points }],
  options: { view: 'scatter', width: 900, height: 480, legend: 'none', xLabel: 'A', yLabel: 'B', title: 'Caption', ...options },
})
const panels = (publication, extra = {}) => ({
  kind: 'panels', version: 1, options: { title: 'T' }, xLabel: 'X', publication, ...extra,
  panels: extra.panels ?? [{ label: 'L', unit: 'm', series: [{ name: 'S', marksOnly: true, points: [{ x: 1, y: 2 }, { x: 5, y: 3 }] }] }],
})
const journal = { preset: 'journal', widthMm: 83 }
const texts = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1])
/** The frame of the first plot, the only unfilled rect. */
const frame = (svg) => {
  const [, x, y, w, h] = svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).map(Number)
  return { x, y, w, h }
}
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)

test('a figure without settings, or with the screen style alone, keeps its artwork', () => {
  for (const chart of Object.values(charts)) {
    const usual = renderChartSvg(chart)
    for (const publication of [undefined, {}, { preset: 'screen' }]) assert.equal(renderChartSvg({ ...chart, publication }), usual)
    assert.notEqual(renderChartSvg({ ...chart, publication: journal }), usual)
  }
})

test('the settings read back unchanged, and bad ones are named', () => {
  const full = {
    preset: 'journal', widthMm: 83, aspect: { mode: 'units', ratio: 2 }, fontSizePt: 7, fontFamily: 'Helvetica, Arial', lineWidthPt: 1,
    referenceLines: [{ slope: 1, intercept: 0, label: '1:1', dash: '4 3', color: '#000000' }], markerSizePt: 3, frame: 'box', ticks: 'in',
    minorTicks: true, grid: 'none', legend: 'inside-top-left', panelLabel: '(a)', showTitle: false,
  }
  assert.deepEqual(readPublication(full, 'scatter'), full)
  assert.deepEqual(readFigure(scatter(full)).publication, full)
  for (const [bad, message] of [
    [{ widthmm: 83 }, /unknown publication setting "widthmm"/], [{ widthMm: 4 }, /widthMm, expected 40 to 400/], [{ widthMm: '83' }, /widthMm/],
    [{ aspect: { mode: 'panel' } }, /ratio above zero/], [{ aspect: { mode: 'panel', ratio: 9 } }, /0.2 to 5/], [{ aspect: { mode: 'x' } }, /aspect mode/],
    [{ referenceLines: [{}] }, /slope/], [{ referenceLines: [{ slope: 1, dash: 'url(x)' }] }, /dash/], [{ fontFamily: 'a"><script>' }, /fontFamily/],
    [{ legend: 'left' }, /legend/], [{ showTitle: 1 }, /showTitle/], [[], /object/],
  ]) assert.throws(() => readPublication(bad), message)
})

test('the field list matches what the reader accepts and covers every setting', () => {
  for (const f of publicationFields) {
    for (const preset of ['screen', 'journal']) {
      const value = f.default[preset]
      if (value === null) continue
      assert.doesNotThrow(() => readPublication({ [f.key]: f.control === 'aspect' ? { mode: value } : value }), f.key)
    }
    for (const c of f.choices ?? []) assert.doesNotThrow(() => readPublication({ [f.key]: f.control === 'aspect' ? { mode: c.value, ratio: 1 } : c.value }))
    if (f.control === 'number') {
      for (const v of [f.min, f.max, ...(f.suggestions ?? []).map((s) => s.value)]) assert.doesNotThrow(() => readPublication({ [f.key]: v }))
      for (const v of [f.min - 0.01, f.max + 1]) assert.throws(() => readPublication({ [f.key]: v }))
    }
  }
  const modes = (target) => publicationFieldsFor(target).find((f) => f.key === 'aspect')?.choices.map((c) => c.value)
  assert.deepEqual(modes('scatter'), ['free', 'equal', 'panel', 'units'])
  assert.deepEqual(modes('box'), ['free', 'panel'])
  assert.equal(modes('radar'), undefined)
})

test('settings that would misread a figure are refused, and dropped on request', () => {
  const cross = crossPlot(journal)
  for (const name of ['bars', 'box', 'histogram']) {
    assert.throws(() => renderChartSvg({ ...charts[name], publication: { aspect: { mode: 'equal' } } }), /needs a line, scatter or panels figure/)
    assert.throws(() => renderChartSvg({ ...charts[name], publication: { referenceLines: [{ slope: 1 }] } }), /reference lines need/)
  }
  assert.deepEqual(publicationFor('bar', cross), journal)
  assert.deepEqual(categorySheet(scatter(cross), 'Group\tA\nOne\t1').publication, journal)
})

test('the width is the printed width and type is in points', () => {
  const svg = renderChartSvg(scatter({ ...journal, fontSizePt: 7 }))
  assert.match(svg, /^<svg[^>]* width="314" height="\d+" viewBox="0 0 235.28 [\d.]+" data-width-mm="83" data-height-mm="[\d.]+"/)
  assert.ok([...svg.matchAll(/font-size="([\d.]+)"/g)].every((m) => m[1] === '7'))
  assert.match(svg, /font-family="Arial, Helvetica, sans-serif"/)
  assert.ok([...svg.matchAll(/stroke-width="([\d.]+)"/g)].every((m) => Number(m[1]) >= 0.5))
  assert.ok(!texts(svg).includes('Caption'))
  assert.match(svg, /<title>Caption<\/title>/)
  assert.ok(texts(renderChartSvg(scatter({ ...journal, showTitle: true }))).includes('Caption'))
  assert.match(renderChartSvg(scatter({ ...journal, heightMm: 60 })), /data-height-mm="60(\.\d+)?"/)
  assert.throws(() => renderChartSvg(scatter({ ...journal, widthMm: 40, fontSizePt: 24 })), /width leaves no room/)
})

test('equal axes give X and Y one range in a square panel', () => {
  const ticks = (chart) => {
    const svg = renderChartSvg(chart)
    const { w, h } = frame(svg)
    near(w, h)
    const labels = texts(svg).filter((t) => /^[−\d.]+$/.test(t))
    assert.deepEqual(labels.slice(0, labels.length / 2), labels.slice(labels.length / 2))
    return labels.slice(0, labels.length / 2)
  }
  const cross = crossPlot(journal)
  assert.ok(isCrossPlot(cross))
  assert.equal(crossPlot(cross).referenceLines.length, 1)
  assert.deepEqual(ticks(scatter(cross)), ['0', '2', '4', '6', '8', '10'])
  // A limit on one axis applies to both. Limits that disagree take the wider range and hide nothing.
  assert.deepEqual(ticks(scatter(cross, { yMax: 12 })).at(-1), '12')
  assert.deepEqual(ticks(scatter(cross, { xMin: 0, xMax: 10, yMin: -5, yMax: 5 })), ['−4', '−2', '0', '2', '4', '6', '8', '10'])
  // A crop of X to 5 leaves out the point at 9, while Y keeps its own range up to 6 and room for the marker.
  assert.deepEqual(ticks(scatter(cross, { xMax: 5 })).at(-1), '7')
  assert.equal(renderChartSvg(scatter(cross, { xMax: 5 })).match(/<circle/g).length, 2)
  assert.deepEqual(ticks(scatter(cross, { yStep: 5 })), ['0', '5', '10'])
  // Two panels share the same limits as well.
  const two = panels(cross, { panels: [2, 9].map((y) => ({ label: 'P' + y, unit: '', series: [{ name: 'S', points: [{ x: 0, y: 0 }, { x: 4, y }] }] })) })
  for (const p of analysisArtwork(two).plots) {
    near(p.right - p.left, p.bottom - p.top)
    assert.deepEqual(p.domain, [0, 10])
  }
})

test('the 1:1 line runs from corner to corner of a cross plot and other lines follow their equation', () => {
  const svg = renderChartSvg(scatter({ ...journal, aspect: { mode: 'equal' }, referenceLines: [{ slope: 1 }, { slope: 0.5, intercept: 2, color: '#123456' }] }))
  const { x, y, w, h } = frame(svg)
  const [one, two] = [...svg.matchAll(/<path d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)"|<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)"/g)].map((m) => m.slice(1).filter(Boolean).map(Number))
  one.forEach((v, i) => near(v, [x, y + h, x + w, y][i]))
  two.forEach((v, i) => near(v, [x, y + h * 0.8, x + w, y + h * 0.3][i]))
  assert.match(svg, /stroke="#123456"/)
})

test('a panel ratio and a unit ratio are exact', () => {
  for (const ratio of [0.5, 1.6, 2]) {
    const { w, h } = frame(renderChartSvg(scatter({ ...journal, aspect: { mode: 'panel', ratio } })))
    near(w / h, ratio, 0.002)
  }
  const limits = { xMin: 0, xMax: 10, yMin: 0, yMax: 4 }
  const { w, h } = frame(renderChartSvg(scatter({ ...journal, aspect: { mode: 'units', ratio: 2 } }, limits, [[1, 2]])))
  near(h / 4 / (w / 10), 2, 0.002)
  assert.throws(() => renderChartSvg(scatter({ ...journal, aspect: { mode: 'units', ratio: 1 } }, { ...limits, yMax: 0.1 }, [[1, 0.05]])), /100 times as wide as tall/)
})

test('the legend finds a free corner, moves above a full plot and is absent for one series', () => {
  const full = Array.from({ length: 400 }, (_, i) => [i % 20, Math.floor(i / 20)])
  const with2 = (points, legend) => ({ ...scatter({ ...journal, legend }, { legend: 'bottom' }, points), series: [{ name: 'First', points }, { name: 'Second', points: [[1, 1]] }] })
  const place = (chart) => {
    const svg = renderChartSvg(chart)
    const m = svg.match(/<text transform="translate\(([\d.]+) ([\d.]+)\)"[^>]*>First</)
    const f = frame(svg)
    return !m ? 'none' : m[2] < f.y ? 'top' : m[1] < f.x + f.w / 2 ? 'left' : 'right'
  }
  assert.equal(place(with2([[1, 1], [5, 5], [9, 9]])), 'left')
  assert.equal(place(with2([[1, 9], [5, 5], [9, 1]])), 'right')
  assert.equal(place(with2(full)), 'top')
  assert.equal(place(with2(full, 'none')), 'none')
  assert.equal(place({ ...scatter(journal, { legend: 'bottom' }), series: [{ name: 'First', points: [[1, 1], [2, 2]] }] }), 'none')
})

test('panel letters advance, text is escaped and labels use a true minus sign', () => {
  const two = panels({ ...journal, panelLabel: '(a)' }, { panels: [0, 1].map(() => ({ label: '<b>', unit: 'm', yLabel: 'Depth', series: [{ name: 'S', points: [{ x: 0, y: -4 }, { x: 4, y: 3 }] }] })) })
  const svg = renderChartSvg(two)
  for (const t of ['(a)', '(b)', 'Depth', '&lt;b&gt;', '−4']) assert.ok(texts(svg).includes(t), t)
  assert.doesNotMatch(svg, /<b>/)
})

test('horizontal bars and boxes grow with their rows, or refuse a panel too flat to label', () => {
  const many = { ...charts.box, publication: journal }
  assert.ok(renderChartSvg(many).match(/>Site \d+/g).length === 24)
  assert.throws(() => renderChartSvg({ ...many, publication: { ...journal, aspect: { mode: 'panel', ratio: 4 } } }), /24 rows need a taller panel/)
})

test('an outlined font replaces every label', () => {
  const font = { measure: (v, size) => v.length * size * 0.5, outline: (v, size, x) => `M${x} 0h${v.length * size}` }
  for (const chart of [scatter(crossPlot(journal)), ...Object.values(charts).map((c) => ({ ...c, publication: journal }))]) {
    const svg = renderChartSvg(chart, font)
    assert.doesNotMatch(svg, /<text/)
    assert.match(svg, /aria-label=/)
  }
})

test('a printed page keeps the chosen width, and the plot area is reported for a cursor', async () => {
  const [page] = printPages(scatter(journal))
  assert.equal(page.widthMm, 83)
  let box
  await vectorPdf([page], () => ({}), () => {}, async (_, __, b) => { box = b }, () => new Blob())
  near(box.width, (83 / 25.4) * 72)
  assert.equal(printPages({ ...charts.panels, publication: journal }).length, 1)
  assert.equal(analysisArtwork({ ...charts.panels, publication: journal }).plots.length, 2)
})

test('the editor offers the cross plot, a ratio and only the settings that suit the figure', () => {
  const html = (initial) => renderToStaticMarkup(createElement(ChartEditor, { initial }))
  const scatterHtml = html(scatter({ ...journal, aspect: { mode: 'panel', ratio: 1.6 } }))
  for (const part of ['1:1 cross plot', 'Journal style', 'Width ÷ height', 'value="1.6"', 'Prints at 83 ×', 'Add a sloped line']) assert.ok(scatterHtml.includes(part), part)
  const bars = html(charts.bars)
  assert.ok(bars.includes('Printed width'))
  for (const part of ['1:1 cross plot', 'Equal axes', 'Marker size', 'Prints at']) assert.ok(!bars.includes(part), part)
})

test('a host toolbar gets the current figure and sits between the preview and the buttons', () => {
  const initial = scatter(journal)
  let seen
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial, toolbar: (figure, change) => { seen = [figure, typeof change]; return createElement('p', null, 'Host tools') } }))
  assert.deepEqual(seen, [initial, 'function'])
  assert.ok(html.indexOf('<img') < html.indexOf('Host tools') && html.indexOf('Host tools') < html.indexOf('Chart JSON'))
})
