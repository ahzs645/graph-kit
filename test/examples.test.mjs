import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { blankChart } from '../dist/editor.js'
import { chartExamples, hasExampleData } from '../dist/examples.js'
import { ChartEditor } from '../dist/react/ChartEditor.js'
import { checkFigure, panelGrid, readFigure, renderChartSvg } from '../dist/report.js'

test('every example draws, and has nothing to report but its made-up data', () => {
  assert.ok(chartExamples().length >= 12)
  for (const { id, figure } of chartExamples()) {
    assert.match(renderChartSvg(figure), /data-width-mm/, id)
    const problems = checkFigure(figure).filter((f) => f.level === 'problem')
    assert.deepEqual(problems.map((f) => f.rule), ['example'], id + JSON.stringify(problems))
    assert.ok(JSON.stringify(figure).length < 60_000, id)
    // Stored and read again, it is still known as an example.
    assert.ok(hasExampleData(readFigure(JSON.parse(JSON.stringify(figure)))), id)
  }
})

test('example data is found inside a grid, and own data is not taken for it', () => {
  const own = { kind: 'xy', version: 1, series: [{ name: 'A', points: [[1, 2], [3, 4]] }], options: { view: 'scatter', width: 900, height: 600, legend: 'none' } }
  assert.ok(!hasExampleData(own))
  assert.ok(hasExampleData(panelGrid([own, chartExamples()[0].figure])))
})

test('a new chart starts with the kinds', () => {
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: blankChart() }))
  for (const text of ['What kind of chart?', 'Compare two methods', 'Panels (a) and (b)']) assert.ok(html.includes(text), text)
  const started = renderToStaticMarkup(createElement(ChartEditor, { initial: chartExamples()[0].figure }))
  assert.ok(!started.includes('What kind of chart?') && started.includes('This chart shows made-up data'))
})

test('other charts of the document are offered as panels', () => {
  const [a, b] = chartExamples().map((e) => e.figure)
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: panelGrid([a, b]), charts: [{ name: 'Figure 3', figure: a }] }))
  assert.match(html, /Add another chart as a panel[\s\S]*Figure 3/)
})

test('widths and limits of a journal', () => {
  const { figure } = chartExamples().find((e) => e.id === 'curve')
  const at = (widthMm, options) => checkFigure({ ...figure, publication: { ...figure.publication, widthMm } }, options).filter((f) => f.rule === 'size')
  const widthsMm = [90, 190]
  assert.deepEqual(at(90, { widthsMm }), [])
  assert.match(at(100, { widthsMm })[0].message, /prints 100 mm wide, and the journal's columns are 90 and 190 mm/)
  assert.equal(at(100, { widthsMm })[0].level, 'advice')
  assert.equal(at(200, { widthsMm })[0].level, 'problem')
  assert.throws(() => checkFigure(figure, { widthsMm: [0] }), /widthsMm/)
  const html = renderToStaticMarkup(createElement(ChartEditor, { initial: figure, checkOptions: { minFontPt: 9 }, pngDpi: 1200 }))
  assert.ok(html.includes('below 9 pt') && html.includes('1200 dpi'))
})
