/** The chart editor keeps every setting, names every control and leaves the artwork alone. */
import { textStyleStore } from '../dist/chart-style.js'
import { changeOptions } from '../dist/react/editor/types.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { blankChart, openFigure } from '../dist/editor.js'
import { chartExamples } from '../dist/examples.js'
import { styles } from '../dist/react/editor/styles.js'
import { fixOf } from '../dist/react/editor/fixes.js'
import { AnalysisFields, ChartEditor, ChartSeriesFields, ChartStyleFields, ChartTable, FigureFields, OpenChart, PublicationFields } from '../dist/react/ChartEditor.js'
import { printPages } from '../dist/print.js'
import { svgToPdf } from '../dist/report-export.js'
import { checkFigure, panelGrid, renderChartSvg } from '../dist/report.js'
import { old } from '../scripts/snapshot-specs.mjs'

const examples = Object.fromEntries(chartExamples().map((e) => ['example ' + e.id, e.figure]))
const joined = panelGrid([old.scatter, examples['example boxes'], examples['example inset']], { publication: { preset: 'journal' } })
const charts = { ...old, ...examples, joined }
const other = [{ name: 'Other', figure: examples['example scatter'] }]
const editor = (initial, more) => renderToStaticMarkup(createElement(ChartEditor, { initial, charts: other, onApply() {}, applyLabel: 'Save figure', ...more }))
const plain = (html) => html.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&').replaceAll('&#x27;', "'").replaceAll('&gt;', '>').trim()

/** Every control with its name. */
function controls(html) {
  const labels = new Map([...html.matchAll(/<label for="([^"]+)"[^>]*>([\s\S]*?)<\/label>/g)].map((m) => [m[1], plain(m[2])]))
  const own = (tag) => tag.match(/aria-label="([^"]*)"/)?.[1]
  return [
    ...[...html.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)].map(([tag]) => own(tag) ?? labels.get(tag.match(/ id="([^"]+)"/)?.[1]) ?? ''),
    ...[...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/g)].map((m) => own(m[1]) ?? plain(m[2])),
  ]
}

const each = (list, make) => list.flatMap((v, i) => make([v, ...list.filter((_, j) => j !== i)]))
/** One series and one panel is edited at a time, so each has its turn as the first. */
const turns = (chart) => chart.kind === 'xy' ? each(chart.series, (series) => [{ ...chart, series }])
  : chart.kind === 'grid' ? each(chart.panels, ([first, ...rest]) => turns(first.figure).map((figure) => ({ ...chart, panels: [{ ...first, figure }, ...rest] }))) : [chart]

const settings = JSON.parse(readFileSync(new URL('./editor-settings.json', import.meta.url), 'utf8'))
test('no setting of the editor before its parts is missing', () => {
  assert.ok(Object.keys(settings).length > 25)
  for (const [id, names] of Object.entries(settings)) {
    const now = new Set(turns(charts[id]).flatMap((turn) => controls(editor(turn))))
    assert.deepEqual(names.filter((name) => !now.has(name)), [], id)
  }
})

test('no coloured bar runs down the left edge of a row or a note', () => {
  assert.doesNotMatch(styles, /border-left:|inset \d+px 0/)
})

test('nothing folds out, and every control and part has a name', () => {
  for (const [id, chart] of Object.entries({ ...charts, blank: blankChart() })) {
    const html = editor(chart, { checkOptions: { minFontPt: 9 } })
    assert.doesNotMatch(html, /<details|<summary/, id)
    assert.deepEqual(controls(html).filter((name) => !name), [], id)
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, id + ' repeats an id')
    for (const [, at] of html.matchAll(/ (?:for|aria-controls|aria-labelledby)="([^"]+)"/g)) assert.ok(ids.includes(at), `${id} refers to ${at}`)
    if (id !== 'blank') assert.equal(html.match(/<div role="tabpanel"[^>]*>/g).filter((tag) => !tag.includes('hidden')).length, 1, id)
  }
})

test('one main action, and the figure check beside the drawing', () => {
  const html = editor(old.scatter)
  assert.equal(html.match(/class="gk-main"/g).length, 1)
  assert.match(html, /class="gk-main">Save figure</)
  const count = html.match(/Figure check: ([^<]+)</)
  assert.ok(html.indexOf('<img') < count.index && count.index < html.indexOf('role="tablist"'))
  assert.match(count[1], /\d to consider/)
  assert.doesNotMatch(renderToStaticMarkup(createElement(ChartEditor, { initial: old.scatter })), /class="gk-main"/)
})

test('a finding leads to a setting that is there', () => {
  const { series: [first, second], ...rest } = old.scatter
  const bad = { ...rest, series: [{ ...first, points: [...first.points, [99, 9]] }, { ...second, color: '#2a78d6', marker: undefined }], options: { ...rest.options, title: undefined, xLabel: 'Depth', yLabel: undefined, xMax: 9, legend: 'none' }, publication: { preset: 'journal', widthMm: 100, fontSizePt: 5, lineWidthPt: 0.5 } }
  const boxes = { ...old.box, domain: [3, 9], publication: { preset: 'journal' } }
  const seen = new Set()
  for (const figure of [bad, boxes, old.panels, { ...bad, options: { ...bad.options, xLabel: 'A (m)', yLabel: 'B (m)' } }, panelGrid([bad, boxes]), examples['example grid']]) {
    const html = editor(figure)
    for (const finding of checkFigure(figure, { minFontPt: 7, minLinePt: 1, widthsMm: [90, 190] })) {
      const fix = fixOf(finding, figure)
      if (!fix) continue
      seen.add(finding.rule)
      // The tabs of a panel are in the page once it is chosen.
      const own = /^panel(\d+)$/.exec(fix.jump.scope), page = own ? renderToStaticMarkup(createElement(FigureFields, { figure: figure.panels[own[1]].figure, change() {}, page: {} })) : html
      if (fix.jump.setting) assert.ok(page.includes(`data-setting="${fix.jump.setting}"`), `${finding.rule} has no ${fix.jump.setting}`)
      assert.ok(new RegExp(`role="tab" id="[^"]*-tab-${fix.jump.part}"`).test(page), `${finding.rule} has no part ${fix.jump.part}`)
    }
  }
  for (const rule of ['example', 'text-size', 'line-width', 'outside', 'axis-title', 'unit', 'legend', 'size', 'whiskers', 'unequal-axes']) assert.ok(seen.has(rule), rule)
})

test('the fields still stand alone in a host', () => {
  const change = () => {}
  const alone = (component, props) => renderToStaticMarkup(createElement(component, props))
  for (const html of [
    alone(ChartStyleFields, { chart: old.scatter, onChange: change }), alone(ChartSeriesFields, { chart: old.scatter, onChange: change }), alone(PublicationFields, { chart: old.scatter, onChange: change }),
    alone(PublicationFields, { chart: old.scatter, onChange: change, page: {} }), alone(FigureFields, { figure: old.scatter, change, open: true }), alone(ChartTable, { chart: joined }), alone(OpenChart, { onChange: change, title: 'Open' }),
    ...[old.panels, old.box, old.matrix, old.radar, old.histogram, old.bins, joined].map((figure) => alone(AnalysisFields, { figure, change })),
  ]) {
    assert.equal(html.match(/<style>/g).length, 1)
    assert.equal(html.match(/class="gk-editor/g).length, 1)
    assert.deepEqual(controls(html).filter((name) => !name), [])
  }
})

test('the artwork, the PDF and the saved file of every example and grid are the same to the byte', async () => {
  const known = JSON.parse(readFileSync(new URL('./editor-artwork.json', import.meta.url), 'utf8'))
  const digest = (...parts) => { const hash = createHash('sha256'); for (const part of parts) hash.update(part); return hash.digest('hex').slice(0, 24) }
  const now = {}
  for (const [id, chart] of Object.entries(charts)) {
    const figure = openFigure(JSON.stringify(chart))
    let pdf
    try { pdf = await svgToPdf(printPages(figure).map((p) => p.svg)) } catch (error) { pdf = String(error) }
    now[id] = [digest(renderChartSvg(figure)), digest(pdf), digest(JSON.stringify({ renderer: 'graph-kit', source: figure }, null, 2))]
  }
  assert.deepEqual(now, known)
})

test('the style part offers styles with and without a store, and the new settings have a place', () => {
  const store = textStyleStore({ getItem: () => null, setItem() {} })
  const names = (figure, more) => controls(editor(figure, more))
  const without = names(old.scatter), kept = names(old.scatter, { styleStore: store })
  for (const name of ['Ready-made and saved styles', 'Use its colours too', 'Apply style', 'Save style as a file', 'Open a chart style file']) assert.ok(without.includes(name) && kept.includes(name), name)
  for (const name of ['Name of the new style', 'Save style', 'Add a name', 'Take from this chart']) assert.ok(!without.includes(name) && kept.includes(name), name)
  for (const name of ['Reverse the X axis', 'Reverse the Y axis', 'One panel for each', 'Print n for each series']) assert.ok(without.includes(name), name)
  const bars = Object.values(charts).find((c) => c.kind === 'xy' && c.options.view === 'bar')
  assert.ok(names(bars).includes('Hatching'))
  assert.ok(names(old.matrix).includes('Scale for correlations') && names(old.matrix).includes('Print the number in each cell'))
  assert.ok(names(old.box).includes('Print n beside each label'))
  // Panels and insets take their style from the whole figure.
  assert.equal(names(joined).filter((name) => name === 'Ready-made and saved styles').length, 1)
})

test('a change of view leaves no setting behind that the new one refuses', () => {
  const bars = { kind: 'xy', version: 1, series: [{ name: 'A', points: [[0, 1], [1, 2]], hatch: 'grid' }], options: { view: 'bar', width: 760, height: 460, legend: 'none' } }
  let now
  changeOptions({ chart: bars, onChange: (v) => { now = v } }, { view: 'scatter' })
  assert.equal(now.series[0].hatch, undefined)
  changeOptions({ chart: { ...now, options: { ...now.options, showN: true } }, onChange: (v) => { now = v } }, { view: 'bar' })
  assert.equal(now.options.showN, undefined)
  assert.match(renderChartSvg(now), /^<svg/)
})
