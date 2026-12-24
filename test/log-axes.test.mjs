import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartSeriesFields, ChartStyleFields } from '../dist/react/ChartEditor.js'
import { fitted, readChart, renderChartSvg, seriesFit } from '../dist/report.js'
import { fitText } from '../dist/report-fit.js'

const chart = (series, options = {}, publication = { preset: 'journal' }) => ({
  kind: 'xy', version: 1, publication, series: [{ name: 'S', points: [[1, 1], [10, 20], [1000, 300]], color: '#aa0000', ...series }],
  options: { view: 'scatter', width: 900, height: 600, legend: 'none', xLabel: 'A', yLabel: 'B', xScale: 'log', yScale: 'log', ...options },
})
const frame = (svg) => svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).slice(1).map(Number)
const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)
const plain = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replaceAll('\u00a0', ' '))
const lines = (svg) => [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((m) => m.slice(1).map(Number))

test('points sit at their logs, with ticks at decades and at 2 to 9 between them', () => {
  const svg = renderChartSvg(chart({}, { xMin: 1, xMax: 1000, yMin: 1, yMax: 1000 }))
  const [x, y, w, h] = frame(svg)
  const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => m.slice(1).map(Number))
  near(dots[1][0], x + w / 3)
  near(dots[1][1], y + h * (1 - Math.log10(20) / 3))
  assert.deepEqual(plain(svg).slice(0, 4), ['1', '10', '100', '1000'])
  const foot = lines(svg).filter(([a, b, c, d]) => a === c && near2(Math.max(b, d), y + h))
  // Four decades and three times eight minor ticks, the minor ones shorter.
  const long = foot.map(([, b, , d]) => Math.abs(b - d)), most = Math.max(...long)
  assert.equal(long.filter((v) => v > most - 0.02).length, 4)
  assert.equal(long.filter((v) => v < most - 0.02).length, 24)
  const at = foot.filter(([, b, , d]) => Math.abs(b - d) < most - 0.02).map(([a]) => (a - x) / w * 3)
  near(Math.min(...at), Math.log10(2), 0.01)
})
const near2 = (a, b) => Math.abs(a - b) < 0.03

test('short, long and tiny ranges get labels that read', () => {
  const labels = (range, more) => plain(renderChartSvg(chart({ points: range.map((v) => [v, v]) }, { xMin: range[0], xMax: range[1], yMin: range[0], yMax: range[1], ...more }))).filter((t) => /^[\d.,×−]+$/.test(t))
  assert.ok(labels([1, 10]).includes('2') && labels([1, 10]).includes('5'))
  assert.ok(labels([1, 100]).includes('20'))
  assert.ok(labels([1e-9, 1e6]).includes('10−8'))
  assert.ok(labels([20, 26]).length >= 4)
  assert.ok(new Set(labels([100, 101])).size >= 2)
})

test('zero and below is refused by name, or left out and counted', () => {
  const points = [[0, 3], [1, 10], [20, 0], [40, 80], [5, -1]]
  assert.throws(() => readChart(chart({ points })), /1 of 5 X values of "S" are zero or below, which a log axis cannot show/)
  const svg = renderChartSvg(chart({ points }, { nonPositive: 'omit' }))
  assert.ok(plain(svg).includes('A (1 at or below zero not shown)'))
  assert.ok(plain(svg).includes('B (2 at or below zero not shown)'))
  assert.equal(svg.match(/<circle/g).length, 2)
  assert.doesNotMatch(svg, /NaN|Infinity/)
  // A line does not bridge what is left out.
  const line = renderChartSvg(chart({ points: [[1, 1], [2, 2], [3, 0], [4, 4], [5, 5]] }, { view: 'line', nonPositive: 'omit' }))
  assert.equal(line.match(/<path[^>]*stroke="#aa0000"/g).length, 2)
  for (const [options, message] of [
    [{ xMin: 0 }, /limits, ticks, lines and ranges of a log X axis are above zero/], [{ yStep: 2 }, /no even interval/], [{ view: 'bar' }, /bars start at zero/],
    [{ annotations: [{ axis: 'y', value: 0, label: 'z' }] }, /above zero/], [{ xScale: 'sqrt' }, /linear, log or time/],
  ]) assert.throws(() => readChart(chart({}, options)), message)
})

test('an error bar that reaches zero runs to the edge without a cap', () => {
  const svg = renderChartSvg(chart({ points: [[10, 10], [100, 100]], yErrors: [20, 20] }, { yMin: 1, yMax: 1000 }))
  const [, y, , h] = frame(svg)
  const bar = svg.match(/<path d="M[\d.]+ ([\d.]+) L[\d.]+ ([\d.]+)" fill="none" stroke="#aa0000"/)
  near(Math.max(+bar[1], +bar[2]), y + h)
  // Three caps for two bars: the end that reached zero has none.
  assert.equal((svg.match(/<line[^>]*stroke="#aa0000"/g) ?? []).length, 3)
  assert.doesNotMatch(svg, /NaN|Infinity/)
})

// Computed with statistics.linear_regression and statistics.correlation of Python on math.log10 of the values.
const x = [0.5, 1, 2, 5, 10, 30, 80], y = [1.1, 1.9, 3.1, 7.5, 11, 30, 55]
const points = x.map((v, i) => [v, y[i]])
test('fits in each space give the independently computed line', () => {
  for (const [space, slope, intercept, r2, rmse] of [
    ['log-log', 0.7836447481936065, 0.2807388805886396, 0.9974837489313647, 0.028953362703780794],
    ['log-y', 0.017839930716290867, 0.5218592536665401, 0.6920993376135134, 0.3202781684595228],
    ['log-x', 22.783145804783032, -0.8742466996603735, 0.8190430002533212, 7.877778094940429],
  ]) {
    const r = seriesFit({ points: [...points, [0, 0]], fit: { method: 'ols', space } })
    near(r.slope, slope, 1e-10)
    near(r.intercept, intercept, 1e-10)
    near(r.r2, r2, 1e-10)
    near(r.rmse, rmse, 1e-10)
    assert.equal(r.n, 7)
    assert.equal(r.omitted, 1)
  }
  near(fitted(seriesFit({ points, fit: { method: 'ols', space: 'log-log' } }), 10), 1.9087053050739724 * 10 ** 0.7836447481936065, 1e-9)
})

test('the box says which space the line was fitted in, whatever else it shows', () => {
  const box = (fit, rest = points) => fitText(fit, seriesFit({ points: rest, fit })).map((t) => t.replaceAll('\u00a0', ' '))
  assert.deepEqual(box({ method: 'ols', space: 'log-log', show: ['equation', 'n'] }), ['OLS in log–log space', '*{y} = 1.91*{x}^{0.784}', '*{n} = 7'])
  assert.deepEqual(box({ method: 'ols', space: 'log-y', show: ['equation'] }), ['OLS in log–linear space, log of *{y}', 'log_{10} *{y} = 0.0178*{x} + 0.522'])
  assert.deepEqual(box({ method: 'ols', space: 'linear', show: ['n'] }), ['OLS in linear space', '*{n} = 7'])
  assert.match(box({ method: 'ols', space: 'log-log' }, [...points, [3, 5], [0, 1]]).join('\n'), /Exponent 95 % CI 0\..*\nFactor 95 % CI 1\..*\n.*of logs.*\n.*in log_\{10\}.*\n.*n\} = 8 \(1 at or below zero left out\)/)
  assert.throws(() => readChart(chart({ fit: { method: 'ols' } })), /say where the line of "S" is fitted/)
  assert.throws(() => readChart(chart({ fit: { method: 'origin', space: 'log-log' } })), /zero has no logarithm/)
  assert.throws(() => readChart(chart({ fit: { method: 'york', space: 'log-log' }, xErrors: [1, 1, 1], yErrors: [1, 1, 1] })), /York fit is in linear space/)
})

test('a straight line is a curve on log axes, and a power law is straight', () => {
  const many = (space) => renderChartSvg(chart({ points, fit: { method: 'ols', space, box: false } })).match(/<path d="([^"]+)"[^>]*stroke="#aa0000"/)[1].match(/[ML][\d.]+ [\d.]+/g).map((p) => p.slice(1).split(' ').map(Number))
  const bow = (p) => { const [a, b] = [p[0], p.at(-1)]; return Math.max(...p.map(([u, v]) => Math.abs(v - (a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]))))) }
  assert.ok(bow(many('log-log')) < 0.05)
  assert.ok(bow(many('linear')) > 3)
})

test('the editor sets scales and spaces', () => {
  const html = renderToStaticMarkup(createElement(ChartStyleFields, { chart: chart({}), onChange() {} })) +
    renderToStaticMarkup(createElement(ChartSeriesFields, { chart: chart({ fit: { method: 'ols', space: 'log-log' } }), onChange() {} }))
  for (const name of ['X scale', 'Leave out values at or below zero', 'Fitted in', 'Log–log space']) assert.ok(html.includes(name), name)
  assert.doesNotMatch(html, /Y interval/)
})
