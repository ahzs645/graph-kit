/** Bland–Altman agreement between two methods: their bias, and the limits that hold about 95 % of the differences. */
import { check, color, record, type Point } from './report-core.js'
import type { XYChart } from './report-xy.js'
import { fitBoxes } from './report-fit.js'
import { mean, sd as deviation, tQuantile } from './stats.js'
import { unitOf } from './report-units.js'

export interface Agreement {
  /** Shade the 95 % confidence intervals of the bias and of both limits. true by default. */
  ci?: boolean
  color?: string
  /** Corner of the box of statistics, or false for none. */
  box?: (typeof fitBoxes)[number] | false
}
export interface AgreementResult {
  n: number
  bias: number
  /** Standard deviation of the differences, over n − 1. */
  sd: number
  /** bias ± 1.96 sd. */
  limits: [number, number]
  ci: { bias: [number, number]; lower: [number, number]; upper: [number, number] }
}

/** Statistics of differences that are taken as independent, normal, and alike over the whole range. The standard error of a
 * limit is sd·√(1/n + 1.96²/(2(n − 1))), and the intervals use Student's t with n − 1 degrees of freedom (Bland and Altman, Statistical Methods in
 * Medical Research, 1999). */
export function agreement(differences: readonly number[]): AgreementResult {
  const n = differences.length
  check(n >= 3, 'limits of agreement need 3 differences or more')
  const bias = mean(differences), sd = deviation(differences)
  const t = tQuantile(0.975, n - 1), z = 1.96
  const wide = (t * sd) / Math.sqrt(n), far = t * sd * Math.sqrt(1 / n + z ** 2 / (2 * (n - 1)))
  const about = (v: number, by: number): [number, number] => [v - by, v + by]
  const limits = about(bias, z * sd)
  return { n, bias, sd, limits, ci: { bias: about(bias, wide), lower: about(limits[0], far), upper: about(limits[1], far) } }
}

export function readAgreement(value: unknown): Agreement {
  const raw = record(value), out: Agreement = {}
  if (raw.ci !== undefined) {
    check(typeof raw.ci === 'boolean', 'ci is true or false')
    out.ci = raw.ci
  }
  if (raw.color !== undefined) out.color = color(raw.color)
  if (raw.box !== undefined) {
    check(raw.box === false || fitBoxes.includes(raw.box as (typeof fitBoxes)[number]), 'unknown place for the statistics')
    out.box = raw.box as Agreement['box']
  }
  return out
}

/** Decimals that show three figures of the standard deviation. */
export const agreementText = ({ n, bias, sd, limits, ci }: AgreementResult, unit = '') => {
  const places = Math.max(0, Math.min(8, 2 - Math.floor(Math.log10(sd || 1))))
  const f = (v: number) => v.toFixed(places).replace(/^-(?=.*[1-9])/, '−').replace(/^-/, '')
  const range = (v: [number, number]) => f(v[0]) + ' to ' + f(v[1])
  return { lines: [`Bias ${f(bias)}${unit}`, `95 % CI ${range(ci.bias)}`, `Limits ${range(limits)}${unit}`, `SD ${f(sd)}, *{n} = ${n}`], show: f }
}

/** Turn a chart of one method against another into differences, Y − X, against means. The points of each series stay
 * its own, and so does its statistics. With 'percent' each difference is in percent of its mean. */
export function blandAltman(chart: XYChart, difference: 'absolute' | 'percent' = 'absolute'): XYChart {
  const o = chart.options
  check(o.view !== 'bar' && o.xScale !== 'time' && !o.stacked, 'a Bland–Altman plot needs pairs of numbers')
  const x = unitOf(o.xLabel || 'X'), y = unitOf(o.yLabel || 'Y')
  check(!x.unit || !y.unit || x.unit === y.unit, `the two methods have different units, ${x.unit} and ${y.unit}`)
  const unit = x.unit || y.unit
  const series = chart.series.map((s) => {
    const points = s.points.map(([a, b]): Point => {
      const middle = (a + b) / 2
      check(difference === 'absolute' || middle > 0, `differences in percent need means above zero, which "${s.name}" does not have everywhere`)
      return [middle, difference === 'percent' ? (100 * (b - a)) / middle : b - a]
    })
    const { name, color, marker, open, markerSizePt, opacity, order, colorValues, labels, hidden, groups } = s
    return Object.fromEntries(Object.entries({ name, color, marker, open, markerSizePt, opacity, order, colorValues, labels, hidden, groups, points, draw: 'points', agreement: {} }).filter(([, v]) => v !== undefined))
  }) as unknown as XYChart['series']
  const { split, colorScale, legend, width, height, title, axisColor, axisTitleSize, tickLabelSize } = o
  const options = Object.fromEntries(Object.entries({
    split, colorScale, legend, width, height, title, axisColor, axisTitleSize, tickLabelSize, view: 'scatter',
    xLabel: 'Mean of the two' + (unit ? ` (${unit})` : ''), yLabel: `${y.name} − ${x.name}` + (difference === 'percent' ? ' (% of mean)' : unit ? ` (${unit})` : ''),
  }).filter(([, v]) => v !== undefined)) as unknown as XYChart['options']
  const { aspect: _, referenceLines: _r, ...publication } = chart.publication ?? {}
  return { kind: 'xy', version: 1, series, options, publication: { preset: 'journal', ...publication }, ...(chart.source ? { source: chart.source } : {}) }
}
