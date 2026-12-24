import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ChartSeriesFields, ChartStyleFields } from '../dist/react/ChartEditor.js'
import { bottomLabels } from '../dist/print-axes.js'
import { chartCsv, parseTime, pasteXYSeries, readChart, renderChartSvg, timeText } from '../dist/report.js'

const day = 864e5
const chart = (series, options = {}, publication = { preset: 'journal' }) => ({
  kind: 'xy', version: 1, publication, series: series.map((s, i) => ({ name: 'S' + i, points: [[0, 2], [1, 5], [2, 4], [3, 8]], color: ['#aa0000', '#00aa00', '#0000aa'][i], ...s })),
  options: { view: 'line', width: 900, height: 600, legend: 'none', xLabel: 'A', yLabel: 'B', ...options },
})
const frame = (svg) => svg.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none"/).slice(1).map(Number)
const near = (a, b, by = 0.05) => assert.ok(Math.abs(a - b) <= by, a + ' is not ' + b)
const texts = (svg) => [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''))
const line = (svg, color) => svg.match(new RegExp(`<path d="([^"]+)"[^>]*stroke="${color}"`))[1].match(/[\d.]+ [\d.]+/g).map((p) => p.split(' ').map(Number))

test('dates are read as UTC and written back', () => {
  for (const [text, at] of [['2024-03-05', Date.UTC(2024, 2, 5)], ['2024-03', Date.UTC(2024, 2)], ['2024/3/5 14:30', Date.UTC(2024, 2, 5, 14, 30)], ['2024-03-05T14:30:10Z', Date.UTC(2024, 2, 5, 14, 30, 10)], ['2024-03-05T14:30+03:00', Date.UTC(2024, 2, 5, 11, 30)]])
    assert.equal(parseTime(text), at, text)
  for (const bad of ['05/03/2024', '2023-02-29', '2024-13-01', '2024', 'June', '2024-03-05 25:00']) assert.equal(parseTime(bad), undefined, bad)
  assert.equal(timeText(Date.UTC(2024, 2, 5)), '2024-03-05')
  assert.equal(timeText(Date.UTC(2024, 2, 5, 14, 30)), '2024-03-05T14:30Z')
})

const type = { size: 8, family: 'Arial' }
const ticks = (from, to, width = 200) => bottomLabels({ lo: parseTime(from), hi: parseTime(to), auto: 'time' }, width, type)
test('date ticks stand at round moments with their month and year', () => {
  assert.deepEqual(ticks('2020-06-15', '2024-02-01').lines, [['Jul', '2020'], ['Jan', '2021'], ['Jul'], ['Jan', '2022'], ['Jul'], ['Jan', '2023'], ['Jul'], ['Jan', '2024']])
  assert.deepEqual(ticks('2023-10-20', '2024-04-10').lines, [['Nov', '2023'], ['Dec'], ['Jan', '2024'], ['Feb'], ['Mar'], ['Apr']])
  assert.deepEqual(ticks('1990-01-01', '2024-01-01').lines.flat().every((v) => +v % 5 === 0), true)
  assert.deepEqual(ticks('2024-02-28', '2024-03-03').lines, [['28', 'Feb 2024'], ['29'], ['1', 'Mar 2024'], ['2'], ['3']])
  assert.deepEqual(ticks('2024-02-28 21:00', '2024-02-29 09:00', 300).lines, [['21:00', '28 Feb 2024'], ['00:00', '29 Feb 2024'], ['03:00'], ['06:00'], ['09:00']])
  // Where two dates have no room, the first gives way.
  assert.deepEqual(ticks('2024-02-28 21:00', '2024-02-29 09:00', 190).lines.slice(0, 2), [['21:00'], ['00:00', '29 Feb 2024']])
  // Every tick is the first of its month, whatever the lengths of the months.
  for (const { value } of ticks('2019-01-10', '2025-05-01', 400).ticks) assert.equal(new Date(value).getUTCDate(), 1)
  const { minor, ticks: major } = ticks('2020-06-15', '2024-02-01')
  assert.ok(minor.length > 30 && minor.every((v) => new Date(v).getUTCDate() === 1 && !major.some((t) => t.value === v)))
  // Narrow, wide, before 1970, and a range with no round moment in it.
  for (const [a, b, w] of [['2024-01-01', '2024-12-31', 30], ['1890-01-01', '2020-01-01', 900], ['1960-05-01', '1965-01-01', 150]]) assert.ok(ticks(a, b, w).ticks.length >= 1)
  assert.equal(bottomLabels({ lo: parseTime('2024-01-01') + 1000, hi: parseTime('2024-01-01') + 5000, auto: 'time' }, 200, type).ticks.length, 2)
})

test('labels of dates never touch', () => {
  for (let days = 0.1; days < 60000; days *= 1.7) for (const width of [60, 150, 400]) {
    const lo = Date.UTC(2003, 4, 17, 5), at = (v) => ((v - lo) / (days * day)) * width
    const { ticks: t, lines } = bottomLabels({ lo, hi: lo + days * day, auto: 'time' }, width, type)
    if (t.length > 2) for (const k of [0, 1]) t.map((v, i) => ({ x: at(v.value), l: lines[i][k] })).filter((v) => v.l).forEach((v, i, all) => {
      if (i) assert.ok(v.x - all[i - 1].x > (v.l.length + all[i - 1].l.length) * 1.9, days + ' days, ' + width + ': ' + JSON.stringify(lines))
    })
  }
})

test('a date axis takes written dates everywhere and refuses what has no meaning on it', () => {
  const c = chart([{ points: [['2024-01-01', 1], ['2024-02-01', 2], ['2024-03-01', 3]] }], { xScale: 'time', xMin: '2023-12-15', annotations: [{ axis: 'x', value: '2024-01-15', label: 'New filter' }], shades: [{ axis: 'x', from: '2024-02-01' }] })
  const read = readChart(c)
  assert.equal(read.series[0].points[1][0], Date.UTC(2024, 1))
  assert.equal(read.options.shades[0].from, Date.UTC(2024, 1))
  assert.deepEqual(readChart(read), read)
  assert.ok(texts(renderChartSvg(c)).includes('New filter'))
  assert.match(chartCsv(read), /S0,2024-02-01,2\r\n/)
  assert.deepEqual(pasteXYSeries(read, '2024-05-01\t4\n2024-05-02 12:00\t5', 0).series[0].points, [[Date.UTC(2024, 4), 4], [Date.UTC(2024, 4, 2, 12), 5]])
  assert.throws(() => pasteXYSeries(read, '5/1/2024\t4', 0), /Row 1 needs a date such as/)
  const bad = (series, options, publication) => () => readChart(chart([{ points: [[0, 1], [day, 2], [2 * day, 3]], ...series }], { xScale: 'time', ...options }, publication))
  assert.throws(bad({ points: [['1/2/2024', 1]] }), /cannot read the date "1\/2\/2024"/)
  assert.throws(bad({ draw: 'points', fit: { method: 'ols' } }), /fit needs a numeric X axis/)
  assert.throws(bad({}, {}, { aspect: { mode: 'equal' } }), /date axis has no 1:1/)
  assert.throws(bad({}, {}, { referenceLines: [{ slope: 1 }] }), /sloped line needs a numeric X/)
  assert.throws(bad({}, { xStep: 5 }), /chooses its own interval/)
  // Bars of months stand on dates as well.
  assert.ok(texts(renderChartSvg(chart([{ points: [0, 1, 2, 3].map((m) => [Date.UTC(2024, m), m + 1]) }], { view: 'bar', xScale: 'time' }))).includes('Feb'))
})

test('a right-hand axis has its own range, ticks and title', () => {
  const svg = renderChartSvg(chart([{}, { axis: 'right', points: [[0, 0], [3, 1000]], yErrors: [null, 100] }], { yMin: 0, yMax: 10, y2Min: 0, y2Max: 2000, y2Label: 'Right title', legend: 'bottom' }, { preset: 'journal', legend: 'bottom' }))
  const [x, y, w, h] = frame(svg)
  const p = line(svg.slice(svg.lastIndexOf('<path d')), '#00aa00')
  near(p.at(-1)[1], y + h / 2, 5.1)
  assert.ok(texts(svg).includes('Right title') && texts(svg).includes('S1 (right axis)') && texts(svg).includes('2000'))
  near(line(svg, '#aa0000')[0][1], y + h * 0.8)
  assert.ok(x + w < 235 - 20)
  // The left axis ignores the values on the right.
  assert.ok(!texts(renderChartSvg(chart([{}, { axis: 'right', points: [[0, 5000], [3, 9000]] }], { yStep: 2 }))).includes('4000'))
  for (const [c, message] of [
    [chart([{ axis: 'right' }]), /a series on the left as well/], [chart([{}, { axis: 'right' }], {}, { aspect: { mode: 'equal' } }), /right-hand axis has no 1:1/], [chart([{}, { axis: 'top' }]), /left or the right axis/],
    [chart([{}, { axis: 'right' }], { view: 'bar' }), /axis needs a line or scatter/], [chart([{ hidden: true }, { axis: 'right' }]), /left axis as well/], [chart([{}, { axis: 'right', points: [[0, 0]] }], { y2Scale: 'log' }), /1 of 1 Y values of "S1"/],
  ]) assert.throws(() => readChart(c), message)
  assert.match(chartCsv(chart([{}, { axis: 'right' }], { y2Label: 'R' })), /Series,A,B,Axis\r\nS0,0,2,B\r\n[^]*S1,0,2,R/)
})

test('stacked areas pile up, and other series lie over them', () => {
  const svg = renderChartSvg(chart([{}, { points: [[0, 1], [1, 1], [2, 1], [3, 1]], opacity: 0.6 }, { draw: 'line', points: [[0.5, 6], [2.5, 6]] }], { stacked: true, yMin: 0, yMax: 10 }))
  const [, y, , h] = frame(svg)
  const area = (color) => svg.match(new RegExp(`<polygon points="([^"]+)" fill="${color}" fill-opacity="([\\d.]+)"`))
  const at = (v) => y + h * (1 - v / 10)
  const ys = area('#00aa00')[1].split(' ').map((p) => +p.split(',')[1])
  ;[2, 5, 4, 8, 9, 5, 6, 3].forEach((v, i) => near(ys[i], at(v)))
  assert.equal(area('#00aa00')[2], '0.6')
  near(line(svg, '#0000aa')[0][1], at(6))
  // Cut at the limits of X by interpolation, not dropped.
  const cut = renderChartSvg(chart([{}, {}], { stacked: true, xMin: 0.5, xMax: 2.5, yMin: 0, yMax: 20 }))
  const [x, , w] = frame(cut), xs = cut.match(/<polygon points="([^"]+)"/)[1].split(' ').map((p) => +p.split(',')[0])
  near(Math.min(...xs), x)
  near(Math.max(...xs), x + w)
  for (const [series, options, message] of [
    [[{}, { points: [[0, 1], [1, 1]] }], {}, /"S1" differs from "S0"/], [[{ points: [[0, -1], [1, 2]] }], {}, /zero or more, and "S0"/], [[{}], { yScale: 'log' }, /start at zero/],
    [[{ points: [[1, 1], [0, 2]] }], {}, /rising order/], [[{}], { view: 'scatter' }, /requires bars or lines/], [[{}], { maxGap: 1 }, /no gaps/],
  ]) assert.throws(() => readChart(chart(series, { stacked: true, ...options })), message)
})

test('markers can be transparent', () => {
  assert.match(renderChartSvg(chart([{ opacity: 0.3 }], { view: 'scatter' })), /<circle[^>]*fill-opacity="0.3"/)
  assert.throws(() => readChart(chart([{ opacity: 0 }], { view: 'scatter' })), /opacity is 0.05 to 1/)
})

test('the editor has the fields', () => {
  const c = chart([{}, { axis: 'right' }], { xScale: 'time', xMin: 0, stacked: undefined })
  const html = renderToStaticMarkup(createElement(ChartStyleFields, { chart: c, onChange() {} })) + renderToStaticMarkup(createElement(ChartSeriesFields, { chart: c, onChange() {} }))
  for (const name of ['Dates (UTC)', 'type="date" value="1970-01-01"', 'Right axis title', 'gaps above (days)', 'Stack the series as areas', 'Opacity', 'Y axis']) assert.ok(html.includes(name), name)
})
