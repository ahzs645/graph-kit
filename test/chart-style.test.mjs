import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyStyle, builtInStyles, loadStyles, mergeNames, openStyle, readNames, readStyle, safePalettes, sameQuantity, styleFile, styleFrom, styleKeys, textStyleStore, withoutStyle } from '../dist/chart-style.js'
import { chartExamples } from '../dist/examples.js'
import { colourDistances } from '../dist/report-check.js'
import { checkFigure, readFigure, renderChartSvg } from '../dist/report.js'

const xy = (series, options = {}, publication) => readFigure({
  kind: 'xy', version: 1, series, ...(publication ? { publication } : {}),
  options: { view: 'scatter', width: 760, height: 460, legend: 'bottom', xLabel: 'HIPS BC (µg m^{−3})', yLabel: 'Aethalometer BC (µg m^{−3})', ...options },
})
const points = [[1, 1.2], [2, 1.9], [3, 3.3], [4, 4.1]]
const compare = xy([{ name: 'Addis Ababa', points }, { name: 'Delhi', points: points.map(([x, y]) => [x + 1, y]) }])
const day = 86400000
const series = xy([{ name: 'Delhi', points: points.map(([x, y]) => [Date.UTC(2024, 0, 1) + x * day, y]) }], { view: 'line', xScale: 'time', xLabel: 'Date' })
const named = (more = {}) => ({ kind: 'graph-kit-style', version: 1, name: 'Mine', publication: { preset: 'journal', widthMm: 100 }, names: [{ name: 'Addis Ababa', color: '#123456', marker: 'triangle' }, { name: 'Delhi', color: '#aa5500' }], ...more })
/** All that a style must leave alone. */
const content = (f) => {
  const { publication: { aspect, referenceLines, panelLabel, orientation } = {}, ...rest } = f
  const bare = (s) => { const { color: _c, marker: _m, open: _o, colors: _s, ...more } = s; return more }
  const inner = (g) => ({ ...g, publication: undefined, ...(g.series ? { series: g.series.map(bare) } : {}), ...(g.boxes ? { boxes: g.boxes.map(bare) } : {}), colors: undefined,
    ...(g.panels ? { panels: g.panels.map((q) => ({ ...q, ...(q.series ? { series: q.series.map(bare) } : {}), ...(q.figure ? { figure: inner(q.figure) } : {}) })) } : {}) })
  return JSON.stringify([aspect, referenceLines, panelLabel, orientation, inner(rest)])
}

test('every built-in style draws every example, and changes nothing but its look', () => {
  for (const { id, style } of builtInStyles)
    for (const e of chartExamples()) {
      const before = readFigure(e.figure), after = applyStyle(before, style)
      assert.equal(content(after), content(before), `${id} on ${e.id}`)
      assert.match(renderChartSvg(after), /^<svg/, `${id} on ${e.id}`)
      assert.deepEqual(applyStyle(after, style), after, `${id} twice on ${e.id}`)
    }
})
test('built-in styles pass their own validation, name their source, and print text and lines that fit the rules', () => {
  for (const { id, style, guide } of builtInStyles) {
    assert.deepEqual(readStyle(style), { ...style }, id)
    if (['slides', 'poster'].includes(id)) assert.equal(guide, null)
    else assert.ok(guide.urls.every((u) => u.startsWith('https://')) && /^\d{4}-\d\d-\d\d$/.test(guide.checked) && guide.rules.length && guide.defaults.length)
    const least = { copernicus: 6, acs: 4.5, elsevier: 7 }[id]
    if (least) assert.deepEqual(checkFigure(applyStyle(compare, style), { minFontPt: least, widthsMm: style.widthsMm }).filter((v) => ['text-size', 'line-width', 'width'].includes(v.rule)), [], id)
  }
  const slide = renderChartSvg(applyStyle(series, builtInStyles.find((s) => s.id === 'slides').style))
  const [w, h] = /data-width-mm="([\d.]+)"/.exec(slide) && /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(slide).slice(1).map(Number)
  assert.ok(Math.abs(w / h - 16 / 9) < 0.01, 'a slide is 16:9')
})
test('safe palettes stay apart to every kind of sight', () => {
  for (const { id, colors } of safePalettes) colors.forEach((a, i) => colors.slice(i + 1).forEach((b) => {
    const d = colourDistances(a, b)
    assert.ok(Math.min(d.usual, ...d.blind.map((v) => v.distance)) >= 12, `${id} ${a} ${b}`)
  }))
})

test('a name has one colour in every kind of chart', () => {
  const style = named({ palette: ['#0072b2', '#d55e00'] })
  const a = applyStyle(compare, style), b = applyStyle(series, style)
  assert.deepEqual(a.series.map((s) => [s.color, s.marker]), [['#123456', 'triangle'], ['#aa5500', undefined]])
  assert.deepEqual([b.series[0].color, b.series[0].marker], ['#aa5500', undefined])
  const box = applyStyle({ kind: 'box', version: 1, options: { title: '' }, unit: 'µg', boxes: [{ label: 'x', group: 'Other', summary: null }, { label: 'x', group: 'delhi ', summary: { min: 1, q1: 2, median: 3, q3: 4, max: 5, n: 9 } }] }, style)
  assert.deepEqual(box.colors, ['#0072b2', '#aa5500'])
  const bars = applyStyle(xy([{ name: 'BC', points: [[0, 1], [1, 2], [2, 3]] }], { view: 'bar', categories: ['Delhi', 'Rome', 'Addis  Ababa'] }), style)
  assert.deepEqual(bars.series[0].colors, ['#aa5500', '#2a78d6', '#123456'])
  const grid = applyStyle({ kind: 'grid', version: 1, options: { title: '' }, columns: 1, panels: [{ figure: compare }, { figure: series }] }, style)
  assert.equal(grid.panels[0].figure.series[1].color, grid.panels[1].figure.series[0].color)
  // SO_{4} and SO4 are one thing.
  const so = applyStyle(xy([{ name: 'SO_{4}', points }]), named({ names: [{ name: 'so4', color: '#abcdef' }] }))
  assert.equal(so.series[0].color, '#abcdef')
})
test('colours can stay as they are, or only named ones change', () => {
  const own = readFigure({ ...compare, series: [{ ...compare.series[0], color: '#010203' }, { name: 'Rome', points, color: '#040506' }] })
  const style = named({ palette: ['#0072b2'] })
  const colours = (o) => applyStyle(own, style, o).series.map((s) => s.color)
  assert.deepEqual(colours({ colors: 'none' }), ['#010203', '#040506'])
  assert.deepEqual(colours({ colors: 'names' }), ['#123456', '#040506'])
  assert.deepEqual(colours({}), ['#123456', '#0072b2'])
  assert.deepEqual(colours({ names: [{ name: 'Rome', color: '#777777' }, { name: 'Addis Ababa', color: '#888888' }] }), ['#123456', '#777777'], 'the style wins over looks beside it')
})

test('equal axes and a 1:1 line land only where both axes show one quantity', () => {
  const style = named({ byType: { scatter: { aspect: { mode: 'equal' }, referenceLines: [{ slope: 1, label: '1:1' }] }, line: { aspect: { mode: 'panel', ratio: 2.5 } } } })
  const one = applyStyle(compare, style)
  assert.deepEqual([one.publication.aspect.mode, one.publication.referenceLines.length], ['equal', 1])
  const left = (f) => applyStyle(f, style).publication
  assert.deepEqual([left(series).aspect, left(series).referenceLines], [{ mode: 'panel', ratio: 2.5 }, undefined])
  for (const [why, o] of Object.entries({ units: { yLabel: 'BC (ng)' }, substances: { xLabel: 'OC (µg)', yLabel: 'EC (µg)' }, scales: { yScale: 'log' }, 'no unit': { xLabel: 'BC', yLabel: 'BC' }, limits: { yMax: 9 } }))
    assert.equal(left(xy([{ name: 'A', points }], o)).aspect, undefined, why)
  assert.equal(left(xy([{ name: 'A', points }], { xLabel: 'OC (µg)', yLabel: 'EC (µg)' })).referenceLines, undefined)
  // A line that is there stays, and so does a shape.
  const mine = xy([{ name: 'A', points }], {}, { aspect: { mode: 'panel', ratio: 2 }, referenceLines: [{ slope: 2 }] })
  assert.deepEqual(left(mine).referenceLines, [{ slope: 2 }])
  assert.deepEqual(left(mine).aspect, { mode: 'panel', ratio: 2 })
  assert.equal(sameQuantity(series), false)
  assert.throws(() => readStyle(named({ publication: { aspect: { mode: 'equal' } } })), /belongs to one kind of figure/)
  assert.throws(() => readStyle(named({ byType: { bar: { aspect: { mode: 'equal' } } } })), /needs a line, scatter/)
})

test('widths follow the figure: a wide one stays wide, many panels take the page', () => {
  const acs = builtInStyles.find((s) => s.id === 'acs').style
  const width = (f) => applyStyle(f, acs).publication.widthMm
  assert.deepEqual([width(compare), width({ ...compare, publication: { widthMm: 120 } }), width({ ...compare, publication: { widthMm: 380 } })], [84.6, 177.8, 177.8])
  assert.equal(width({ kind: 'grid', version: 1, options: { title: '' }, columns: 2, panels: [{ figure: compare }] }), 177.8)
  assert.equal(applyStyle({ ...compare, publication: { widthMm: 169.2, heightMm: 100 } }, { ...acs, widthsMm: [84.6] }).publication.heightMm, 50)
  // A slide's height does not follow into a journal.
  const slides = builtInStyles.find((s) => s.id === 'slides').style
  assert.deepEqual(applyStyle(applyStyle(compare, slides), acs), applyStyle(compare, acs))
  const square = applyStyle({ ...compare, publication: { aspect: { mode: 'equal' } } }, slides).publication
  assert.equal(square.heightMm, undefined)
  for (const f of [compare, { ...compare, options: { ...compare.options, split: { by: 'series' } } }]) {
    const high = Number(/data-height-mm="([\d.]+)"/.exec(renderChartSvg(applyStyle(f, slides)))[1])
    assert.ok(high <= 190.7 && high > 100, String(high))
  }
  const hidden = xy([{ name: 'A', points }], { legend: 'none' })
  assert.equal(applyStyle(hidden, slides).publication.legend, undefined)
})

test('a figure fills a slide: long legends stand beside it, and many rows take smaller text', () => {
  const slides = builtInStyles.find((s) => s.id === 'slides').style
  const size = (f) => ['width', 'height'].map((k) => Number(new RegExp(`data-${k}-mm="([\\d.]+)"`).exec(renderChartSvg(f))[1]))
  const long = xy(['Filters, the middle nine in ten', 'Proportional, as on light filters', 'A fitted curve and its ceiling', 'Medians of the loading groups'].map((name) => ({ name, points })))
  for (const [aspect, least] of [[{ mode: 'panel', ratio: 1.2 }, 300], [{ mode: 'equal' }, 240]]) {
    const [w, h] = size(applyStyle({ ...long, publication: { aspect } }, slides))
    assert.ok(w >= least && w <= 338.8 && h > 170 && h <= 190.7, `${aspect.mode}: ${w} by ${h}`)
  }
  const rows = Array.from({ length: 30 }, (_, i) => `Site ${i + 1}`)
  const bars = xy([{ name: 'Median', points: rows.map((_, i) => [i, i + 1]) }], { view: 'bar', horizontal: true, categories: rows })
  const styled = applyStyle(bars, slides)
  assert.ok(styled.publication.fontSizePt >= 12 && styled.publication.fontSizePt < 24, String(styled.publication.fontSizePt))
  assert.ok(size(styled)[1] <= 190.7)
  assert.deepEqual(applyStyle(styled, slides), styled)
  // Beneath a figure the text keeps its size, and too many rows for the page make it higher.
  assert.ok(size(applyStyle(bars, slides, { beneath: true }))[1] > 190.7)
})

test('beneath a figure, its own settings win, and saving it keeps only those', () => {
  const style = named({ publication: { preset: 'journal', widthMm: 100, fontSizePt: 9 }, palette: ['#0072b2'], names: [{ name: 'Delhi', color: '#aa5500' }] })
  const own = readFigure({ ...compare, series: [{ name: 'Rome', points }, { ...compare.series[1], color: '#111111' }], publication: { widthMm: 150 } })
  const shown = applyStyle(own, style, { beneath: true })
  assert.deepEqual([shown.publication, shown.series.map((s) => s.color)], [{ preset: 'journal', widthMm: 150, fontSizePt: 9 }, ['#0072b2', '#aa5500']])
  const saved = withoutStyle({ ...shown, publication: { ...shown.publication, lineWidthPt: 2 } }, style)
  assert.deepEqual([saved.publication, saved.series.map((s) => s.color)], [{ widthMm: 150, lineWidthPt: 2 }, [undefined, undefined]])
  const grid = { kind: 'grid', version: 1, options: { title: '' }, columns: 1, panels: [{ figure: own }] }
  const back = withoutStyle(applyStyle(grid, style, { beneath: true }), style)
  assert.deepEqual([back.publication, back.panels[0].figure.series[0].color], [undefined, undefined])
})

test('a style can be taken from a chart, sent as a file and read back', () => {
  const chart = applyStyle(compare, named())
  const mine = styleFrom(chart, ' Site colours ')
  assert.deepEqual([mine.name, mine.names, mine.publication], ['Site colours', [{ name: 'Addis Ababa', color: '#123456', marker: 'triangle' }, { name: 'Delhi', color: '#aa5500' }], { preset: 'journal', widthMm: 100 }])
  const file = styleFile(mine, [{ name: 'HIPS', color: '#222222' }, { name: 'delhi', color: '#333333' }])
  assert.equal(file.name, 'site-colours.chart-style.json')
  const again = openStyle(file.text)
  assert.deepEqual(again.names.map((v) => v.color), ['#123456', '#aa5500', '#222222'])
  assert.equal(styleFile({ ...mine, name: '///' }).name, 'chart.chart-style.json')
})

test('a damaged style file is refused with its reason', () => {
  const bad = (change) => () => openStyle(JSON.stringify({ ...named(), ...change }))
  assert.throws(() => openStyle('{"kind": "graph-kit-st'), /damaged or is not a chart style/)
  assert.throws(() => openStyle(JSON.stringify(compare)), /is a chart, not a chart style/)
  assert.throws(() => openStyle('[1]'), /GraphKit/)
  assert.throws(() => openStyle('null'), /GraphKit/)
  assert.throws(() => openStyle(' '.repeat(300000)), /too large/)
  assert.throws(bad({ version: 2 }), /newer version/)
  assert.throws(bad({ name: ' ' }), /needs a name/)
  assert.throws(bad({ publication: { fontSizePt: 500 } }), /expected 4 to 72/)
  assert.throws(bad({ publication: { panelLabel: '(a)' } }), /cannot set "panelLabel"/)
  assert.throws(bad({ publication: { fontFamily: 'x";}<script>' } }), /fontFamily/)
  assert.throws(bad({ palette: ['red'] }), /expected #rrggbb/)
  assert.throws(bad({ names: [{ name: 'A', color: '#000000' }, { name: ' a', color: '#111111' }] }), /two looks/)
  assert.throws(bad({ names: [{ name: 'A' }] }), /colour or a marker/)
  assert.throws(bad({ names: [{ name: 'A', color: '#000000', url: 'x' }] }), /has no "url"/)
  assert.throws(bad({ byType: { pie: {} } }), /unknown kind of figure "pie"/)
  assert.throws(bad({ data: [] }), /has no "data"/)
  assert.throws(() => readNames({}), /up to 200/)
})

test('a store keeps styles by id, and one damaged entry does not hide the rest', async () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }
  const store = textStyleStore(storage)
  const a = await store.save(readStyle(named())), b = await store.save(readStyle(named({ name: 'Second' })))
  assert.equal(await store.save(readStyle(named({ name: 'Renamed' })), a), a)
  await store.saveNames([{ name: 'HIPS', color: '#222222' }])
  const all = await loadStyles(textStyleStore(storage))
  assert.deepEqual([all.styles.map((s) => s.style.name), all.names.length, all.damaged], [['Renamed', 'Second'], 1, []])
  const held = JSON.parse(kept.get('graph-kit-styles'))
  held.styles[0].style.version = 9
  held.names = 'x'
  kept.set('graph-kit-styles', JSON.stringify(held))
  const some = await loadStyles(store)
  assert.deepEqual([some.styles.map((s) => s.style.name), some.damaged.map((d) => d.id)], [['Second'], [a, 'names']])
  await store.remove(b)
  assert.equal((await store.list()).length, 1)
  kept.set('graph-kit-styles', '{oops')
  await assert.rejects(() => store.save(readStyle(named())), /damaged and were left as they are/)
  assert.equal(kept.get('graph-kit-styles'), '{oops')
})
test('looks merge by name, with the first list in front', () => {
  assert.deepEqual(mergeNames([{ name: 'A', color: '#000000' }], [{ name: 'a ', color: '#111111' }, { name: 'B', color: '#222222' }]).map((v) => v.color), ['#000000', '#222222'])
  assert.ok(styleKeys.every((k) => k !== 'aspect' && k !== 'referenceLines' && k !== 'panelLabel'))
})

test('every ready-made style and a saved look bring equal axes and a 1:1 line to a comparison, and to nothing else', () => {
  const lines = (f, style) => { const p = applyStyle(f, style).publication ?? {}; return [p.aspect?.mode, p.referenceLines?.map((l) => l.slope)] }
  const other = xy([{ name: 'A', points }], { xLabel: 'OC (µg)', yLabel: 'EC (µg)' })
  for (const { id, style } of [...builtInStyles, { id: 'saved', style: styleFrom(series, 'Mine') }]) {
    assert.deepEqual(lines(compare, style), ['equal', [1]], id)
    for (const f of [series, other]) assert.deepEqual(lines(f, style), [undefined, undefined], id)
    const grid = applyStyle({ kind: 'grid', version: 1, options: { title: '' }, columns: 2, panels: [{ figure: compare }, { figure: other }] }, style)
    assert.deepEqual(grid.panels.map((q) => q.figure.publication?.aspect?.mode), ['equal', undefined], id)
    assert.match(renderChartSvg(grid), /^<svg/)
    // The author's limits and data are the same afterwards.
    assert.deepEqual([applyStyle(compare, style).options, applyStyle(compare, style).series.map((s) => s.points)], [readFigure(compare).options, compare.series.map((s) => s.points)])
  }
  assert.equal(styleFrom(compare, 'Free axes').byType, undefined)
})
