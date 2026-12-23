import assert from 'node:assert/strict'
import { test } from 'node:test'
import { charts } from '../scripts/fixtures.mjs'
import { chartCsv, plainText, renderChartSvg } from '../dist/report.js'
import { runsOf } from '../dist/rich-text.js'
import { textWidth } from '../dist/report-text.js'

const chart = (options, extra = {}) => ({
  kind: 'xy', version: 1, series: [{ name: '*{R}^{2}', points: [[-2, 1], [2, 3]] }],
  options: { view: 'scatter', width: 900, height: 480, legend: 'bottom', xLabel: 'PM_{2.5} (µg m^{-3})', yLabel: 'site_a 2^3 p* {x}', ...options }, ...extra,
})

test('markup needs braces, nests and can be escaped', () => {
  assert.deepEqual(runsOf('PM_{2.5} m^{-3}'), [{ text: 'PM', shift: 0, italic: false }, { text: '2.5', shift: -1, italic: false }, { text: ' m', shift: 0, italic: false }, { text: '−3', shift: 1, italic: false }])
  assert.deepEqual(runsOf('*{τ_{a}}').map((r) => [r.text, r.shift, r.italic]), [['τ', 0, true], ['a', -1, true]])
  for (const same of ['site_a', '2^3', 'p*', 'a_{b', '{x}', '_ {']) assert.deepEqual(runsOf(same).map((r) => r.text).join(''), same)
  assert.equal(runsOf('\\_{x}').map((r) => r.text).join(''), '_{x}')
  assert.equal(plainText('PM_{2.5} (µg m^{-3}), *{R}^{2}, x_{2}'), 'PM2.5 (µg m⁻³), R², x₂')
})

test('every renderer sets the markup, escapes it and leaves it out of titles and tables', () => {
  const svg = renderChartSvg(chart())
  assert.match(svg, /PM<tspan dy="2.88" font-size="11.52">2.5<\/tspan><tspan dy="-2.88"> \(µg m<\/tspan><tspan dy="-5.76" font-size="11.52">−3<\/tspan>/)
  assert.match(svg, /<tspan font-style="italic">R<\/tspan>/)
  assert.ok(svg.includes('>site_a 2^3 p* {x}<'))
  assert.match(svg, /<title>site_a 2\^3 p\* \{x\} vs PM2\.5 \(µg m⁻³\)<\/title>/)
  assert.match(renderChartSvg(chart({ xLabel: '^{<b>}' })), />&lt;b&gt;<\/tspan>/)
  assert.match(chartCsv(chart()), /^Series,PM2\.5 \(µg m⁻³\),/)
  assert.match(chartCsv(chart({ xLabel: '*{=1+1}' })), /^Series,'=1\+1/)
  for (const publication of [undefined, { preset: 'journal' }]) {
    for (const c of Object.values(charts)) assert.match(renderChartSvg({ ...c, publication: publication && { ...publication, showTitle: true }, options: { ...c.options, title: 'CO_{2}' } }), /CO<tspan/)
    assert.match(renderChartSvg({ kind: 'distribution', version: 1, publication, series: [{ name: 'A', edges: [1, 10, 100], values: [1, 2] }], options: { view: 'bins', width: 900, height: 480, legend: 'right', yLabel: 'd*{N}' } }), /font-style="italic">N</)
  }
})

test('printed figures set the script characters from plain digits and measure them small', () => {
  const svg = renderChartSvg(chart({ xLabel: 'Mm⁻¹ at -5 °C, 1-2 km' }, { publication: { preset: 'journal' } }))
  assert.match(svg, /Mm<tspan[^>]*>−1<\/tspan><tspan[^>]*> at −5 °C, 1-2 km<\/tspan>/)
  const type = { size: 10, family: 'Arial' }
  assert.ok(textWidth('x^{2}', type) < textWidth('x2', type))
  assert.equal(textWidth('m⁻³', type), textWidth('m^{-3}', type))
})

test('outlined fonts draw each run and announce the whole label', () => {
  const calls = []
  const font = { measure: (v, s) => v.length * s, outline: (v, s, x) => (calls.push([v, s]), `M${x} 0h1`) }
  for (const publication of [undefined, { preset: 'journal', legend: 'top' }]) {
    const svg = renderChartSvg(chart({}, { publication }), font)
    assert.match(svg, /aria-label="PM2\.5 \(µg m⁻³\)"/)
    assert.match(svg, /skewX\(-12\)/)
    assert.doesNotMatch(svg, /<text/)
  }
  assert.ok(calls.some(([v, s]) => v === '2.5' && s === 16 * 0.72))
})
