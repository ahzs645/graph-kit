import assert from 'node:assert/strict'
import { test } from 'node:test'
import { svgToPdf } from '../dist/report-export.js'
import { hatchPath } from '../dist/print-hatch.js'
import { chartCsv, checkFigure, hatches, paletteColor, pasteCounts, pasteGroups, profileCursor, readFigure, renderChartSvg, splitChart, splitNames, textOn } from '../dist/report.js'

const journal = { preset: 'journal', widthMm: 120 }
const xy = (series, options = {}, publication = journal) => ({
  kind: 'xy', version: 1, series, publication, options: { view: 'line', width: 760, height: 460, legend: 'none', xLabel: 'Wavenumber (cm^{−1})', yLabel: 'Absorbance (–)', ...options },
})
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ')
const texts = (svg) => [...svg.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].map(([, at, t]) => ({ x: Number(/translate\(([-\d.]+)/.exec(at)?.[1]), y: Number(/translate\([-\d.]+ ([-\d.]+)/.exec(at)?.[1]), text: plain(t), fill: /fill="([^"]+)"/.exec(at)?.[1] }))
const at = (svg, text) => texts(svg).find((t) => t.text === text)
const frame = (svg) => /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/.exec(svg).slice(1).map(Number)

const spectrum = xy([{ name: 'S', points: [[1500, 0.1], [2900, 0.5], [4000, 0.2]] }], { xMin: 1500, xMax: 4000 })
const turned = { ...spectrum, options: { ...spectrum.options, xReverse: true } }

test('a reversed X axis mirrors ticks, lines, bands and notes', () => {
  const extra = { shades: [{ axis: 'x', from: 2800, to: 3000 }], annotations: [{ axis: 'x', value: 1720, label: 'C=O' }] }
  const [there, back] = [spectrum, turned].map((f) => renderChartSvg({ ...f, options: { ...f.options, ...extra } }))
  const [x, , w] = frame(back)
  assert.ok(at(back, '4000').x < at(back, '2000').x)
  // Each tick, band and line stands where its mirror image was.
  assert.ok(Math.abs(at(back, '3000').x - x - (x + w - at(there, '3000').x)) < 0.05)
  const band = (svg) => /<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*fill-opacity="0.25"/.exec(svg).slice(1).map(Number)
  const [a, aw] = band(there), [b, bw] = band(back)
  assert.ok(Math.abs(aw - bw) < 0.05 && Math.abs(b + bw - x - (x + w - a)) < 0.1)
  assert.deepEqual([turned.options.xMin, readFigure(turned).options.xReverse], [1500, true])
  assert.throws(() => readFigure({ ...turned, options: { ...turned.options, xReverse: 'yes' } }), /true or false/)
})

test('both axes reverse on linear, log and date scales, in screen style too', () => {
  const log = xy([{ name: 'S', points: [[1, 900], [100, 5]], yErrors: [100, 1] }], { view: 'scatter', xScale: 'log', yScale: 'log', xReverse: true, yReverse: true })
  const svg = renderChartSvg(log)
  const [along, up] = [(v) => texts(svg).find((t) => t.text === v && t.y > frame(svg)[1] + frame(svg)[3]), (v) => texts(svg).find((t) => t.text === v && t.x < frame(svg)[0])]
  assert.ok(along('100').x < along('1').x && up('1000').y > up('10').y)
  const days = [Date.UTC(2024, 0, 1), Date.UTC(2024, 5, 1), Date.UTC(2024, 10, 1)]
  const dates = renderChartSvg(xy([{ name: 'S', points: days.map((d, i) => [d, i]) }], { xScale: 'time', xReverse: true }))
  const months = texts(dates).filter((t) => /^(Mar|Jul|Sep)/.test(t.text))
  assert.ok(months.length > 1 && months[0].x > months[months.length - 1].x)
  assert.match(renderChartSvg({ ...turned, publication: undefined }), /4000/)
  for (const f of [log, turned]) assert.deepEqual(checkFigure(f).filter((v) => v.level === 'problem'), [])
})

test('bars on a reversed axis hang from zero, with their numbers past the end', () => {
  const bars = (more) => renderChartSvg(xy([{ name: 'S', points: [[0, 3], [1, -2]] }], { view: 'bar', categories: ['a', 'b'], dataLabels: true, yLabel: 'Depth (m)', xLabel: '', ...more }))
  const down = bars({ yReverse: true })
  const tops = [...down.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" fill="#/g)].map((m) => [Number(m[1]), Number(m[1]) + Number(m[2])])
  const three = texts(down).find((t) => t.text === '3' && t.x > frame(down)[0])
  assert.ok(three.y > Math.max(...tops.flat()), 'the 3 stands under its bar')
  const left = bars({ yReverse: true, horizontal: true }), [far, two] = ['3', '−2'].map((v) => texts(left).find((t) => t.text === v && t.y < frame(left)[1] + frame(left)[3]))
  assert.ok(far.x < two.x, 'higher values stand further left')
})

test('the cursor of a profile follows a reversed axis', () => {
  const plot = { left: 0, right: 100, top: 0, bottom: 10, domain: [0, 10] }
  const c = profileCursor([0, 4, 10], { ...plot, reverse: true })
  assert.deepEqual([c.position(10), c.at(0), c.at(100), c.move(1, 'ArrowRight')], [0, 2, 0, 0])
  assert.equal(profileCursor([0, 4, 10], plot).position(10), 100)
})

const many = (n, columns, more = {}) => ({
  kind: 'grid', version: 1, options: { title: '' }, columns, shareX: 'all', shareY: 'all', axisTitles: 'outer', publication: { preset: 'journal', widthMm: 180, fontSizePt: 7, panelLabel: '(a)' }, ...more,
  panels: Array.from({ length: n }, (_v, k) => { const { publication: _p, ...figure } = xy([{ name: 'S', points: [[0, k], [12, k + 1], [24, k]] }]); return { figure } }),
})
test('48 panels stand 12 across, with one title, one range and letters past z', () => {
  const svg = renderChartSvg(many(48, 12)), all = texts(svg)
  assert.equal([...svg.matchAll(/<rect [^>]*fill="none"/g)].length, 48)
  assert.equal(all.filter((t) => t.text.startsWith('Wavenumber')).length, 1)
  assert.equal(all.filter((t) => t.text.startsWith('Absorbance')).length, 1)
  assert.deepEqual(['(z)', '(aa)', '(av)'].map((t) => !!at(svg, t)), [true, true, true])
  // Numbers along the foot do not run into each other.
  const low = Math.max(...all.filter((t) => /^\d+$/.test(t.text)).map((t) => t.y)), foot = all.filter((t) => t.y === low).sort((a, b) => a.x - b.x)
  assert.ok(foot.length >= 12)
  foot.slice(1).forEach((t, i) => assert.ok(t.x - foot[i].x > 5, foot[i].text + ' and ' + t.text))
  assert.throws(() => readFigure(many(49, 12)), /1 to 48 panels/)
  assert.throws(() => readFigure(many(12, 13)), /1 to 12 columns/)
  assert.throws(() => readFigure(many(12, 12, { shareX: 'some' })), /invalid shareX/)
})

const dates = Array.from({ length: 24 }, (_, i) => `2023-${String((i * 5) % 12 + 1).padStart(2, '0')}-10`)
const pairs = xy([{ name: 'A', points: dates.map((_, i) => [i, i * 1.1]), groups: dates }], { view: 'scatter', xLabel: 'One (µg)', yLabel: 'Two (µg)', split: { by: 'month', showN: true } }, { ...journal, widthMm: 180 })
test('a chart splits by month into 12 panels, in calendar order, with n', () => {
  const { grid } = splitChart(readFigure(pairs))
  assert.equal(grid.panels.length, 12)
  assert.deepEqual(grid.panels.slice(0, 3).map((p) => p.title.replace(/\u00a0/g, ' ')), ['Jan (n = 2)', 'Feb (n = 2)', 'Mar (n = 2)'])
  assert.equal(grid.panels.flatMap((p) => p.figure.series).flatMap((s) => s.points).length, 24)
  const svg = renderChartSvg(pairs)
  assert.ok(at(svg, 'Dec (n = 2)'))
  assert.equal(svg, renderChartSvg(readFigure(JSON.parse(JSON.stringify(pairs)))), 'survives saving')
  assert.deepEqual(readFigure(grid).kind, 'grid')
})

test('panels stand in the order asked for, and points without a group are not lost', () => {
  const s = { name: 'A', points: [[1, 1], [2, 2], [3, 3], [4, 4]], groups: ['Rural', 'Urban', null, 'Coast'] }
  const names = (split) => splitNames(readFigure(xy([s], { view: 'scatter', split: { by: 'value', ...split } })))
  assert.deepEqual(names({}), ['Rural', 'Urban', 'Coast', 'No group'])
  assert.deepEqual(names({ order: ['Coast', 'Urban'] }), ['Coast', 'Urban', 'Rural', 'No group'])
  const gone = splitChart(readFigure(xy([s], { view: 'scatter', split: { by: 'value', order: ['Airport'] } })))
  assert.match(gone.notes[0], /No data for “Airport”/)
  const seasons = xy([{ name: 'A', points: dates.map((_, i) => [i, i]), groups: dates }], { view: 'scatter', split: { by: 'season', seasons: [{ name: 'Dry', months: [10, 11, 12, 1, 2] }, { name: 'Wet', months: [3, 4, 5, 6, 7, 8, 9] }] } })
  assert.deepEqual(splitNames(readFigure(seasons)), ['Dry', 'Wet'])
})

test('a time series splits by its own dates, and no line runs from one year to the next', () => {
  const day = 86400000, from = Date.UTC(2022, 0, 1)
  const daily = xy([{ name: 'A', points: Array.from({ length: 730 }, (_, i) => [from + i * day, i % 9]) }], { xScale: 'time', split: { by: 'month' } })
  const { grid } = splitChart(readFigure(daily))
  assert.equal(grid.panels.length, 12)
  assert.ok(grid.panels[0].figure.options.maxGap < 40 * day)
  const other = xy([{ name: 'A', points: [[1, 2]] }], { split: { by: 'month' } })
  assert.throws(() => splitChart(readFigure(other)), /needs dates/)
})

test('too few points for a fitted line leave a note, not an error', () => {
  const few = { ...pairs, series: [{ ...pairs.series[0], fit: { method: 'ols' } }] }
  assert.match(renderChartSvg(few), /^<svg/)
  assert.ok(checkFigure(few).some((v) => /too few for a fitted line/.test(v.message)))
})

test('a damaged split is refused with its reason', () => {
  const bad = (split, more = {}) => () => renderChartSvg({ ...pairs, options: { ...pairs.options, split, ...more } })
  assert.throws(bad({ by: 'moon' }), /split by value, month/)
  assert.throws(bad({ by: 'month', panels: 3 }), /unknown setting of a split "panels"/)
  assert.throws(bad({ by: 'month', order: ['Jan', 'Jan'] }), /names each once/)
  assert.throws(bad({ by: 'season', seasons: [{ name: 'A', months: [1] }, { name: 'B', months: [1] }] }), /one season/)
  assert.throws(() => readFigure({ ...pairs, series: [{ ...pairs.series[0], groups: ['Jan'] }] }), /one entry for each point/)
  const words = { ...pairs, series: [{ ...pairs.series[0], groups: dates.map(() => 'soon') }] }
  assert.throws(() => renderChartSvg(words), /cannot read the date "soon"/)
  assert.throws(() => readFigure({ kind: 'grid', version: 1, options: { title: '' }, columns: 1, panels: [{ figure: pairs }] }), /not a split one/)
  const lots = xy([{ name: 'A', points: Array.from({ length: 60 }, (_, i) => [i, i]), groups: Array.from({ length: 60 }, (_, i) => 'g' + i) }], { view: 'scatter', split: { by: 'value' } })
  assert.throws(() => renderChartSvg(lots), /60 panels, and a figure holds up to 48/)
})

const r = [[1, -0.8, 0.1], [-0.8, 1, null], [0.1, null, 1]]
const matrix = { kind: 'matrix', version: 1, options: { title: '' }, unit: 'Pearson *{r}', rows: ['A', 'B', 'C'], columns: ['A', 'B', 'C'], cells: r, publication: journal, colorScale: { palette: 'rdbu', center: 0, min: -1, max: 1 }, decimals: 2 }
test('a two-sided scale is centred, and numbers in cells read against their colour', () => {
  const svg = renderChartSvg(matrix)
  const cells = [...svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="[\d.]+" height="[\d.]+" fill="(#[0-9a-f]{6})"\/>/g)].map((m) => m[1])
  assert.equal(cells[0], paletteColor('rdbu', 1))
  for (const [text, share] of [['1.00', 1], ['−0.80', 0.1], ['0.10', 0.55]]) assert.equal(at(svg, text).fill, textOn(paletteColor('rdbu', share)), text)
  assert.ok(texts(svg).some((t) => t.text === 'Pearson r'))
  const bare = renderChartSvg({ ...matrix, showValues: false })
  assert.ok(!at(bare, '1.00') && at(bare, '—'), 'a missing cell stays marked')
  const off = renderChartSvg({ ...matrix, colorScale: { palette: 'puor', center: 0.5 } })
  assert.notEqual(off, svg)
  assert.throws(() => readFigure({ ...matrix, colorScale: { palette: 'viridis', center: 0 } }), /a middle value needs/)
  assert.throws(() => readFigure({ ...matrix, decimals: 9 }), /0 to 6 decimals/)
})
test('text on any colour of any palette has a contrast of 4.5 or more', () => {
  const light = (hex) => [1, 3, 5].reduce((s, i, k) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return s + [0.2126, 0.7152, 0.0722][k] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) }, 0)
  for (const name of ['rdbu', 'puor', 'brbg', 'viridis', 'cividis', 'greys', 'blues'])
    for (let t = 0; t <= 1; t += 0.05) {
      const c = paletteColor(name, t), [a, b] = [light(c), light(textOn(c))].sort((m, n) => n - m)
      assert.ok((a + 0.05) / (b + 0.05) >= 4.5, name + ' ' + t)
    }
})

test('hatching stays inside its shape, concave ones too', () => {
  const u = [[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]]
  for (const hatch of hatches) {
    const ends = [...hatchPath(u, hatch, 3).matchAll(/M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)/g)].map((m) => m.slice(1).map(Number))
    assert.ok(ends.length > 5, hatch)
    for (const [a, b, c, d] of ends) {
      const [x, y] = [(a + c) / 2, (b + d) / 2]
      assert.ok(x >= 0 && x <= 30 && y >= 0 && y <= 30 && !(x > 10.01 && x < 19.99 && y > 10.01), `${hatch} at ${x}, ${y}`)
    }
  }
  assert.equal(hatchPath([[0, 0], [0, 0], [0, 0]], 'grid', 3), '')
})

const hatched = [
  xy([{ name: 'A', points: [[0, 3], [1, 2]], hatch: 'cross', counts: [12, 7] }, { name: 'B', points: [[0, 1], [1, 4]] }], { view: 'bar', categories: ['Dry', 'Wet'], legend: 'bottom', showN: true }),
  xy([{ name: 'A', points: [[0, 3], [1, 2]], hatch: 'diagonal' }, { name: 'B', points: [[0, 1], [1, 4]] }], { stacked: true, legend: 'bottom' }),
  { kind: 'histogram', version: 1, options: { title: '' }, unit: 'µg', bins: [{ from: 0, to: 1, count: 4 }, { from: 1, to: 2, count: 6 }], below: 1, above: 0, missing: 0, hatch: 'grid', showN: true, publication: journal },
  { kind: 'box', version: 1, options: { title: '' }, unit: 'µg', boxes: [{ label: 'x', group: 'g', summary: { min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 9 } }], hatches: ['vertical'], publication: journal },
]
test('hatched bars, areas, bins and boxes are lines, with no pattern or clip, and export to PDF', async () => {
  for (const f of hatched) {
    const svg = renderChartSvg(f)
    assert.doesNotMatch(svg, /<pattern|clip-path|url\(|<defs| id=/)
    assert.match(svg, /<path d="M[-\d. ]+L[-\d. ]+M/)
    const pdf = await svgToPdf(svg)
    assert.equal(new TextDecoder('latin1').decode(pdf.slice(0, 5)), '%PDF-')
  }
  assert.throws(() => readFigure({ ...hatched[0], series: [{ ...hatched[0].series[0], hatch: 'dots' }] }), /hatching is diagonal/)
  assert.throws(() => readFigure(xy([{ name: 'A', points: [[0, 1]], hatch: 'grid' }])), /needs bars, stacked areas or a band/)
})

test('n stands with groups when asked for', () => {
  const said = (f) => texts(renderChartSvg(f)).map((t) => t.text).join('|')
  assert.match(said(hatched[0]), /Dry \(n = 12\)\|Wet \(n = 7\)/)
  assert.match(said(hatched[2]), /Count \(n = 11\)/)
  assert.match(said(hatched[3]), /n = 9/)
  assert.doesNotMatch(said({ ...hatched[3], showN: false }), /n = 9/)
  const points = [[1, 1], [2, 3], [3, 2]]
  assert.match(said(xy([{ name: 'A', points }, { name: 'B', points: points.slice(1) }], { view: 'scatter', legend: 'bottom', showN: true })), /A \(n = 3\).*B \(n = 2\)/)
  assert.match(said(xy([{ name: 'A', points }], { view: 'scatter', showN: true })), /n = 3/)
  assert.throws(() => readFigure({ ...hatched[0], series: [{ ...hatched[0].series[1] }] }), /needs counts/)
  assert.throws(() => readFigure({ ...hatched[0], series: [{ ...hatched[0].series[0], counts: [1.5, 2] }] }), /whole number/)
})

test('groups and counts paste as one column and leave with the data', () => {
  const base = readFigure(xy([{ name: 'A', points: [[1, 1], [2, 2]] }], { view: 'scatter' }))
  const both = pasteCounts(pasteGroups(base, 'site\nUrban\nRural\n', 0), '10\n\n', 0)
  assert.deepEqual([both.series[0].groups, both.series[0].counts], [['Urban', 'Rural'], [10, null]])
  assert.match(chartCsv(both), /Group.*n/)
  assert.throws(() => pasteGroups(base, 'a', 0), /1 groups for 2 points/)
  assert.throws(() => pasteCounts(base, '1\nx', 0), /Row 2/)
})

test('points without groups in a split chart are pointed out', () => {
  const two = { ...pairs, series: [...pairs.series, { name: 'Other', points: [[1, 2]] }] }
  const found = checkFigure(two).filter((v) => v.rule === 'split')
  assert.deepEqual(found.map((v) => v.message), ['“Other” has no groups, so every panel shows all the points. Give each point its group.'])
  assert.deepEqual(checkFigure({ ...two, series: [two.series[0], { ...two.series[1], draw: 'line' }] }).filter((v) => v.rule === 'split'), [])
})
