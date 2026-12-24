import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartEditor } from '../dist/react/ChartEditor.js'
import { agreement, analysisRows, blandAltman, boxCaption, boxFigure, pasteBoxes, readFigure, renderChartSvg, summarizeBox } from '../dist/report.js'
import { unitOf } from '../dist/report-units.js'
import { tQuantile } from '../dist/stats.js'

const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' '))
const frame = (svg) => svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).slice(1).map(Number)

test('quantiles of t match the printed tables', () => {
  for (const [p, df, t] of [[0.975, 1, 12.706], [0.975, 2, 4.303], [0.975, 9, 2.262], [0.975, 16, 2.12], [0.975, 120, 1.98], [0.95, 10, 1.812], [0.995, 30, 2.75], [0.025, 16, -2.12]]) near(tQuantile(p, df), t, 0.0006)
  assert.equal(tQuantile(0.5, 5), 0)
})

// Peak expiratory flow by two meters, the example of Bland and Altman, Lancet 1986, first readings.
const wright = [494, 395, 516, 434, 476, 557, 413, 442, 650, 433, 417, 656, 267, 478, 178, 423, 427]
const mini = [512, 430, 520, 428, 500, 600, 364, 380, 658, 445, 432, 626, 260, 477, 259, 350, 451]
const pairs = { kind: 'xy', version: 1, series: [{ name: 'Peak flow', points: mini.map((v, i) => [v, wright[i]]), fit: { method: 'ols' } }], options: { view: 'scatter', width: 900, height: 700, legend: 'none', xLabel: 'Mini meter (l/min)', yLabel: 'Wright meter (l/min)' }, publication: { aspect: { mode: 'equal' }, referenceLines: [{ slope: 1 }] } }
test('limits of agreement match the example of Bland and Altman', () => {
  const r = agreement(wright.map((v, i) => v - mini[i]))
  // Printed there: mean −2.1, SD 38.8, interval of the bias −22.0 to 17.8. It rounds 1.96 to 2 for the limits.
  near(r.bias, -2.1)
  near(r.sd, 38.8)
  near(r.ci.bias[0], -22, 0.1)
  near(r.ci.bias[1], 17.8, 0.1)
  near(r.bias - 2 * r.sd, -79.7, 0.1)
  near(r.bias + 2 * r.sd, 75.5, 0.1)
  // Its interval of the lower limit, −114.3 to −45.1, uses √(3/n) for the standard error, near the later formula used here.
  near(r.ci.lower[1] - r.ci.lower[0], 114.3 - 45.1, 1)
  near(r.limits[0], r.bias - 1.96 * r.sd, 1e-9)
})

test('two methods become differences against means', () => {
  const c = blandAltman(pairs)
  assert.deepEqual(c.series[0].points[0], [503, -18])
  assert.deepEqual([c.options.xLabel, c.options.yLabel, c.publication.aspect, c.series[0].fit], ['Mean of the two (l/min)', 'Wright meter − Mini meter (l/min)', undefined, undefined])
  const svg = renderChartSvg(c)
  assert.deepEqual(texts(svg).filter((t) => /Bias|CI|Limits|SD/.test(t)), ['Bias −2.1', '95 % CI −22.0 to 17.8', 'Limits −78.1 to 73.9', 'SD 38.8, n = 17'])
  assert.equal(svg.match(/fill-opacity="0.13"/g).length, 3)
  near(blandAltman(pairs, 'percent').series[0].points[0][1], (100 * -18) / 503, 1e-9)
  assert.throws(() => blandAltman({ ...pairs, options: { ...pairs.options, yLabel: 'B (ng)' } }), /different units, l\/min and ng/)
  assert.throws(() => blandAltman({ ...pairs, series: [{ name: 'z', points: [[0, 0], [1, 1]] }] }, 'percent'), /means above zero, which "z"/)
  assert.throws(() => readFigure({ ...c, series: [{ ...c.series[0], points: [[1, 1], [2, 2]] }] }), /3 differences or more/)
  assert.throws(() => readFigure({ ...c, options: { ...c.options, xScale: 'log' } }), /linear axes/)
})

test('units are read from the end of a title', () => {
  for (const [title, name, unit] of [['BC (µg m^{-3})', 'BC', 'µg m^{-3}'], ['τ (633 nm) (–)', 'τ (633 nm)', '–'], ['Time, h', 'Time', 'h'], ['Depth / m', 'Depth', 'm'], ['Count', 'Count', ''], ['PM_{2.5} [ng (C)]', 'PM_{2.5}', 'ng (C)']]) assert.deepEqual(unitOf(title), { name, unit })
})

const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 30]
test('boxes summarise readings as numpy does', () => {
  // numpy.percentile(values, [25, 50, 75, 5, 95]) is 3.25, 5.5, 7.75, 1.45, 20.55.
  assert.deepEqual(summarizeBox(values), { min: 1, q1: 3.25, median: 5.5, q3: 7.75, max: 9, n: 10, mean: 7.5, outliers: [30] })
  assert.deepEqual([summarizeBox(values, 'range').max, summarizeBox(values, 'range').outliers], [30, undefined])
  const p = summarizeBox(values, 'p5-p95')
  near(p.min, 1.45, 1e-9)
  near(p.max, 20.55, 1e-9)
  assert.deepEqual(p.outliers, [1, 30])
  assert.equal(summarizeBox([]), null)
  assert.equal(summarizeBox([4]).n, 1)
})

const grouped = boxFigure([{ label: 'North', group: 'Winter', values }, { label: 'North', group: 'Summer', values: [2, 3, 4, 5] }, { label: 'South', group: 'Winter', values: [5, 6, 9] }], 'BC (µg m^{-3})')
test('groups stand side by side, each with its colour and its n', () => {
  const svg = renderChartSvg({ ...grouped, colors: ['#112233', '#445566'], labelTitle: 'Site' })
  const boxes = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="(#112233|#445566)" fill-opacity="0.45" stroke/g)].map((m) => ({ x: +m[1] + +m[3] / 2, y: +m[2], h: +m[4], fill: m[5] }))
  assert.deepEqual(boxes.map((b) => b.fill), ['#112233', '#445566', '#112233'])
  const [x, y, w, h] = frame(svg)
  near((boxes[0].x + boxes[1].x) / 2, x + w / 4)
  assert.ok(boxes[2].x < x + 0.75 * w)
  // The axis runs from 0 to 35, or as the ticks say.
  const top = Math.max(...texts(svg).filter((t) => /^\d+$/.test(t)).map(Number))
  assert.ok(texts(svg).some((t) => t.includes('n = 10')) && texts(svg).includes('Site') && texts(svg).includes('Winter'))
  assert.ok(top >= 30 && boxes[0].h > 0 && y > 0 && h > 0)
  // Outlier and means.
  assert.equal(svg.match(/<circle/g).length, 1)
  assert.equal(svg.match(/<polygon/g).length, 3)
  assert.match(boxCaption(grouped), /quartiles.*1\.5 interquartile.*circles.*diamonds.*n is/)
  assert.deepEqual(analysisRows(grouped)[1], ['North', 'Winter', 'BC (µg m^{-3})', 1, 3.25, 5.5, 7.75, 9, 10, 7.5, '30'])
  for (const extra of [{ scale: 'log' }, { publication: { orientation: 'horizontal' } }, { domain: [2, 12] }]) assert.doesNotMatch(renderChartSvg({ ...grouped, ...extra }), /NaN|Infinity/)
})

test('box settings are checked', () => {
  const [a, b] = grouped.boxes
  for (const [extra, message] of [
    [{ boxes: [a, { ...b, group: undefined }] }, /every box a group, or none/], [{ boxes: [a, a] }, /same label and group/], [{ whiskers: 'max' }, /whiskers are tukey/], [{ colors: ['red'] }, /#rrggbb/],
    [{ scale: 'log', boxes: [{ label: 'x', summary: { min: 0, q1: 1, median: 1, q3: 1, max: 1, n: 5 } }] }, /above zero in every box/], [{ boxes: [{ label: 'x', summary: { min: 0, q1: 1, median: 1, q3: 1, max: 1, n: 1, outliers: [3, 4] } }] }, /more outliers than readings/],
  ]) assert.throws(() => readFigure({ ...grouped, ...extra }), message)
  assert.deepEqual(readFigure(grouped), readFigure(readFigure(grouped)))
})

test('readings are pasted in rows', () => {
  const f = pasteBoxes('Site\tSeason\tBC\nA\tWet\t1\nA\tWet\t3\nA\tDry\tNA\nB\tDry\t2', 'x')
  assert.deepEqual(f.boxes.map((b) => [b.label, b.group, b.summary?.n]), [['A', 'Wet', 2], ['A', 'Dry', undefined], ['B', 'Dry', 1]])
  assert.throws(() => pasteBoxes('A\t1\nB\tx', ''), /Row 2 has no number/)
  assert.throws(() => pasteBoxes('A\t1\nB', ''), /Row 2/)
})

const inner = { kind: 'xy', version: 1, series: [{ name: 'S', points: [[1, 1], [2, 2]], color: '#aa0000' }], options: { view: 'scatter', width: 600, height: 400, legend: 'none', xMin: 0, xMax: 4, yMin: 0, yMax: 4 } }
const outer = (inset) => ({ ...pairs, publication: { preset: 'journal' }, options: { ...pairs.options, inset: { chart: inner, ...inset } } })
test('an inset stands in its corner, inside the plot', () => {
  const svg = renderChartSvg(outer({ corner: 'inside-top-left', width: 0.5, height: 0.3 }))
  const [x, y, w, h] = frame(svg)
  const [, dx, dy, body] = svg.match(/<g transform="translate\(([\d.]+) ([\d.]+)\)">(.*?)<\/g>/)
  assert.ok(+dx > x && +dx < x + 0.1 * w && +dy > y && +dy < y + 0.1 * h)
  const small = frame(body)
  assert.ok(small[2] < 0.5 * w && small[3] < 0.3 * h && small[0] > 0)
  assert.equal(body.match(/<circle/g).length, 2)
  assert.match(renderChartSvg(outer({})), /<g transform="translate/)
  for (const [inset, message] of [[{ width: 0.9 }, /width of an inset is 0.2 to 0.7/], [{ corner: 'middle' }, /stands in a corner/], [{ chart: { ...outer({}) } }, /no inset of its own/], [{ outline: true, chart: { ...inner, options: { ...inner.options, xMax: undefined } } }, /both limits/]]) assert.throws(() => readFigure(outer(inset)), message)
  assert.throws(() => renderChartSvg({ ...outer({ height: 0.2 }), publication: { preset: 'journal', widthMm: 40, heightMm: 30 } }), /inset cannot be drawn|leaves no room/)
  const lined = { ...outer({ outline: true }), options: { ...outer({}).options, xMin: 0, yMin: 0, inset: { chart: { ...inner, options: { ...inner.options, xMax: 300, yMax: 300 } }, outline: true } } }
  assert.match(renderChartSvg(lined), /<path d="M[\d. ]+(L[\d. ]+){4}"/)
})

test('the editor has the fields', () => {
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: outer({}), onApply() {} })) + renderToStaticMarkup(createElement(ChartEditor, { initial: grouped, onApply() {} }))
  for (const name of ['Differences in percent', 'Bias and limits of agreement', 'Share of the width', 'Chart in the inset', 'Box plot from readings', 'Colour of Winter', 'For the caption', 'Whiskers end at']) assert.ok(html.includes(name), name)
})
