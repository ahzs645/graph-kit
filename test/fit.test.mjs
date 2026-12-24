import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartSeriesFields } from '../dist/react/ChartEditor.js'
import { readChart, renderChartSvg, seriesFit } from '../dist/report.js'
import { fitText } from '../dist/report-fit.js'
import { regression } from '../dist/stats.js'

// Pearson (1901) with the weights of York (1966), a standard check for errors in both variables.
const x = [0, 0.9, 1.8, 2.6, 3.3, 4.4, 5.2, 6.1, 6.5, 7.4], y = [5.9, 5.4, 4.4, 4.6, 3.5, 3.7, 2.8, 2.8, 2.4, 1.5]
const sigma = (weights) => weights.map((w) => 1 / Math.sqrt(w))
const xErrors = sigma([1000, 1000, 500, 800, 200, 80, 60, 20, 1.8, 1]), yErrors = sigma([1, 1.8, 4, 8, 20, 20, 70, 70, 100, 500])
const points = x.map((v, i) => [v, y[i]])
const near = (a, b, by) => assert.ok(Math.abs(a - b) < by, a + ' is not ' + b)
const chart = (series, options) => ({
  kind: 'xy', version: 1, publication: { preset: 'journal' }, series: [{ name: 'S', points, ...series }],
  options: { view: 'scatter', width: 900, height: 700, legend: 'none', xLabel: 'A', yLabel: 'B', ...options },
})

test('each method gives its published line', () => {
  for (const [fit, slope, intercept] of [
    [{ method: 'ols' }, -0.53958, 5.76119], [{ method: 'deming' }, -0.54556, 5.78404], [{ method: 'york' }, -0.480533, 5.47991],
  ]) {
    const r = seriesFit({ points, xErrors, yErrors, fit })
    near(r.slope, slope, 1e-5)
    near(r.intercept, intercept, 1e-5)
    assert.equal(r.n, 10)
  }
  const line = seriesFit({ points: [[1, 2], [2, 4], [3, 7]], fit: { method: 'origin' } })
  near(line.slope, 31 / 14, 1e-12)
  near(line.r2, 1 - (69 - 31 ** 2 / 14) / 69, 1e-12)
  assert.equal(line.intercept, 0)
  assert.equal(line.ci, null)
  const ols = seriesFit({ points, fit: { method: 'ols' } })
  near(ols.rmse, regression(x, y).rmse, 1e-12)
})

test('lambda is the Y error variance over the X error variance', () => {
  const slope = (lambda) => seriesFit({ points, fit: { method: 'deming', lambda } }).slope
  near(slope(1e9), seriesFit({ points, fit: { method: 'ols' } }).slope, 1e-6)
  // With no error in Y the line is the regression of X on Y.
  near(slope(1e-9), 1 / regression(y, x).slope, 1e-6)
  // York with constant errors is Deming with the ratio of their variances.
  near(seriesFit({ points, xErrors: x.map(() => 0.1), yErrors: x.map(() => 0.2), fit: { method: 'york' } }).slope, slope(4), 1e-9)
})

test('intervals enclose the line and an origin fit passes through zero', () => {
  for (const method of ['ols', 'deming', 'york', 'origin']) {
    const r = seriesFit({ points, xErrors, yErrors, fit: { method } })
    assert.ok(r.ci.slope[0] <= r.slope && r.slope <= r.ci.slope[1], method)
    if (method === 'origin') assert.deepEqual(r.ci.intercept, [0, 0])
  }
})

test('the line, band and box are drawn, with the chosen statistics', () => {
  const text = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).join('\n').replaceAll('\u00a0', ' ')
  const svg = renderChartSvg(chart({ xErrors, yErrors, fit: { method: 'deming', lambda: 2.5, band: true } }))
  for (const part of ['Deming, λ = 2.5', 'y = −0.542x + 5.77', 'Slope 95 % CI −0.', 'Intercept 95 % CI 5.', 'R2 = 0.95', 'RMSE = 0.', 'n = 10']) assert.ok(text(svg).includes(part), part + '\n' + text(svg))
  assert.match(svg, /<polygon[^>]*fill-opacity="0.18"/)
  const some = text(renderChartSvg(chart({ fit: { method: 'ols', show: ['n'], box: 'inside-top-right' } })))
  assert.ok(some.includes('n = 10') && !some.includes('RMSE'))
  assert.ok(!text(renderChartSvg(chart({ fit: { method: 'ols', box: false } }))).includes('n = 10'))
  const two = chart({ fit: { method: 'ols' } })
  two.series.push({ name: 'Second', points: points.map(([a, b]) => [a, b + 3]), fit: { method: 'origin' } })
  assert.match(text(renderChartSvg(two)), /S\nOLS[^]*Second\nOLS through the origin/)
})

test('a fit that cannot be made says why', () => {
  const few = { points: points.slice(0, 7) }
  for (const [series, options, message] of [
    [{ fit: { method: 'york' } }, {}, /York fit needs an X and a Y error/], [{ xErrors, yErrors: yErrors.map((v) => [v, 2 * v]), fit: { method: 'york' } }, {}, /same on both sides/],
    [{ fit: { method: 'ols', lambda: 2 } }, {}, /variance ratio/], [{ fit: { method: 'deming', lambda: 0 } }, {}, /variance ratio/],
    [{ fit: { method: 'ols' } }, { view: 'line' }, /scatter plot/], [{ fit: { method: 'lad' } }, {}, /unknown fit method/],
    [{ ...few, fit: { method: 'ols', band: true } }, {}, /8 points or more/], [{ ...few, fit: { method: 'ols', show: ['ci'] } }, {}, /8 points or more/],
    [{ points: [[1, 1], [1, 2], [1, 3]], fit: { method: 'ols' } }, {}, /differ in X/],
  ]) assert.throws(() => renderChartSvg(chart(series, options)), message)
  assert.ok(!fitText({ method: 'ols' }, seriesFit({ ...few, fit: { method: 'ols' } })).some((t) => t.includes('CI')))
  const fit = { method: 'deming', lambda: 2, band: true, box: 'inside-top-left', show: ['equation', 'n'] }
  assert.deepEqual(readChart(chart({ fit })).series[0].fit, fit)
})

test('the editor offers the fit on a scatter plot', () => {
  const html = (c) => renderToStaticMarkup(createElement(ChartSeriesFields, { chart: c, onChange: () => {} }))
  const shown = html(chart({ fit: { method: 'deming' } }))
  for (const part of ['Fitted line', 'Y error variance ÷ X error variance', '95 % band', 'Open marker']) assert.ok(shown.includes(part), part)
  assert.ok(!html(chart({}, { view: 'line' })).includes('Fitted line'))
})
