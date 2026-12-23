import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartEditor } from '../dist/react/ChartEditor.js'
import { colourDistances, lab } from '../dist/report-check.js'
import { checkFigure, panelGrid } from '../dist/report.js'

const chart = (series, options = {}, publication = {}) => ({
  kind: 'xy', version: 1, publication: { preset: 'journal', ...publication }, series: series.map((s, i) => ({ name: 'S' + i, points: [[1, 2], [4, 5], [6, 4], [9, 8]], ...s })),
  options: { view: 'scatter', width: 900, height: 600, legend: 'right', xLabel: 'Depth (m)', yLabel: 'BC (µg m^{-3})', ...options },
})
const rules = (figure, options) => checkFigure(figure, options).map((f) => f.rule)
const has = (figure, rule, pattern, options) => {
  const found = checkFigure(figure, options).filter((f) => f.rule === rule)
  assert.ok(found.length, rule + ' in ' + JSON.stringify(checkFigure(figure, options)))
  if (pattern) assert.match(found.map((f) => f.message).join('\n'), pattern)
}

test('a sound figure has no findings', () => {
  assert.deepEqual(checkFigure(chart([{}])), [])
  assert.deepEqual(checkFigure(chart([{ color: '#0072b2' }, { color: '#d55e00', marker: 'square' }])), [])
})

test('small text and thin lines are measured at the printed size', () => {
  has(chart([{}], {}, { fontSizePt: 5 }), 'text-size', /below 6 pt, the smallest at 5 pt/)
  assert.deepEqual(rules(chart([{}], {}, { fontSizePt: 5 }), { minFontPt: 5 }), [])
  has(chart([{ draw: 'line', lineWidthPt: 0.25 }]), 'line-width', /0\.25 pt, below 0\.5 pt/)
  assert.throws(() => checkFigure(chart([{}]), { minFontPt: 0 }), /minFontPt is above 0/)
  // Without a printed size there is nothing to measure against, and it says so.
  const screen = chart([{}])
  delete screen.publication
  assert.deepEqual(rules(screen), ['size'])
})

test('squeezed, overlapping and cut texts are named', () => {
  has(chart([{}], { xLabel: 'Unbreakable'.repeat(9) + ' (m)' }), 'text-squeezed', /squeezed to fit, to \d+ %/)
  has(chart([{ points: [[1, 1], [1.02, 1.02], [9, 9]], labels: [{ point: 0, text: 'First', side: 'right' }, { point: 1, text: 'Second', side: 'right' }] }]), 'overlap', /“First” and “Second”/)
  has(chart([{ points: [[0, 1], [10, 9]], labels: [{ point: 1, text: 'A long name by the edge', side: 'right' }] }], { xMin: 0, xMax: 10 }), 'cut', /“A long name by the edge” reaches past/)
})

test('axes without a title or a unit, and equal quantities on unequal axes', () => {
  has(chart([{}], { yLabel: undefined }), 'axis-title', /The Y axis has no title/)
  has(chart([{}], { yLabel: 'BC' }), 'unit', /“BC” names no unit/)
  for (const yLabel of ['Share (%)', 'Number of filters', 'Ratio', 'Height, km', 'τ (–)']) assert.deepEqual(rules(chart([{}], { yLabel })), [], yLabel)
  const same = { xLabel: 'EC (µg m^{-3})', yLabel: 'BC (µg m^{-3})' }
  has(chart([{}], same), 'unequal-axes', /both in µg m⁻³, but the same distance is [\d.]+ times as long on X/)
  assert.deepEqual(rules(chart([{}], same, { aspect: { mode: 'equal' } })), [])
  assert.deepEqual(rules(chart([{ agreement: {} }], same)).filter((r) => r === 'unequal-axes'), [])
})

test('points and error bars outside the axes are counted', () => {
  has(chart([{}], { xMax: 5 }), 'outside', /2 of 4 points of “S0”/)
  has(chart([{ yErrors: [1, 1, 1, 5] }], { yMax: 10 }), 'error-bars', /1 error bar of “S0” ends outside/)
  assert.deepEqual(rules(chart([{ yErrors: [1, null, 1, 1] }], { yMin: 0, yMax: 10 })), [])
  has(chart([{ points: Array.from({ length: 1600 }, (_, i) => [i % 40, i % 37]) }]), 'crowded', /1600 points/)
})

test('L*a*b* and the simulated sights agree with published values', () => {
  // sRGB red is L* 53.24, a* 80.09, b* 67.20, and white has no colour to any sight.
  lab([1, 0, 0]).forEach((v, i) => assert.ok(Math.abs(v - [53.24, 80.09, 67.2][i]) < 0.02, String(v)))
  for (const { distance } of colourDistances('#ffffff', '#ffffff').blind) assert.equal(distance, 0)
  const { usual, blind } = colourDistances('#d62728', '#2ca02c')
  assert.ok(usual > 100 && blind[1].distance < 12 && blind[2].distance > 50)
})

test('colours are compared only where nothing else tells series apart', () => {
  const red = { color: '#d62728' }, green = { color: '#2ca02c' }
  has(chart([red, green]), 'colour-blind', /“S0” and “S1” look alike to green-blind/)
  assert.ok(!rules(chart([red, { ...green, marker: 'triangle' }])).includes('colour-blind'))
  assert.ok(!rules(chart([{ ...red, draw: 'line' }, { ...green, draw: 'line', dash: '4 3' }])).includes('colour-blind'))
  has(chart([{ color: '#d55e00' }, { color: '#009e73' }]), 'grey')
  has(chart([red, red]), 'colour-blind', /Nothing tells “S0” and “S1” apart/)
  has(chart([{ color: '#ffff66' }]), 'faint')
  has(chart([red, { ...green, marker: 'square' }], { legend: 'none' }), 'legend', /2 series and no legend/)
})

test('findings of a grid name their panel, and a shared legend is checked across panels', () => {
  const a = chart([{ name: 'Site', color: '#0072b2' }]), b = chart([{ name: 'Site', color: '#d55e00' }], { yLabel: 'BC' })
  const found = checkFigure(panelGrid([a, b], { columns: 2, legend: 'bottom', publication: { preset: 'journal', panelLabel: '(a)' } }))
  assert.ok(found.some((f) => f.rule === 'unit' && f.panel === '(b)'))
  assert.ok(found.some((f) => f.rule === 'legend' && /“Site” looks different/.test(f.message)))
  // Problems come first.
  assert.deepEqual([...found].sort((x, y) => (x.level === 'advice') - (y.level === 'advice')), found)
})

test('boxes with few readings or unexplained whiskers', () => {
  const box = { kind: 'box', version: 1, options: { title: '' }, unit: 'BC (ng)', boxes: [{ label: 'A', summary: { min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 3 } }], publication: { preset: 'journal' } }
  assert.deepEqual(rules(box), ['few-readings', 'whiskers'])
  assert.deepEqual(rules({ ...box, whiskers: 'range', domain: [2, 9] }), ['outside', 'few-readings'])
})

test('the editor shows the list', () => {
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: chart([{}], { yLabel: undefined, xLabel: 'Depth' }), onApply() {} }))
  for (const text of ['1 problem, 1 to consider', 'The Y axis has no title', 'Smallest text (pt)']) assert.ok(html.includes(text), text)
})
