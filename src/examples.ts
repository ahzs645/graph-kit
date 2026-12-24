/** Charts to start from, each with made-up data that shows what the kind is for. */
import type { Figure, XYChart } from './report.js'
import { panelGrid, type PlainFigure } from './analysis.js'
import type { Publication } from './publication.js'
import { blandAltman } from './report-agreement.js'
import { boxFigure } from './report-box.js'
import type { Point } from './report-core.js'
import type { XYSeries } from './report-xy.js'

export interface ChartExample {
  id: string
  name: string
  /** What the kind of chart shows, in a few words. */
  help: string
  figure: Figure
}

/** The same numbers every time, so that example data can be told from real data. */
function numbers(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) }
}
const round = (v: number, digits = 2) => Number(v.toFixed(digits))
const day = 864e5
const times = (n: number, step: number, from = Date.UTC(2023, 0, 1)) => Array.from({ length: n }, (_, i) => from + i * step * day)
const months = Array.from({ length: 18 }, (_, i) => Date.UTC(2023, i, 1))
const wave = (t: number) => Math.cos((2 * Math.PI * (t / day - 19358)) / 365.25)
const curve = (f: (x: number) => number, to: number, n = 40): Point[] => Array.from({ length: n + 1 }, (_, i) => [round((to * i) / n, 3), round(f((to * i) / n), 4)])

const xy = (series: XYSeries[], options: Partial<XYChart['options']>, publication: Publication = {}): XYChart => ({
  kind: 'xy', version: 1, series, options: { view: 'scatter', width: 900, height: 600, legend: 'none', ...options }, publication: { preset: 'journal', ...publication },
})
const oneToOne: Publication = { aspect: { mode: 'equal' }, referenceLines: [{ slope: 1, label: '1:1', dash: '4 3' }] }
const methods = { xLabel: 'Method A (µg m^{-3})', yLabel: 'Method B (µg m^{-3})' }

function build(): ChartExample[] {
  const r = numbers(11)
  const pairs = (n: number, slope: number, spread: number): Point[] => Array.from({ length: n }, () => {
    const x = 0.5 + 19 * r.next() ** 1.3
    return [round(x), round(Math.max(0.1, slope * x + spread * (0.4 + 0.08 * x) * r.normal()))]
  })
  const compared = pairs(60, 0.88, 1)
  const circles = { marker: 'circle', open: true } as const
  const scatter = xy([{ name: 'Samples', points: compared, ...circles, fit: { method: 'deming', band: true, color: '#d55e00', show: ['equation', 'n'] } }], methods, oneToOne)
  const bend = (x: number) => (0.05 * x) / (1 + (0.05 * x) / 2.2)
  const mixed = xy([
    { name: 'Fitted curve', points: curve(bend, 50), draw: 'line', color: '#d55e00', lineWidthPt: 1.2 },
    { name: 'Group medians', points: [4, 9, 15, 22, 30, 41].map((x, i) => [x, round(bend(x) + [0.02, -0.03, 0.03, -0.02, 0.04, -0.05][i], 3)]), xErrors: [1, 1, 2, 2, 3, 4], yErrors: [0.05, 0.06, 0.08, 0.09, 0.1, 0.12], marker: 'square', color: '#0072b2' },
  ], { legend: 'bottom', xLabel: 'Loading (µg)', yLabel: 'Response (–)', xMin: 0, xMax: 50, yMin: 0, shades: [{ axis: 'x', from: 40, label: 'Beyond the standards' }] })
  const daily = times(240, 1)
  const dates = { view: 'line', xScale: 'time', legend: 'bottom', yLabel: 'Concentration (µg m^{-3})' } as const
  const series = xy([
    { name: 'Site A', points: daily.map((t) => [t, round(Math.max(0.2, 4 + 1.8 * wave(t) + 0.6 * r.normal()))]) },
    { name: 'Site B', points: daily.filter((_, i) => i < 90 || i > 130).map((t) => [t, round(Math.max(0.2, 2.2 + 0.8 * wave(t) + 0.35 * r.normal()))]), color: '#d55e00', dash: '4 3' },
  ], { ...dates, maxGap: 7 * day, yMin: 0 })
  const axes = xy([
    { name: 'Concentration', points: months.map((t) => [t, round(4 + 1.8 * wave(t) + 0.3 * r.normal())]), draw: 'both', color: '#0072b2' },
    { name: 'Temperature', points: months.map((t) => [t, round(15 - 9 * wave(t) + r.normal(), 1)]), axis: 'right', draw: 'both', marker: 'square', color: '#d55e00', dash: '4 3' },
  ], { ...dates, yMin: 0, y2Label: 'Temperature (°C)' })
  const share = (name: string, color: string, f: (t: number) => number): XYSeries => ({ name, color, points: months.map((t) => [t, round(Math.max(0.2, f(t) + 0.3 * r.normal()))]) })
  const stacked = xy([share('Organic matter', '#0072b2', (t) => 6 + 3 * wave(t)), share('Sulfate', '#e69f00', () => 3), share('Dust', '#009e73', (t) => 2 - wave(t))], { ...dates, stacked: true, yMin: 0, yLabel: 'Mass (µg m^{-3})' })
  const bars: XYChart = xy([
    { name: 'Winter', points: [[0, 5.1], [1, 3.4], [2, 7.2]], yErrors: [0.6, 0.4, 0.9], color: '#0072b2' },
    { name: 'Summer', points: [[0, 2.8], [1, 2.1], [2, 4.4]], yErrors: [0.4, 0.3, 0.6], color: '#e69f00' },
  ], { view: 'bar', legend: 'bottom', categories: ['Site A', 'Site B', 'Site C'], yLabel: 'Concentration (µg m^{-3})', yMin: 0 })
  const log = xy([{ name: 'Samples', points: Array.from({ length: 70 }, (): Point => {
    const x = 10 ** (3 * r.next() - 1)
    return [Number(x.toPrecision(3)), Number((2.5 * x ** 0.82 * 10 ** (0.13 * r.normal())).toPrecision(3))]
  }), ...circles, fit: { method: 'ols', space: 'log-log', band: true, color: '#d55e00', show: ['equation', 'r2', 'n'] } }], { xScale: 'log', yScale: 'log', xLabel: 'Tracer (ng m^{-3})', yLabel: 'Organic carbon (ng m^{-3})' })
  const cloud = Array.from({ length: 2500 }, (): Point => {
    const x = Math.exp(0.55 * r.normal() + 2)
    return [round(x), round(x * 0.92 * Math.exp(0.2 * r.normal()))]
  }).filter(([x, y]) => x < 30 && y < 30)
  const density = xy([{ name: 'Hours', points: cloud, density: {} }], { ...methods, xMin: 0, xMax: 30, yMin: 0, yMax: 30, colorScale: { label: 'Hours in cell' } }, oneToOne)
  const third = pairs(90, 0.9, 1.2)
  const coloured = xy([{ name: 'Samples', points: third, marker: 'circle', colorValues: third.map(([x, y]) => round(18 + 14 * (y / x - 0.9) + 2 * r.normal(), 1)) }], { ...methods, colorScale: { label: 'Temperature (°C)' } }, oneToOne)
  const readings = (n: number, middle: number, spread: number) => Array.from({ length: n }, () => round(middle * Math.exp(spread * r.normal())))
  const seasons = ['Winter', 'Spring', 'Summer']
  const boxes = { ...boxFigure(['Site A', 'Site B', 'Site C'].flatMap((label, i) => seasons.map((group, j) => ({ label, group, values: readings(24 + 6 * i + 3 * j, 5 - j + i, 0.4) }))), 'Concentration (µg m^{-3})'), publication: { preset: 'journal' as const, orientation: 'vertical' as const } }
  const { fit: _, ...plain } = scatter.series[0]
  const pairOf = (points: Point[]): XYChart => ({ ...scatter, series: [{ ...plain, points }] })
  const agreement = blandAltman(pairOf(pairs(70, 0.94, 0.8)))
  const cut = compared.filter(([x, y]) => x <= 5 && y <= 5)
  const inset: XYChart = { ...scatter, options: { ...scatter.options, inset: { outline: true, corner: 'inside-bottom-right', width: 0.34, height: 0.34, chart: {
    kind: 'xy', version: 1, series: [{ ...plain, points: cut }], options: { view: 'scatter', width: 600, height: 600, legend: 'none', xMin: 0, xMax: 5, yMin: 0, yMax: 5 }, publication: { referenceLines: [{ slope: 1, dash: '4 3' }] },
  } } } }
  const grid = panelGrid([{ ...mixed, publication: { ...mixed.publication, aspect: { mode: 'panel', ratio: 1.3 } } }, scatter] as PlainFigure[], { columns: 2, widths: 'match' })
  return [
    { id: 'scatter', name: 'Compare two methods', help: 'Scatter plot with a 1:1 line and a fit', figure: scatter },
    { id: 'curve', name: 'Points and curves', help: 'Measurements with error bars on a fitted curve', figure: mixed },
    { id: 'dates', name: 'Time series', help: 'Lines on a date axis, with a gap', figure: series },
    { id: 'right-axis', name: 'Two Y axes', help: 'Two quantities over the same dates', figure: axes },
    { id: 'stacked', name: 'Stacked areas', help: 'Parts of a total over time', figure: stacked },
    { id: 'bars', name: 'Bars', help: 'Groups side by side, with error bars', figure: bars },
    { id: 'boxes', name: 'Box plots', help: 'Spread of readings by site and season', figure: boxes },
    { id: 'agreement', name: 'Bland–Altman', help: 'Bias and limits of agreement of two methods', figure: agreement },
    { id: 'log', name: 'Log axes', help: 'Values over several powers of ten', figure: log },
    { id: 'density', name: 'Density', help: 'Thousands of points as cells with a colour bar', figure: density },
    { id: 'colour', name: 'Colour by value', help: 'Points coloured by a third variable', figure: coloured },
    { id: 'inset', name: 'Inset', help: 'A part of the plot enlarged in a corner', figure: inset },
    { id: 'grid', name: 'Panels (a) and (b)', help: 'Several charts as one figure', figure: grid },
  ]
}
let made: ChartExample[] | undefined
export const chartExamples = (): readonly ChartExample[] => (made ??= build())

const plainFigures = (figure: Figure): PlainFigure[] => (figure.kind === 'grid' ? figure.panels.map((p) => p.figure) : [figure])
/** The data of each series or box plot, without its looks. */
const dataOf = (figure: Figure): string[] => plainFigures(figure).flatMap((f) => (f.kind === 'xy' ? f.series.map((s) => JSON.stringify(s.points)) : f.kind === 'box' ? [JSON.stringify(f.boxes.map((b) => b.summary))] : []))
let known: Set<string> | undefined
/** Whether a figure still shows data from an example, in any of its series or panels. */
export function hasExampleData(figure: Figure): boolean {
  known ??= new Set(chartExamples().flatMap((e) => dataOf(e.figure)))
  return dataOf(figure).some((d) => known!.has(d))
}
